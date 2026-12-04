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

/// Écriture atomique : fichier temporaire dans le même dossier, puis renommage. Un échec en cours
/// d'écriture laisse l'ancien fichier intact.
fn write_atomic(path: &Path, content: &str) -> Result<(), String> {
    let name = path.file_name().ok_or("nom de fichier invalide")?.to_string_lossy().to_string();
    let tmp = path.with_file_name(format!("{name}.tmp-{}", std::process::id()));
    if let Err(e) = std::fs::write(&tmp, content).and_then(|_| std::fs::rename(&tmp, path)) {
        let _ = std::fs::remove_file(&tmp);
        return Err(e.to_string());
    }
    Ok(())
}

/// Lit un fichier texte UTF-8 de `max` octets au plus.
fn read_limited(path: &Path, max: u64) -> Result<String, String> {
    use std::io::Read;
    let file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    file.take(max + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() as u64 > max {
        return Err("fichier trop volumineux (50 Mo au plus)".to_string());
    }
    String::from_utf8(bytes).map_err(|_| "fichier non UTF-8".to_string())
}

/// Copie `user.db` de `dir` vers `user.db.avant-import-<stamp>` (suffixe -2, -3… si le nom existe) ; renvoie le nom.
fn backup_before_import_in(dir: &Path, stamp: &str) -> Result<String, String> {
    let source = dir.join("user.db");
    let base = format!("user.db.avant-import-{stamp}");
    let mut name = base.clone();
    let mut n = 2;
    while dir.join(&name).exists() {
        name = format!("{base}-{n}");
        n += 1;
    }
    std::fs::copy(&source, dir.join(&name)).map_err(|e| e.to_string())?;
    Ok(name)
}

/// Fenêtre native « Enregistrer sous » ouverte côté Rust : le chemin ne vient jamais du front.
/// Renvoie false si l'utilisateur annule.
#[tauri::command]
async fn export_user_data(app: tauri::AppHandle, json: String, default_name: String) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().add_filter("JSON", &["json"]).set_file_name(default_name).blocking_save_file();
    let Some(picked) = picked else { return Ok(false) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    write_atomic(&path, &json)?;
    Ok(true)
}

/// Fenêtre native « Ouvrir » ouverte côté Rust ; lit le fichier choisi (UTF-8, 50 Mo au plus).
/// Renvoie None si l'utilisateur annule.
#[tauri::command]
async fn import_user_data(app: tauri::AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app.dialog().file().add_filter("JSON", &["json"]).blocking_pick_file();
    let Some(picked) = picked else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    read_limited(&path, MAX_IMPORT_BYTES).map(Some)
}

/// Sauvegarde `user.db` avant un import ; renvoie le nom du fichier créé (jamais écrasé).
#[tauri::command]
fn backup_user_db_before_import() -> Result<String, String> {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    backup_before_import_in(&user_dir(), &stamp)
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
        .invoke_handler(tauri::generate_handler![app_paths, file_exists, list_game_dbs, quarantine_file, backup_file, export_user_data, import_user_data, backup_user_db_before_import])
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
    fn ecriture_atomique_remplace_sans_laisser_de_temporaire() {
        let dir = temp("atomic");
        let file = dir.join("sauvegarde.json");
        write_atomic(&file, "ancien").unwrap();
        let text = "{ \"note\": \"é à ü\" }";
        write_atomic(&file, text).unwrap();
        assert_eq!(read_limited(&file, MAX_IMPORT_BYTES).unwrap(), text);
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), 1);
        // Dossier inexistant : erreur, aucun fichier créé.
        assert!(write_atomic(&dir.join("absent").join("x.json"), "x").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn sauvegarde_avant_import_ne_remplace_jamais() {
        let dir = temp("avant-import");
        assert!(backup_before_import_in(&dir, "20261204-101500").is_err());
        std::fs::write(dir.join("user.db"), "v1").unwrap();
        let first = backup_before_import_in(&dir, "20261204-101500").unwrap();
        assert_eq!(first, "user.db.avant-import-20261204-101500");
        std::fs::write(dir.join("user.db"), "v2").unwrap();
        let second = backup_before_import_in(&dir, "20261204-101500").unwrap();
        let third = backup_before_import_in(&dir, "20261204-101500").unwrap();
        assert_eq!(second, "user.db.avant-import-20261204-101500-2");
        assert_eq!(third, "user.db.avant-import-20261204-101500-3");
        assert_eq!(std::fs::read_to_string(dir.join(&first)).unwrap(), "v1");
        assert_eq!(std::fs::read_to_string(dir.join(&second)).unwrap(), "v2");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn lecture_refuse_un_fichier_trop_gros_absent_ou_non_utf8() {
        let dir = temp("import-limit");
        let file = dir.join("gros.json");
        std::fs::write(&file, vec![b'a'; 11]).unwrap();
        assert!(read_limited(&file, 10).is_err());
        assert_eq!(read_limited(&file, 11).unwrap().len(), 11);
        assert!(read_limited(&dir.join("absent.json"), 10).is_err());
        let bad = dir.join("binaire.json");
        std::fs::write(&bad, [0xff, 0xfe, 0x00]).unwrap();
        assert!(read_limited(&bad, 10).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
