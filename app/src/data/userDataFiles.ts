import { invoke } from "@tauri-apps/api/core";

/** Fichiers de sauvegarde du joueur : les fenêtres natives sont ouvertes côté Rust, le front ne fournit aucun chemin. */
export interface UserDataFiles {
  /** Ouvre « Enregistrer sous » et écrit le texte ; false si l'utilisateur annule. */
  exportFile(json: string, defaultName: string): Promise<boolean>;
  /** Ouvre « Ouvrir » et renvoie le contenu du fichier ; null si l'utilisateur annule. */
  importFile(): Promise<string | null>;
  /** Copie user.db avant un import ; renvoie le nom du fichier de sauvegarde. */
  backupBeforeImport(): Promise<string>;
}

export const tauriUserDataFiles: UserDataFiles = {
  exportFile: (json, defaultName) => invoke<boolean>("export_user_data", { json, defaultName }),
  importFile: () => invoke<string | null>("import_user_data"),
  backupBeforeImport: () => invoke<string>("backup_user_db_before_import"),
};
