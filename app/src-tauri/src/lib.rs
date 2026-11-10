use std::path::{Path, PathBuf};
use tauri::Manager;

/// Chemin sans le préfixe Windows `\\?\` (incompatible avec les URL sqlite:), séparateurs `/`.
fn plain(path: &Path) -> String {
    let s = path.to_string_lossy();
    s.strip_prefix(r"\\?\").unwrap_or(&s).replace('\\', "/")
}

fn user_dir() -> PathBuf {
    match std::env::var("MHAPP_USER_DIR") {
        Ok(dir) => PathBuf::from(dir),
        Err(_) => PathBuf::from(std::env::var("APPDATA").unwrap_or_default()).join("MonsterHunterAppli"),
    }
}

#[tauri::command]
fn app_paths(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let resources = app.path().resource_dir().map_err(|e| e.to_string())?.join("data");
    let data_dir = std::env::var("MHAPP_DATA_DIR").map(PathBuf::from).unwrap_or(resources);
    let user = user_dir();
    std::fs::create_dir_all(&user).map_err(|e| e.to_string())?;
    Ok(serde_json::json!({ "dataDir": plain(&data_dir), "userDir": plain(&user) }))
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    Path::new(&path).is_file()
}

#[tauri::command]
fn list_game_dbs(dir: String) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(&dir)
        .map(|entries| {
            entries
                .filter_map(|e| e.ok())
                .map(|e| e.file_name().to_string_lossy().to_string())
                .filter(|n| n.ends_with(".game.db"))
                .collect()
        })
        .unwrap_or_default();
    names.sort();
    names
}

#[tauri::command]
fn quarantine_file(path: String) -> Result<String, String> {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S");
    let target = format!("{path}.corrupt-{stamp}");
    std::fs::rename(&path, &target).map_err(|e| e.to_string())?;
    // Fichiers annexes SQLite éventuels : à mettre de côté avec le fichier principal.
    for suffix in ["-journal", "-wal", "-shm"] {
        let side = format!("{path}{suffix}");
        if Path::new(&side).is_file() {
            // Au mieux : une erreur ici ne doit pas faire échouer la commande, le fichier principal étant déjà déplacé.
            let _ = std::fs::rename(&side, format!("{target}{suffix}"));
        }
    }
    Ok(target)
}

#[tauri::command]
fn backup_file(path: String, suffix: String) -> Result<String, String> {
    let target = format!("{path}.bak-{suffix}");
    // Ne jamais écraser une sauvegarde existante : après un échec partiel de migration,
    // elle reste la copie saine d'avant migration.
    if Path::new(&target).exists() {
        return Ok(target);
    }
    std::fs::copy(&path, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let logs = user_dir().join("logs");
    tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::new()
                .target(tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Folder {
                    path: logs,
                    file_name: None,
                }))
                .build(),
        )
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![app_paths, file_exists, list_game_dbs, quarantine_file, backup_file])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de l'application");
}
