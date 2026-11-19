# Roadmap — Appli compagnon Monster Hunter

## Vision

Appli PC (Windows) hors-ligne, en français, utilisée à côté d'un émulateur pour jouer aux anciens Monster Hunter.
Elle fournit les données absentes des jeux (faiblesses, hitzones, % de drop…) et des outils qui manquent
même sur Kiranico (comparateur de dégâts, recherche de drops par quête, suivi de collection, etc.).

- **Usage** : personnel (pas de publication prévue pour l'instant).
- **V1** : Monster Hunter 4 Ultimate.
- **Cible long terme** : tous les jeux de MH1 à MHGU.
- **Langue** : français, avec les noms identiques à la version FR du jeu (référence : kiranico.com/fr).
- **Stack** : Tauri + React + TypeScript (appli), Python (pipeline de données), SQLite (stockage).

## Sous-projets

Chaque sous-projet suit son propre cycle : spec → plan → implémentation (TDD) → validation.

| # | Sous-projet | Contenu | Dépend de | Statut |
|---|---|---|---|---|
| 0 | **Fondations** | Schéma de données multi-jeux, pipeline d'import MH4U, stockage local, shell de l'appli, recherche globale, base utilisateur | — | ✅ Terminé (0a pipeline, 0c qualité, 0d quêtes, 0b appli) |
| 1 | **Encyclopédie + recherche de drops** | Fiches monstres complètes ; matériau → quêtes classées par chance d'obtention ; filtres (lieu Guilde/Caravane/Événement, catégorie, rang…) | 0 | ✅ Terminé (spec et plan 2026-11-10) |
| 2 | **Comparateur de dégâts** | Armes de corps à corps : monstre + état + 1 à 4 configurations (arme, tranchant, mécanique, talents, objets, repas) → dégâts moyens par partie ; configurations nommées | 0 | ✅ Terminé (spec et plan 2026-11-10) |
| 3 | **Arbres de forge + collection** | Arbres d'armes en graphe, armures par set (profil Lame/Artilleur, sexe), états « forgée » et « objectif », chemin et matériaux, liste de courses, progression en % | 0 | ✅ Terminé (spec et plan 2026-11-11) |
| 4 | **Suivi de farm** | Stock déclaré, matériaux manquants, plan de farm glouton avec marge de sécurité et filtres | 1, 3 | ✅ Terminé (spec et plan 2026-11-11) |
| 5 | **Progression** | Quêtes clés pour changer de rang, déblocage des quêtes cachées | 0, 1 | ✅ Terminé (spec et plan 2026-11-11) |
| 6 | **Constructeur de build** | Assembleur manuel : armure, arme, talisman, joyaux → talents actifs, défense, résistances ; builds nommés ; talismans ; envoi au comparateur | 0, 2, 3 | ✅ Terminé (spec et plan 2026-11-12) |
| 6b | **Recherche de builds** | Recherche automatique par talents et résistances, résultats ouverts dans l'assembleur | 6 | ✅ Terminé (spec et plan 2026-11-13) |
| 7 | **Cantine** | Talents de repas (félyne), combinaisons d'ingrédients et cuissons → bonus et talents, quêtes qui débloquent les ingrédients | 0, 5 | ✅ Terminé (spec et plan 2026-11-17) |
| 8 | **Comparateur : arcs et fusarbalètes** | Munitions, niveaux de charge, enrobages dans le comparateur de dégâts | 2 | ✅ Terminé (spec et plan 2026-11-17) |
| 9 | **Comparateur : coup exact et défense de quête** | Choix du coup parmi toutes les valeurs de mouvement ; multiplicateur de défense de la quête | 2 | ✅ Terminé (spec et plan 2026-11-18) |

**V1 MH4U = sous-projets 0, 1 et 2.**

## Sources de données

- Base SQLite de l'appli open source *MH4U Database* (Gathering Hall Studios, licence MIT) :
  `gatheringhallstudios/MonsterHunter4UDatabase`, fichier `app/src/main/assets/databases/mh4u.db.zip`.
- Kiranico FR (noms français, vérification croisée).
- Tableurs communautaires (valeurs de mouvement), saisis dans des fichiers versionnés.
- Pour plus tard : `gatheringhallstudios/MHGenDatabase` (MHGU), `sepalani/MH3DB` (MH3), Monster Hunter Wiki.
