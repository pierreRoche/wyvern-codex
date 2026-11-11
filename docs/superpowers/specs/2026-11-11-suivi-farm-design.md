# Sous-projet 4 — Suivi de farm (MH4U)

Date : 2026-11-11. Dépend des sous-projets 1 (« Où l'obtenir » : sources par quête, chances, espérances, filtres, hypothèses) et 3 (objectifs, liste de courses).

## Objectif

À partir des objectifs de forge (armes et armures) et du stock que le joueur déclare, donner un **plan de farm** : une liste ordonnée de quêtes avec un nombre de passages, qui réunit les matériaux manquants en un minimum de quêtes estimé, en respectant les filtres de recherche.

## 1. Stock et besoins

- **Besoins** : la liste de courses du sous-projet 3 (total des matériaux de tous les objectifs, étape commune comptée une fois). Les zennys sont affichés, hors plan.
- **Stock** : une quantité possédée par matériau, enregistrée par jeu dans `user.db` (réglage JSON `farm.inventory` : identifiant d'objet → entier).
- **Règles de saisie** (champ libre) :
  - nombre à virgule → arrondi à l'entier le plus proche, ,5 vers le haut (2,6 → 3 ; 2,5 → 3 ; 2,4 → 2) ;
  - négatif → 0 ;
  - supérieur au besoin → ramené au besoin ;
  - tout ce qui n'est pas un nombre (texte, vide) → refusé : champ signalé en rouge, dernière valeur valide conservée.
- Si les besoins diminuent, l'affichage utilise min(possédé, besoin) ; la valeur enregistrée n'est pas modifiée. Une quantité d'un matériau absent des besoins est conservée en base et non affichée.
- **Manque** = besoin − min(possédé, besoin).
- **Marge de sécurité** (réglage par jeu `farm.margin`) : Aucune ×1, Prudente ×1,5 (défaut), Large ×2. Cible d'un matériau = manque × marge.

## 2. Plan (module pur)

- **Entrées** : cibles par matériau ; pour chaque quête qui passe les filtres, l'espérance par passage de chaque matériau manquant (même calcul et mêmes hypothèses que « Où l'obtenir »). Chaque quête est évaluée en scénario « tuer » et en scénario « capturer » sur l'ensemble des matériaux ; on retient pour la quête le scénario au meilleur score.
- **Boucle gloutonne** :
  1. score d'une quête = Σ sur les matériaux restants de min(espérance par passage, reste) ÷ reste ;
  2. choisir la quête au meilleur score (égalité : moins d'étoiles, puis nom) ;
  3. nombre de passages = le plus petit qui complète au moins un des matériaux qu'elle rapporte : ⌈min(reste ÷ espérance)⌉ sur ces matériaux ;
  4. retirer passages × espérance des restes (plancher à 0) ; recommencer ;
  5. arrêt quand tout est couvert, ou quand aucune quête filtrée ne rapporte un matériau restant ; ces matériaux sont listés « introuvables avec ces filtres » ;
  6. garde-fou : 30 étapes ; au-delà, plan marqué tronqué.
- **Sortie** : étapes (quête, passages, scénario, gains moyens attendus par matériau, matériaux complétés) ; total de passages ; matériaux introuvables ; drapeau tronqué. Détail par matériau : ses 3 meilleures quêtes selon « Où l'obtenir » avec les mêmes filtres.
- **Limites affichées** : plan en moyenne, sécurisé par la marge ; recalculé à chaque mise à jour du stock.

## 3. Écran « Farm »

- **Accès** : entrée « Farm » dans la barre latérale ; bouton « Ouvrir le plan de farm » dans le panneau « Liste de courses » de la collection.
- **En haut** : nombre d'objectifs, total de zennys, lien vers la collection ; marge de sécurité ; lien vers les hypothèses de calcul ; barre de filtres de « Où l'obtenir », **partagée** avec elle.
- **Ce qu'il te faut** : une ligne par matériau des objectifs : nom (lien vers sa fiche), champ de quantité possédée, « / besoin », état (✓ complet ou « il en manque N »). Les matériaux complets en bas, grisés.
- **Plan conseillé** : étapes numérotées (quête en lien, lieu, étoiles, « × N passages », « capture conseillée » s'il y a lieu, gains moyens attendus, matériaux complétés en vert) ; total de quêtes estimé ; matériaux introuvables avec lien « Réinitialiser les filtres » ; mention « plan tronqué » le cas échéant.
- **Par matériau** (repliable) : 3 meilleures quêtes avec leur chance.
- **Cas vides** : aucun objectif → message et lien vers la collection ; tout complet → « Tout est réuni : direction la forge ! ».

## 4. Architecture

- Domaine pur (`app/src/domain/`) : `inventory.ts` (règles de saisie, lecture du JSON, manque) ; `farmPlan.ts` (boucle, scénario par quête, marge, introuvables, garde-fou).
- Données : regroupement par quête des sources de plusieurs matériaux, à partir de `loadMaterialSources`.
- Écran (`app/src/modules/farm/`) ; entrée de barre latérale ; bouton dans la liste de courses.
- Réglages par jeu : `farm.inventory`, `farm.margin` ; filtres partagés avec « Où l'obtenir ». Aucune modification du pipeline ni de la base de jeu.

## 5. Erreurs

- Saisie invalide : champ en rouge, dernière valeur valide conservée.
- Stock illisible en base : stock vide et notification.
- Quantité pour un objet disparu : ignorée.
- Échec du chargement des sources : « Plan indisponible », le reste de l'écran fonctionne.
- 30 étapes atteintes : plan marqué tronqué.

## 6. Tests

- **Domaine** : règles de saisie ; plan sur des cas calculés à la main (une quête qui couvre deux matériaux passe devant deux quêtes à un seul ; nombre de passages ; marge ; capture retenue quand elle rapporte plus ; matériau introuvable ; garde-fou ; tout complet).
- **Données** : regroupement par quête sur la base de test.
- **Vraie base** : un plan pour deux objectifs réels se calcule et couvre tout.
- **De bout en bout** : objectif → matériaux et plan ; stock saisi → plan plus court ; « 2,6 » → 3 ; « 1 seul monstre » change le plan ; tout retrouvé après redémarrage.

## Écarts d'implémentation

- La saisie du stock est validée à la sortie du champ ou sur Entrée (pas à chaque frappe) ; une saisie refusée laisse le champ en rouge et conserve la dernière valeur valide.
- Les matériaux qui ne s'obtiennent pas en quête (achetés, combinés…) sont listés comme introuvables, sans erreur ; le test sur la vraie base vérifie que ces identifiants sont bien des besoins.
- Deux étapes consécutives sur la même quête et le même scénario sont fusionnées (passages, gains et matériaux complétés additionnés) ; la fusion ne compte pas comme une nouvelle étape pour le garde-fou de 30 étapes.
- Les introuvables sont calculés avant la boucle (aucune quête filtrée ne les rapporte, ni en tuant ni en capturant) : ils sont listés même si le plan est tronqué. Ils sont affichés en deux groupes : « Introuvables en quête » (aucune quête avec les filtres par défaut ; mention « contenu hors version FR » si seul ce contenu les donne) et « Exclus par les filtres » (les filtres par défaut les rendraient trouvables), seul ce second groupe porte le lien « Réinitialiser les filtres ».
- Plan tronqué : le total est formulé « au moins N quêtes ». Un plan sans étape n'affiche ni liste ni total. Les gains moyens inférieurs à 0,1 ne sont pas affichés dans la ligne d'étape.
- Critère sur la vraie base : avec les filtres par défaut, chaque cible non introuvable est couverte par la somme des gains attendus, et aucune option ne rapporte un introuvable.
- Le scénario (tuer ou capturer) est re-choisi à chaque étape, sur les matériaux qui restent, et non une fois pour toutes par quête.
