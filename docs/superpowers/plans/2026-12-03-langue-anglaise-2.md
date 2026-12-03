# Langue anglaise, étape 2 (interface complète) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** en anglais, plus aucun texte d'interface ne reste en français : tous les écrans, messages, aides, libellés produits par les modules de calcul, et les noms de la cantine.

**Architecture :** les textes passent par les dictionnaires typés créés à l'étape 1 (`app/src/i18n`). Pour garder des fichiers lisibles, chaque domaine a son fichier `app/src/i18n/areas/<domaine>.ts` qui exporte la version française et la version anglaise côte à côte ; `fr.ts` et `en.ts` les assemblent. Les composants lisent `useI18n().t` ; les modules de domaine qui produisent du texte reçoivent `t: Messages` (ou `lang`) en paramètre.

**Tech Stack :** React 19, TypeScript, Vitest, Playwright.

Spec : `docs/superpowers/specs/2026-12-03-langue-anglaise-design.md` (étape 2). Étape 1 : `docs/superpowers/plans/2026-12-03-langue-anglaise-1.md`.

## Global Constraints

- Aucune nouvelle dépendance.
- Le français affiché ne change pas : chaque texte français déplacé dans un dictionnaire garde exactement son texte actuel (les tests unitaires et de bout en bout existants, écrits en français, doivent rester verts sans modifier leurs attentes de texte).
- Les données saisies par le joueur (noms de builds, de talismans, de configurations) ne sont jamais traduites.
- Hors étape 2 (étape 3, ne pas toucher) : les textes lus dans les colonnes sans pendant anglais (`state_fr`, `status_fr`, `condition_fr`, `kind_fr`, `mode_fr`, `label_fr`, noms des tirs, enrobages, modificateurs, options d'arme) et les textes rédigés venant des fichiers de règles (notes, sources, règles de la cantine `text_fr` / `title_fr`, conditions d'ouverture). Ils restent affichés tels quels.
- Les champs `nameFr` des types de données gardent leur nom (décision de l'étape 2 : pas de renommage) ; un commentaire sur chaque type concerné indique qu'il contient le nom dans la langue active.
- Commits : message en français, terminé par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ; ne jamais committer `.superpowers/`, `data/`, `pipeline/sources/`.
- Commandes depuis `app/` ; sous Git Bash, préfixer par `export PATH="$HOME/.cargo/bin:$PATH"` pour ce qui compile Rust (tests de bout en bout).
- Les tests de bout en bout tournent en français par défaut (`MHAPP_LANG=fr-FR` dans le harness).

### Méthode commune à chaque tâche

1. **Recenser** les textes visibles des fichiers de la tâche : texte JSX, attributs `title`, `placeholder`, `aria-label`, `alt`, messages passés à `notify`, chaînes renvoyées par les fonctions de domaine et affichées, unités (« pts », « s »), confirmations (`window.confirm`).
2. **Dictionnaire** : créer `app/src/i18n/areas/<domaine>.ts` sur ce modèle :

```ts
export const farmFr = {
  title: "Farm",
  runs: (n: number) => `${n} passage${n > 1 ? "s" : ""}`,
};

export const farmEn: typeof farmFr = {
  title: "Farm",
  runs: (n: number) => `${n} run${n > 1 ? "s" : ""}`,
};
```

puis l'ajouter dans `app/src/i18n/fr.ts` (`farm: farmFr,`) et `app/src/i18n/en.ts` (`farm: farmEn,`). Un texte avec des valeurs devient une fonction ; un pluriel se gère dans la fonction ; un texte avec un lien ou du JSX au milieu est découpé en morceaux (`before`, `link`, `after`) plutôt que de mettre du JSX dans le dictionnaire.
3. **Composants** : `const { t, lang } = useI18n();` (import depuis `../../i18n`), remplacer chaque texte par sa clé. Les nombres passent `lang` aux formats : `formatChance(x, lang)`, `formatPct(x, lang)`, `formatCount(x, lang)`, et tout `toLocaleString("fr-FR")` / `Intl.NumberFormat("fr-FR")` devient fonction de `lang` (`lang === "fr" ? "fr-FR" : "en-US"`).
4. **Domaine** : une fonction de `app/src/domain` qui renvoie un texte affiché reçoit `t: Messages` (import `type Messages` depuis `../i18n`) en dernier paramètre ; ses tests unitaires passent `fr` (import `../../src/i18n/fr`) et gardent leurs attentes françaises, plus au moins une attente anglaise avec `en`. Un tri par nom (`localeCompare(…, "fr")`) sur des noms venant de la base reçoit la langue (`lang`) en paramètre ou la lit dans `db.lang`.
5. **Vérification « plus de français »** : lancer, sur les fichiers de la tâche,
   `grep -nE "[éèêàâçùûôîœÉÈÀ]|\b(Aucun|Aucune|Ajouter|Retirer|Supprimer|Annuler|Enregistrer|Chargement|Quête|Objet|Arme|Armure|Talent|Monstre|Rang|Niveau|Forgée|Objectif|Matériaux|Passages?)\b" <fichiers>`
   — il ne doit rester que des commentaires, des identifiants, des tests de texte venant de la base (étape 3) ou des valeurs de données. Copier la sortie dans le rapport avec, pour chaque ligne restante, la raison.
6. **Test** : chaque tâche ajoute dans `app/tests/e2e/language-screens.spec.ts` (créé par la Task 1) un test qui ouvre ses écrans en anglais (`launchApp({ …, lang: "en-US" })`) et vérifie 2 ou 3 textes anglais visibles (titres, boutons) et l'absence d'un texte français repère de l'écran.
7. `npm run typecheck`, `npx vitest run`, puis les tests de bout en bout des écrans touchés (`npm run test:e2e -- <specs>`), relancer une fois un test qui échoue par dépassement de délai.

### Glossaire anglais (à utiliser partout, termes de la version US de MH4U)

| Français | Anglais |
|---|---|
| Rang inférieur / supérieur / G (« Inf. », « Sup. », « G ») | Low Rank / High Rank / G Rank (« LR », « HR », « G ») |
| Guilde / Caravane / Événement | Guild / Caravan / Event |
| Lame / Artilleur | Blademaster / Gunner |
| Homme / Femme (armures) | Male / Female |
| Grande épée, Épée longue, Épée et bouclier, Lames doubles, Marteau, Corne de chasse, Lance, Lancecanon, Morpho-hache, Volto-hache, Insectoglaive, Arc, Fusarbalète léger, Fusarbalète lourd | Great Sword, Long Sword, Sword and Shield, Dual Blades, Hammer, Hunting Horn, Lance, Gunlance, Switch Axe, Charge Blade, Insect Glaive, Bow, Light Bowgun, Heavy Bowgun |
| Feu, Eau, Foudre, Glace, Dragon | Fire, Water, Thunder, Ice, Dragon |
| Poison, Paralysie, Sommeil, Explosif | Poison, Paralysis, Sleep, Blast |
| Tranchant, Contondant, Tir | Cut, Impact, Shot |
| Affinité, Attaque, Défense, Rareté, Emplacements (joyaux), Joyau, Talisman, Talent, Points de talent | Affinity, Attack, Defense, Rarity, Slots, Decoration, Talisman, Skill, Skill points |
| Tranchant (couleur de la lame) | Sharpness |
| Dépeçage (corps, queue), Capture, Casser une partie, Objet brillant, Récompense | Carve (body, tail), Capture, Break, Shiny drop, Reward |
| Quête clé / urgente / normale | Key quest / Urgent quest / Normal quest |
| Rang de chasseur | Hunter Rank (HR) |
| Forgée / Objectif | Crafted / Goal |
| Liste de courses | Shopping list |
| Passages (farm) | Runs |
| Cantine, talent de félyne, Talent du jour, ingrédient, cuisson | Canteen, Felyne skill, Daily skill, ingredient, cooking |
| Comparateur de dégâts, configuration, coup, combinaison de référence, défense de quête | Damage comparator, setup, move, reference combo, quest defense |
| Hypothèses de calcul | Calculation assumptions |
| apparition aléatoire | random appearance |
| « à vérifier en jeu » | « to check in game » |
| « estimation » | « estimate » |
| « base à mettre à jour » | « database needs updating » |

---

## Fichiers (par tâche)

| Task | Domaine (`i18n/areas/…`) | Fichiers |
|---|---|---|
| 1 | `common.ts`, `terms.ts` | `App.tsx`, `state/useAppData.ts` (notifications), `shell/ErrorScreen.tsx`, `shell/GameSelector.tsx`, `modules/EntityList.tsx`, `modules/EntityPage.tsx`, `modules/routes.tsx`, `modules/settings/AssumptionsPanel.tsx`, `domain/assumptions.ts`, `domain/gameTerms.ts`, `data/queries/weapon.ts` (`WEAPON_TYPE_LABELS` → `t.terms.weaponTypes`), `data/entities.ts` (titres de sections), `data/gameDb.ts` (messages d'erreur affichés), création de `tests/e2e/language-screens.spec.ts` |
| 2 | `encyclopedia.ts` | `modules/monster/*`, `modules/item/*`, `domain/materialFilters.ts`, `domain/dropChance.ts`, `domain/randomQuests.ts`, `domain/questDefense.ts` (libellés) |
| 3 | `gear.ts` | `modules/gear/*`, `modules/collection/*`, `domain/gearTable.ts`, `domain/forgePath.ts`, `domain/collectionStats.ts`, `domain/shoppingList.ts`, `domain/goalShopping.ts`, `data/queries/gearTables.ts` (tri de `armorSkillTrees`) |
| 4 | `comparator.ts` | `modules/comparator/*`, `domain/damage.ts`, `domain/damageCommon.ts`, `domain/damageTypes.ts`, `domain/rangedDamage.ts`, `domain/comparatorState.ts`, `domain/modifierStack.ts`, `domain/moves.ts`, `domain/buildToComparator.ts` |
| 5 | `farm.ts`, `progression.ts` | `modules/farm/*`, `modules/progression/*`, `domain/farmPlan.ts`, `domain/inventory.ts`, `domain/progression.ts`, `domain/materialRanking.ts` |
| 6 | `builds.ts` | `modules/builds/*`, `domain/build.ts`, `domain/buildSearch.ts`, `domain/buildSearchRequest.ts`, `workers/*` |
| 7 | `canteen.ts` | `modules/canteen/*`, `domain/canteen.ts`, `data/queries/canteen.ts` (inchangé sauf besoin) |
| 8 | — | vérification d'ensemble, README |

---

### Task 1 : termes communs, coquille de l'appli, fiches génériques, hypothèses

**Files :** voir le tableau (ligne 1).

**Interfaces :**
- Consumes : `useI18n`, `Messages`, `MESSAGES`, `fr`, `en` (étape 1, `app/src/i18n`).
- Produces :
  - `app/src/i18n/areas/terms.ts` : `termsFr` / `termsEn` avec au moins `ranks: Record<"LR" | "HR" | "G", string>` (fr : « Inf. », « Sup. », « G » ; en : « LR », « HR », « G »), `rankNames` (fr : « Rang inférieur », « Rang supérieur », « Rang G » ; en : « Low Rank », « High Rank », « G Rank »), `hubs: Record<"guild" | "caravan" | "event", string>`, `weaponTypes: Record<string, string>` (les 14 types, clés = celles de `WEAPON_TYPE_LABELS`), `elements: Record<"fire" | "water" | "thunder" | "ice" | "dragon", string>`, `statuses: Record<"poison" | "paralysis" | "sleep" | "blast", string>`, `hunterTypes: Record<"blade" | "gunner", string>` (adapter les clés aux valeurs réellement stockées : `grep -rn "hunter_type\|hunterType" src/domain | head`), `genders`. Ajouter toute autre table de termes partagée par plusieurs écrans.
  - `app/src/i18n/areas/common.ts` : `commonFr` / `commonEn` : textes génériques réutilisés (Chargement…, Fiche introuvable., Liste indisponible, Filtrer…, Fermer, Annuler, Enregistrer, Supprimer, Oui, Non, Aucun résultat, « base à mettre à jour »…) et les notifications de `App.tsx` / `useAppData.ts` (fonctions quand elles ont des valeurs, ex. `comparatorFull: (n: number) => …`).
  - `gameTerms.ts` : `RANK_LABELS` et `HUB_LABELS` sont supprimés ; leurs usages lisent `t.terms.ranks[rank]` / `t.terms.hubs[hub]`. `starsLabel` et `filterStarsLabel` ne changent pas (« G★1 » et « ★5 » sont identiques en anglais).
  - `data/queries/weapon.ts` : `WEAPON_TYPE_LABELS` est supprimé ; `WeaponListEntry.label` n'est plus construit dans la requête : le composant qui l'affiche le construit (`${nameFr} · ${t.terms.weaponTypes[type]}`). Chercher tous les usages (`grep -rn "WEAPON_TYPE_LABELS\|\.label" src`).
  - `data/entities.ts` : `EntityView.sections[].title` devient une clé (`key: "drops" | "quests" | …`) traduite par `EntityPage` via `t.entity.sections[key]` (placer ces textes dans `common.ts` sous `entity`) ; les noms de colonnes affichés dans le tableau `fields` de `EntityPage` restent les noms techniques des colonnes (inchangés).
  - `tests/e2e/language-screens.spec.ts` : fonction `launchEn()` (dossier utilisateur temporaire, `lang: "en-US"`, attend `.home`) réutilisée par les tâches suivantes, et un premier test : en anglais, Paramètres / hypothèses (`sidebar-assumptions`) ouvre un panneau avec un titre anglais, et la liste des quêtes (`sidebar-quest`) affiche un filtre « Filter… ».

- [ ] **Step 1 :** recenser les textes (méthode commune, point 1) et créer `terms.ts`, `common.ts`, les brancher dans `fr.ts` / `en.ts`.
- [ ] **Step 2 :** écrire le test de bout en bout (point 6) et, pour `assumptions.ts` s'il produit du texte, un test unitaire anglais ; vérifier qu'ils échouent (`npx vitest run tests/unit/assumptions.test.ts` ; `npm run test:e2e -- tests/e2e/language-screens.spec.ts`).
- [ ] **Step 3 :** remplacer les textes des fichiers de la tâche (points 3 et 4) ; supprimer `RANK_LABELS`, `HUB_LABELS`, `WEAPON_TYPE_LABELS` et adapter **tous** leurs usages dans l'appli (y compris les fichiers des tâches suivantes : remplacement minimal par `t.terms…`, sans traduire le reste de ces fichiers).
- [ ] **Step 4 :** vérification « plus de français » (point 5) sur les fichiers de la tâche ; `npm run typecheck`, `npx vitest run`, `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/navigation.spec.ts tests/e2e/smoke.spec.ts tests/e2e/errors.spec.ts`.
- [ ] **Step 5 :** commit `feat(i18n): termes communs, coquille et fiches génériques en anglais`.

---

### Task 2 : encyclopédie (fiches monstre et objet, « Où l'obtenir », filtres)

**Files :** voir le tableau (ligne 2).

**Interfaces :**
- Consumes : `t.terms`, `t.common` (Task 1).
- Produces : `app/src/i18n/areas/encyclopedia.ts` (`encyclopediaFr` / `encyclopediaEn`, branché sous `encyclopedia`). Les libellés produits par `materialFilters.ts`, `dropChance.ts`, `randomQuests.ts`, `questDefense.ts` (ex. libellés des types de source : dépeçage, capture…) prennent `t: Messages`. Les onglets de la fiche monstre (faiblesses, zones de dégâts, objets et états, récompenses), les en-têtes de colonnes (tranchant, contondant, tir, éléments via `t.terms.elements`), les badges (« 🎲 apparition aléatoire », état d'ouverture d'une quête via `QuestAccess` : faite / disponible / à vérifier / bloquée), la barre de filtres (`FilterBar`) et les cartes de quête sont traduits. Les noms de parties venant de `condition_fr` (`partName`) restent tels quels (étape 3).
- Test e2e : en anglais, la fiche « Great Jaggi » affiche ses onglets en anglais ; la fiche d'un objet (par Ctrl+K, « Rathalos Scale ») affiche « Where to get it » (ou le titre choisi) et les puces de filtre en anglais.

- [ ] **Step 1 :** recenser, créer `encyclopedia.ts`, brancher.
- [ ] **Step 2 :** tests unitaires anglais pour les fonctions de domaine qui produisent du texte ; test e2e ; vérifier l'échec.
- [ ] **Step 3 :** remplacer les textes ; passer `lang` aux formats de `DropsTab`, `QuestCard`.
- [ ] **Step 4 :** vérification « plus de français », typecheck, vitest, `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/encyclopedia.spec.ts`.
- [ ] **Step 5 :** commit `feat(i18n): encyclopédie en anglais`.

---

### Task 3 : listes d'équipement et collection

**Files :** voir le tableau (ligne 3).

**Interfaces :**
- Produces : `app/src/i18n/areas/gear.ts` (`gear`). Tableaux Armes / Armures (filtres, en-têtes, tris, compteur, « Réinitialiser », « Mes armes » …), Collection (onglets, arbre de forge, détail d'arme, barre de progression, liste de courses, profil Lame / Artilleur, filtres rang / sexe). Le tri de `armorSkillTrees` (`gearTables.ts`) et les tris de `gearTable.ts`, `shoppingList.ts`, `goalShopping.ts` reçoivent la langue.
- Test e2e : en anglais, la liste des armes affiche ses en-têtes de colonnes en anglais (« Rarity », « Affinity ») et la Collection son onglet « Weapons » / « Armor ».

- [ ] **Step 1 à 5 :** méthode commune ; tests `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/gearTables.spec.ts tests/e2e/collection.spec.ts` ; commit `feat(i18n): listes d'équipement et collection en anglais`.

---

### Task 4 : comparateur de dégâts

**Files :** voir le tableau (ligne 4).

**Interfaces :**
- Produces : `app/src/i18n/areas/comparator.ts` (`comparator`). Les détails de calcul et avertissements produits par `damage.ts`, `rangedDamage.ts`, `damageCommon.ts` (ex. « estimation », « par tir complet : N impacts », « défense de quête ×0,70 », « hors distance critique ») prennent `t: Messages` ; les nombres de ces textes passent par les formats de la langue. Les noms de tirs, enrobages, modificateurs et options d'arme (colonnes `_fr` sans pendant anglais) restent tels quels (étape 3).
- Test e2e : en anglais, le comparateur affiche son titre et le bouton d'ajout de configuration en anglais.

- [ ] **Step 1 à 5 :** méthode commune ; tests unitaires existants du comparateur verts avec `fr`, plus des attentes anglaises ; `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/comparator.spec.ts tests/e2e/comparator-ranged.spec.ts tests/e2e/comparator-defense.spec.ts` ; commit `feat(i18n): comparateur en anglais`.

---

### Task 5 : farm et progression

**Files :** voir le tableau (ligne 5).

**Interfaces :**
- Produces : `app/src/i18n/areas/farm.ts` (`farm`) et `app/src/i18n/areas/progression.ts` (`progression`). Farm : objectifs, stock, marge (Aucune / Prudente / Large), plan (étapes, passages, « plan tronqué »), introuvables. Progression : onglets, rang de chasseur, raccourci « J'en suis à ★N » et sa confirmation, prochaine étape, niveaux, fiche de quête (« Quête faite », « Comment la débloquer », « Débloque », case d'apparition aléatoire). Les conditions d'ouverture (`label_fr`) et les sources des règles restent telles quelles (étape 3). Les tris de `farmPlan.ts`, `inventory.ts`, `materialRanking.ts` reçoivent la langue.
- Test e2e : en anglais, la Farm et la Progression affichent leurs titres et onglets en anglais.

- [ ] **Step 1 à 5 :** méthode commune ; `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/farm.spec.ts tests/e2e/progression.spec.ts` ; commit `feat(i18n): farm et progression en anglais`.

---

### Task 6 : builds (assembleur, talismans, recherche, Web Worker)

**Files :** voir le tableau (ligne 6).

**Interfaces :**
- Produces : `app/src/i18n/areas/builds.ts` (`builds`). Les avertissements de `build.ts` (dont `jewelRemovedMessage`, utilisé par `App.tsx`) et le diagnostic « maximum atteignable » de `buildSearch.ts` prennent `t: Messages`. Le Web Worker ne peut pas recevoir de fonctions : la requête envoyée au worker gagne `lang: Lang`, et le worker lit `MESSAGES[lang]` lui-même (import de `../i18n`, sans React : si l'import de `index.tsx` pose problème dans le worker, exporter `MESSAGES` depuis un fichier sans JSX `app/src/i18n/messages.ts` et le réexporter depuis `index.tsx`). Les tris de `build.ts`, `buildSearchRequest.ts`, `TalismanSection.tsx` reçoivent la langue. Les confirmations (suppression d'un build, d'un talisman utilisé) sont traduites.
- Test e2e : en anglais, l'onglet Builds affiche « New », « Duplicate » (ou les libellés choisis) et l'onglet de recherche son bouton de lancement en anglais.

- [ ] **Step 1 à 5 :** méthode commune ; `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/builds.spec.ts tests/e2e/build-search.spec.ts` ; commit `feat(i18n): builds en anglais`.

---

### Task 7 : cantine

**Files :** voir le tableau (ligne 7).

**Interfaces :**
- Produces : `app/src/i18n/areas/canteen.ts` (`canteen`). Onglets, recherche de talent, composition de repas, liste des ingrédients, compteur « N / 24 débloqués », « Possible via le talent du jour ». Noms des talents de félyne, ingrédients et étiquettes : `pickName(lang, nameFr, nameEn)` ; le badge « nom FR à confirmer » n'apparaît qu'en français ; la description d'un talent suit la langue (`descriptionEn` en anglais, repli sur le français). `modules/canteen/names.ts` est adapté en conséquence. Les règles (`text_fr`, `title_fr`, Talent du jour, Pompette…) restent telles quelles (étape 3).
- Test e2e : en anglais, la cantine affiche ses onglets en anglais et un nom d'ingrédient anglais sans badge « nom FR à confirmer ».

- [ ] **Step 1 à 5 :** méthode commune ; `npm run test:e2e -- tests/e2e/language-screens.spec.ts tests/e2e/cantine.spec.ts` ; commit `feat(i18n): cantine en anglais`.

---

### Task 8 : vérification d'ensemble et README

**Files :**
- Modify : `README.md`, `app/tests/e2e/language-screens.spec.ts`
- Test : suite complète

- [ ] **Step 1 :** vérification « plus de français » (point 5) sur `app/src/modules`, `app/src/shell`, `app/src/domain`, `app/src/App.tsx`, `app/src/state` ; corriger tout texte d'interface oublié (l'ajouter au dictionnaire de son domaine).
- [ ] **Step 2 :** ajouter un test « tour en anglais » dans `language-screens.spec.ts` : en anglais, cliquer chaque entrée de la barre latérale et vérifier qu'aucun des mots repères français suivants n'est visible dans `main` : « Chargement », « Aucun », « Ajouter », « Supprimer », « Quêtes », « Objectifs », « Matériaux » (`await expect(page.locator("main")).not.toContainText(mot)`), en tolérant les textes de la base listés comme étape 3 (choisir des mots repères qui n'y apparaissent pas).
- [ ] **Step 3 :** README, section « Langue » : remplacer la phrase « Les écrans sont traduits progressivement : … » par « Tous les écrans sont traduits. Restent en français, en attendant leur traduction dans la base de jeu : les états des monstres, les conditions de récompense, les munitions et enrobages, les modes des coups, les conditions d'ouverture des quêtes et les notes des règles. »
- [ ] **Step 4 :** `npm run typecheck`, `npx vitest run`, `npm run test:e2e` (suite complète, relancer une fois un test qui échoue par dépassement de délai).
- [ ] **Step 5 :** commit `test(i18n): tour de l'appli en anglais, README`.
