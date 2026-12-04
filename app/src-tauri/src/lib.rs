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
    let lang = std::env::var("MHAPP_LANG").ok();
    Ok(serde_json::json!({ "dataDir": plain(&data_dir), "userDir": plain(&user), "lang": lang }))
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

/// Canonicalise `path` (qui doit exister) et exige qu'il soit situé dans `dir` : les commandes de
/// fichiers ne doivent jamais agir hors du dossier utilisateur, même si le front est compromis.
fn inside_dir(dir: &Path, path: &str) -> Result<PathBuf, String> {
    let root = dir.canonicalize().map_err(|e| format!("dossier utilisateur inaccessible : {e}"))?;
    let canon = Path::new(path).canonicalize().map_err(|e| format!("chemin invalide : {e}"))?;
    if canon.starts_with(&root) && canon != root {
        Ok(canon)
    } else {
        Err("chemin hors du dossier utilisateur".to_string())
    }
}

/// Nom d'un fichier mis de côté : jamais un fichier existant (compteur si le nom horodaté existe déjà).
fn free_target(path: &Path, stamp: &str) -> String {
    let base = format!("{}.corrupt-{stamp}", plain(path));
    let mut target = base.clone();
    let mut n = 1;
    while Path::new(&target).exists() {
        target = format!("{base}-{n}");
        n += 1;
    }
    target
}

fn quarantine_in(dir: &Path, path: &str, stamp: &str) -> Result<String, String> {
    let canon = inside_dir(dir, path)?;
    let target = free_target(&canon, stamp);
    std::fs::rename(&canon, &target).map_err(|e| e.to_string())?;
    // Fichiers annexes SQLite éventuels : à mettre de côté avec le fichier principal.
    for suffix in ["-journal", "-wal", "-shm"] {
        let side = format!("{}{suffix}", plain(&canon));
        if Path::new(&side).is_file() {
            // Au mieux : une erreur ici ne doit pas faire échouer la commande, le fichier principal étant déjà déplacé.
            let _ = std::fs::rename(&side, format!("{target}{suffix}"));
        }
    }
    Ok(target)
}

fn backup_in(dir: &Path, path: &str, suffix: &str) -> Result<String, String> {
    if suffix.is_empty() || !suffix.bytes().all(|b| b.is_ascii_digit()) {
        return Err("suffixe de sauvegarde invalide".to_string());
    }
    let canon = inside_dir(dir, path)?;
    let target = format!("{}.bak-{suffix}", plain(&canon));
    // Ne jamais écraser une sauvegarde existante : après un échec partiel de migration,
    // elle reste la copie saine d'avant migration.
    if Path::new(&target).exists() {
        return Ok(target);
    }
    std::fs::copy(&canon, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

#[tauri::command]
fn quarantine_file(path: String) -> Result<String, String> {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    quarantine_in(&user_dir(), &path, &stamp)
}

#[tauri::command]
fn backup_file(path: String, suffix: String) -> Result<String, String> {
    backup_in(&user_dir(), &path, &suffix)
}

/// Taille maximale d'un fichier de sauvegarde importé (50 Mo).
const MAX_IMPORT_BYTES: u64 = 50 * 1024 * 1024;

/// Écrit la sauvegarde choisie par l'utilisateur dans la fenêtre native « Enregistrer sous ».
#[tauri::command]
fn export_user_data(path: String, json: String) -> Result<(), String> {
    std::fs::write(&path, json).map_err(|e| e.to_string())
}

/// Lit le fichier de sauvegarde choisi dans la fenêtre native « Ouvrir » (UTF-8, 50 Mo au plus).
#[tauri::command]
fn import_user_data(path: String) -> Result<String, String> {
    use std::io::Read;
    let file = std::fs::File::open(&path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take(MAX_IMPORT_BYTES + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_IMPORT_BYTES {
        return Err("fichier trop volumineux (50 Mo au plus)".to_string());
    }
    String::from_utf8(bytes).map_err(|_| "fichier non UTF-8".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let logs = user_dir().join("logs");
    tauri::Builder::default()
        // Premier plugin : une seconde instance ne doit jamais ouvrir user.db en concurrence.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .target(tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Folder {
                    path: logs,
                    file_name: None,
                }))
                .build(),
        )
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![app_paths, file_exists, list_game_dbs, quarantine_file, backup_file, export_user_data, import_user_data])
        .run(tauri::generate_context!())
        .expect("erreur au lancement de l'application");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("mhapp-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn quarantine_refuse_hors_du_dossier_utilisateur() {
        let user = temp("q-user");
        let other = temp("q-other");
        let file = other.join("user.db");
        std::fs::write(&file, "x").unwrap();
        assert!(quarantine_in(&user, file.to_str().unwrap(), "s").is_err());
        assert!(file.exists());
        // Échappement par « .. »
        let sneaky = user.join("..").join(other.file_name().unwrap()).join("user.db");
        assert!(quarantine_in(&user, sneaky.to_str().unwrap(), "s").is_err());
        assert!(file.exists());
    }

    #[test]
    fn quarantine_n_ecrase_jamais_une_cible_existante() {
        let user = temp("q-unique");
        let file = user.join("user.db");
        std::fs::write(&file, "un").unwrap();
        let first = quarantine_in(&user, file.to_str().unwrap(), "s").unwrap();
        std::fs::write(&file, "deux").unwrap();
        let second = quarantine_in(&user, file.to_str().unwrap(), "s").unwrap();
        assert_ne!(first, second);
        assert_eq!(std::fs::read_to_string(&first).unwrap(), "un");
        assert_eq!(std::fs::read_to_string(&second).unwrap(), "deux");
    }

    #[test]
    fn sauvegarde_valide_le_suffixe_et_le_dossier() {
        let user = temp("b-user");
        let file = user.join("user.db");
        std::fs::write(&file, "x").unwrap();
        assert!(backup_in(&user, file.to_str().unwrap(), "../evil").is_err());
        assert!(backup_in(&user, file.to_str().unwrap(), "").is_err());
        assert!(backup_in(&user, file.to_str().unwrap(), "1a").is_err());
        let ok = backup_in(&user, file.to_str().unwrap(), "1").unwrap();
        assert!(Path::new(&ok).is_file());
        let other = temp("b-other");
        let foreign = other.join("f.db");
        std::fs::write(&foreign, "x").unwrap();
        assert!(backup_in(&user, foreign.to_str().unwrap(), "1").is_err());
    }

    #[test]
    fn export_puis_import_redonnent_le_meme_texte() {
        let dir = temp("export");
        let file = dir.join("sauvegarde.json");
        let text = "{
  \"app\": \"wyvern-codex\",
  \"note\": \"é à ü\"
}";
        export_user_data(file.to_str().unwrap().to_string(), text.to_string()).unwrap();
        assert_eq!(import_user_data(file.to_str().unwrap().to_string()).unwrap(), text);
    }

    #[test]
    fn import_refuse_un_fichier_trop_gros_ou_absent() {
        let dir = temp("import-limit");
        let file = dir.join("gros.json");
        std::fs::write(&file, vec![b'a'; (MAX_IMPORT_BYTES + 1) as usize]).unwrap();
        assert!(import_user_data(file.to_str().unwrap().to_string()).is_err());
        assert!(import_user_data(dir.join("absent.json").to_str().unwrap().to_string()).is_err());
        let bad = dir.join("binaire.json");
        std::fs::write(&bad, [0xff, 0xfe, 0x00]).unwrap();
        assert!(import_user_data(bad.to_str().unwrap().to_string()).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
