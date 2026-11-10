/**
 * Une exécution annulée ne referme la base qu'elle vient de charger que si elle en est encore
 * propriétaire (référence courante identique). Sinon le nettoyage ou un passage plus récent s'en
 * est chargé : le plugin SQL identifie les connexions par chemin, refermer un handle périmé
 * pourrait couper la connexion active du passage suivant.
 */
export function shouldCloseLoaded<T>(loaded: T | null, current: T | null): boolean {
  return loaded !== null && loaded === current;
}
