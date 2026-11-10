import { IncompatibleGameDb, MissingGameDb } from "../data/gameDb";

export function ErrorScreen({ error }: { error: Error }) {
  let title = "Erreur inattendue";
  let message = error.message;
  if (error instanceof MissingGameDb) {
    title = "Base de jeu absente";
    message = `Fichier introuvable : ${error.path}. Générer la base avec : .venv/Scripts/python -m pipeline build mh4u`;
  } else if (error instanceof IncompatibleGameDb) {
    title = "Base de jeu incompatible";
    message = `Schéma ${error.found ?? "inconnu"}, attendu ${error.expected}. Régénérer la base avec le pipeline.`;
  }
  return (
    <div className="error-screen" data-testid="error-screen" role="alert">
      <h2>{title}</h2>
      <p data-testid="error-message">{message}</p>
    </div>
  );
}
