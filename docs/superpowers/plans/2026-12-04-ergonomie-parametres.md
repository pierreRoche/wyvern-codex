# Ergonomie : retour arrière, listes en colonnes, panneau Paramètres — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** section Talents repliée dans le comparateur, listes longues en colonnes, retour arrière (boutons, Alt+flèches, souris) qui retrouve la position et l'onglet, panneau Paramètres (Général, Affichage, Calculs, Données du joueur, À propos).

**Architecture :** l'historique existant (`app/src/shell/history.ts`, déjà branché sur Alt+← / Alt+→ dans `App.tsx`) gagne une position de défilement et un onglet par entrée ; l'en-tête reçoit les boutons ← →. Un nouveau `SettingsPanel` (même présentation que l'actuel `AssumptionsPanel`, qui devient sa section Calculs) regroupe les réglages de l'en-tête et de la barre latérale. L'export / import passe par le module officiel `tauri-plugin-dialog` (fenêtres natives) et deux commandes Rust qui lisent / écrivent le fichier choisi.

**Tech Stack :** React 19, TypeScript, Tauri 2 (Rust), Vitest, Playwright.

Spec : `docs/superpowers/specs/2026-12-04-ergonomie-parametres-design.md`.

## Global Constraints

- Une seule nouvelle dépendance : `@tauri-apps/plugin-dialog` (npm) et `tauri-plugin-dialog` (Cargo), version 2, permission minimale `dialog:allow-open` et `dialog:allow-save` dans `app/src-tauri/capabilities/default.json`.
- Tous les textes visibles passent par les dictionnaires (`app/src/i18n`, fichiers `areas/<domaine>.ts`, `xxxFr` et `xxxEn: typeof xxxFr`), en français et en anglais ; termes du glossaire anglais des étapes précédentes.
- Test ids gardés : `toggle-hidden`, `toggle-on-top`, `lang-switch`, `lang-fr`, `lang-en`, `db-outdated`. Nouveaux : `nav-back`, `nav-forward`, `open-settings`, `open-about`, `settings-panel`, `settings-close`, sections `settings-general`, `settings-display`, `settings-calculations`, `settings-data`, `settings-about`, boutons `data-export`, `data-import`, `data-reset`, texte `about-version`.
- Réglages existants inchangés (clés `SETTING_KEYS`, `GAME_SETTING_KEYS`) ; aucune migration de `user.db`.
- Les e2e tournent en français (`MHAPP_LANG=fr-FR`) ; ne jamais committer `.superpowers/`, `data/`, `pipeline/sources/` ; commits en français terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Commandes depuis `app/` : `npm run typecheck`, `npx vitest run`, `npm run test:e2e -- <specs>` (Git Bash : `export PATH="$HOME/.cargo/bin:$PATH"` d'abord ; relancer une fois un test qui échoue par dépassement de délai) ; Rust : `cargo test` dans `app/src-tauri`.

## Fichiers (par tâche)

| Tâche | Fichiers |
|---|---|
| 1 | `modules/comparator/ConfigColumn.tsx`, `modules/EntityList.tsx`, `styles.css`, e2e `comparator.spec.ts`, `encyclopedia.spec.ts` (ou le spec qui ouvre une liste de noms) |
| 2 | `shell/history.ts`, `shell/NavButtons.tsx` (nouveau), `shell/useScrollRestore.ts` (nouveau), `App.tsx`, `modules/monster/MonsterPage.tsx`, `modules/builds/BuildsPage.tsx`, `modules/canteen/CanteenPage.tsx`, `i18n/areas/common.ts`, tests `tests/unit/history.test.ts`, e2e `tests/e2e/navigation.spec.ts` (nouveau) |
| 3 | `modules/settings/SettingsPanel.tsx` (nouveau), `modules/settings/AboutSection.tsx` (nouveau), `modules/settings/AssumptionsPanel.tsx` → section, `shell/Sidebar.tsx`, `App.tsx`, `i18n/areas/settings.ts` (nouveau), `data/queries/meta.ts` (si absent), e2e harness + specs qui utilisent les réglages déplacés, `tests/e2e/settings.spec.ts` (nouveau) |
| 4 | `data/userData.ts` (nouveau), `data/userDb.ts`, `modules/settings/DataSection.tsx` (nouveau), `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`, `src-tauri/capabilities/default.json`, `package.json`, tests `tests/unit/userData.test.ts` |
| 5 | `README.md`, suite complète |

---

### Task 1 : talents repliés et listes en colonnes

**Interfaces :** aucune.

- [ ] **Step 1 :** e2e qui échouent : dans le spec du comparateur, à l'ouverture d'une configuration, les trois `<details>` (Talents, Objets, Repas) sont fermés (`expect(page.locator("details").first()).not.toHaveAttribute("open")` ou équivalent ciblé sur la colonne de configuration) ; dans le spec de l'encyclopédie, la liste des objets, fenêtre à la largeur par défaut du harness, a un style calculé `column-count` différent de `1` ou bien deux éléments de la liste ont un `boundingBox().x` différent.
- [ ] **Step 2 :** lancer ces e2e → échec.
- [ ] **Step 3 :** `ConfigColumn.tsx:185` : `<details key={kind}>` (plus d'`open`). `styles.css` : classe `.multi-col` pour les listes de cases du comparateur (`columns: 14rem auto; column-gap: 16px;` et `.multi-col > * { break-inside: avoid; }`), classe `.multi-col-names` pour `EntityList` (`columns: 16rem auto; column-gap: 24px;` même `break-inside`). Les appliquer au conteneur des cases de chaque section et à la liste de `EntityList.tsx`.
- [ ] **Step 4 :** `npm run typecheck`, `npx vitest run`, e2e comparateur + encyclopédie.
- [ ] **Step 5 :** commit `feat(ergonomie): talents repliés, listes en colonnes`.

---

### Task 2 : retour arrière avec position et onglet

**Interfaces :**
- Produces (`shell/history.ts`) :

```ts
export interface Entry { route: Route; scrollTop: number; tab?: string }
export interface History { entries: Entry[]; index: number }
export function push(h: History, r: Route, scrollTop: number): History; // range scrollTop dans l'entrée quittée, ajoute { route: r, scrollTop: 0 }
export function back(h: History, scrollTop: number): History;           // idem : garde scrollTop de l'entrée quittée
export function forward(h: History, scrollTop: number): History;
export function setTab(h: History, tab: string): History;               // onglet de l'entrée courante
export function current(h: History): Route;
export function currentEntry(h: History): Entry;
export function canBack(h: History): boolean;
export function canForward(h: History): boolean;
```
  (`push` sur la même route que l'entrée courante garde le comportement actuel des `open*` qui ne poussent pas si l'écran est déjà affiché.)
- `App.tsx` lit `main.scrollTop` via une ref au moment de `push` / `back` / `forward`.
- `shell/useScrollRestore.ts` : `useScrollRestore(mainRef, entry, restoring)` ; quand `restoring` est vrai (navigation par retour / suivant), observe `main` avec `ResizeObserver` et pose `scrollTop = entry.scrollTop` à chaque changement de taille jusqu'à l'atteindre ou 2000 ms ; sinon met `scrollTop = 0`.
- Pages à onglets : `MonsterPage`, `BuildsPage`, `CanteenPage` reçoivent `tab?: string` (onglet initial, s'il est valide) et `onTab(tab: string)` (appelé à chaque changement d'onglet → `setHistory((h) => setTab(h, tab))`). La fiche monstre garde son « dernier onglet utilisé » quand `tab` est absent.
- `shell/NavButtons.tsx` : boutons ← → (`nav-back`, `nav-forward`, `disabled` selon `canBack` / `canForward`, `title` / `aria-label` traduits : FR « Précédent (Alt+←) », « Suivant (Alt+→) » ; EN « Back (Alt+←) », « Forward (Alt+→) »), placés dans l'en-tête avant le titre.
- Clavier (déjà présent dans `App.tsx`) : ne rien faire si `document.activeElement` est un `input`, `textarea`, `select` ou `[contenteditable]` (fonction pure `isTypingTarget(el: Element | null): boolean` exportée et testée).
- Souris : `window` `mouseup` avec `e.button === 3` → retour, `e.button === 4` → suivant, `e.preventDefault()` ; aussi `preventDefault` sur `mousedown` de ces boutons.

- [ ] **Step 1 :** tests unitaires qui échouent (`tests/unit/history.test.ts`) : `push` range la position de l'entrée quittée ; `back` puis `forward` rendent les positions rangées ; `setTab` ; `canBack` / `canForward` aux bornes ; `isTypingTarget` (input, textarea, select, contenteditable, button → false). E2e `navigation.spec.ts` : (a) farm → défiler `main` vers le bas → clic sur un lien de quête → `Alt+ArrowLeft` → l'écran Farm est affiché et `main.scrollTop` vaut la position d'avant à ±40 px ; (b) fiche monstre (Rathalos) → onglet Récompenses → clic sur un objet → clic `nav-back` → onglet Récompenses actif ; (c) `nav-back` désactivé au lancement.
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 :** implémentation.
- [ ] **Step 4 :** `npm run typecheck`, `npx vitest run`, e2e `navigation.spec.ts` et les specs des écrans à onglets (monstre, builds, cantine).
- [ ] **Step 5 :** commit `feat(ergonomie): retour arrière qui retrouve la position et l'onglet`.

---

### Task 3 : panneau Paramètres (Général, Affichage, Calculs, À propos)

**Interfaces :**
- `SettingsPanel({ section, onClose, …réglages })` : panneau à droite (mêmes classes CSS que l'actuel `AssumptionsPanel` : `.side-panel`), test id `settings-panel`, bouton ✕ `settings-close`, fermeture par Échap et clic sur le fond. Sections dans l'ordre : `general`, `display`, `calculations`, `data` (vide dans cette tâche : titre seul, rempli en Task 4), `about` ; chacune `<section id="settings-<id>" data-testid="settings-<id>">`. À l'ouverture avec `section`, la section est amenée en vue (`scrollIntoView`).
- `App.tsx` : `const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null)` ; `openSettings(section: SettingsSection = "general")` ; remplace `assumptionsOpen` ; tous les `onOpenAssumptions` deviennent `() => openSettings("calculations")`.
- Contenu :
  - Général : `LangSwitch` (déplacé depuis la barre latérale, test ids inchangés), `GameSelector` (déplacé depuis l'en-tête), case « Toujours au premier plan » (`toggle-on-top`).
  - Affichage : case « Afficher le contenu caché » (`toggle-hidden`).
  - Calculs : le contenu actuel d'`AssumptionsPanel` (devient `AssumptionsSection`, sans son propre cadre ni bouton de fermeture) et le sélecteur de marge du farm (×1 / ×1,5 / ×2, mêmes valeurs et même réglage que l'écran Farm, via les props `margin` / `onMargin` déjà dans `App.tsx`).
  - À propos (`AboutSection.tsx`) : nom « Wyvern Codex » et version (`getVersion()` de `@tauri-apps/api/app`, texte `about-version`), « Projet de fan non officiel, sans lien avec Capcom. » / « Unofficial fan project, not affiliated with Capcom. », « Licence MIT — pierreRoche », sources : « GHS — base de données MH4U (licence MIT) » et « Kiranico — https://kiranico.com » (adresses en texte sélectionnable, `user-select: text`), base de jeu chargée : jeu, version de schéma (`db.schemaVersion`), date de construction (`meta.built_at`, format de date de la langue), pages Kiranico en cache (`meta.source_versions` → `kiranico_cached_pages`). Lecture de `meta` par une requête `loadMeta(db): Promise<Map<string, string>>` (réutiliser celle de `gameDb.ts` si elle existe).
- `Sidebar.tsx` : retire `LangSwitch` et l'entrée « Hypothèses de calcul » (`sidebar-assumptions`) ; ajoute en bas les boutons `open-settings` (⚙, texte « Paramètres » / « Settings ») et `open-about` (i, `aria-label` « À propos » / « About ») ; garde `db-outdated`.
- En-tête : `NavButtons` (Task 2) et le titre seulement.
- Harness e2e (`app/tests/e2e/harness.ts` ou équivalent) : aide `openSettings(page, section?)` qui clique `open-settings` et attend `settings-panel` ; mettre à jour les specs existantes qui cliquent `toggle-hidden`, `toggle-on-top`, `lang-fr`, `lang-en`, `sidebar-assumptions` ou le sélecteur de jeu pour ouvrir d'abord le panneau.

- [ ] **Step 1 :** e2e qui échouent (`settings.spec.ts`) : ⚙ ouvre le panneau ; `lang-en` dans le panneau passe l'appli en anglais ; `toggle-hidden` dans le panneau ; Échap ferme ; un lien « hypothèses » d'une fiche objet ouvre le panneau avec `settings-calculations` visible ; `open-about` montre `about-version` non vide ; l'en-tête ne contient plus `toggle-hidden`.
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 :** implémentation ; dictionnaire `areas/settings.ts`.
- [ ] **Step 4 :** `npm run typecheck`, `npx vitest run`, `npm run test:e2e` (suite complète : beaucoup de specs touchent les réglages déplacés).
- [ ] **Step 5 :** commit `feat(ergonomie): panneau Paramètres et À propos`.

---

### Task 4 : données du joueur (exporter, importer, réinitialiser)

**Interfaces :**
- `data/userData.ts` (pur, testé) :

```ts
export interface UserDataFile {
  app: "wyvern-codex"; format: 1; exported_at: string;
  settings: { key: string; value: string }[];
  progress: { entity_id: string; state: string; updated_at: string }[];
}
export function serializeUserData(settings: UserDataFile["settings"], progress: UserDataFile["progress"], now: Date): string; // JSON indenté 2
export function parseUserData(text: string): UserDataFile | null; // null si JSON invalide, app/format différents ou lignes mal formées (chaînes attendues)
export function backupFileName(now: Date): string; // "wyvern-codex-sauvegarde-AAAA-MM-JJ.json" (date locale)
```
- `data/userDb.ts`, `UserDb` gagne :

```ts
dumpAll(): Promise<{ settings: { key: string; value: string }[]; progress: { entity_id: string; state: string; updated_at: string }[] }>;
replaceAll(data: { settings: …; progress: … }): Promise<void>; // DELETE puis INSERT des deux tables (instructions idempotentes, cf. commentaire des migrations)
resetGame(game: string): Promise<void>; // DELETE FROM progress WHERE entity_id LIKE '<game>:%' ; DELETE FROM settings WHERE key LIKE '<game>:%'
```
- Rust (`lib.rs`) : commandes `export_user_data(path: String, json: String) -> Result<(), String>` (écrit le fichier) et `import_user_data(path: String) -> Result<String, String>` (lit au plus 50 Mo, UTF-8) ; enregistrées dans `generate_handler!` ; `tauri_plugin_dialog::init()` ajouté au builder.
- `DataSection.tsx` (section `data` du panneau) :
  - Exporter (`data-export`) : `save({ defaultPath: backupFileName(new Date()), filters: [{ name: "JSON", extensions: ["json"] }] })` ; annulé → rien ; sinon `dumpAll` → `serializeUserData` → `invoke("export_user_data")` ; notification de succès ou d'erreur.
  - Importer (`data-import`) : `open({ multiple: false, filters: [{ name: "JSON", extensions: ["json"] }] })` ; `invoke("import_user_data")` → `parseUserData` ; `null` → notification « Fichier de sauvegarde invalide » ; sinon `window.confirm` (« Remplacer ta progression et tes réglages actuels par ceux du fichier ? ») → `replaceAll` → `window.location.reload()`.
  - Réinitialiser (`data-reset`) : `window.confirm` (« Effacer la progression et les réglages de <jeu> ? Pense à exporter une sauvegarde avant. Cette action est définitive. ») → `resetGame(game)` → `window.location.reload()`.
  - Textes FR / EN dans `areas/settings.ts`.

- [ ] **Step 1 :** tests qui échouent : `tests/unit/userData.test.ts` (aller-retour `serializeUserData` → `parseUserData` ; refus : texte non JSON, `app` différent, `format: 2`, `settings` qui n'est pas un tableau, ligne sans `value` ; `backupFileName(new Date(2026, 11, 4))` → `wyvern-codex-sauvegarde-2026-12-04.json`) ; tests de `dumpAll` / `replaceAll` / `resetGame` avec l'exécuteur SQL de test déjà utilisé par les tests de `userDb` ; test Rust : `export_user_data` puis `import_user_data` sur un fichier temporaire redonnent le même texte.
- [ ] **Step 2 :** lancer → échec.
- [ ] **Step 3 :** `npm install @tauri-apps/plugin-dialog@^2` ; `tauri-plugin-dialog = "2"` dans `Cargo.toml` ; permissions ; implémentation.
- [ ] **Step 4 :** `npm run typecheck`, `npx vitest run`, `cargo test` (dans `app/src-tauri`), e2e `settings.spec.ts` (vérifier au moins que la section `settings-data` montre les trois boutons ; les fenêtres natives ne sont pas pilotables en e2e).
- [ ] **Step 5 :** commit `feat(ergonomie): exporter, importer et réinitialiser les données du joueur`.

---

### Task 5 : README et vérification d'ensemble

- [ ] **Step 1 :** README, section des fonctionnalités : ajouter « Retour arrière (boutons ← →, Alt+←/→, boutons latéraux de la souris) » et « Panneau Paramètres : langue, affichage, hypothèses de calcul, sauvegarde / restauration des données du joueur, À propos ». Section « Langue » : le sélecteur FR / EN est dans les Paramètres.
- [ ] **Step 2 :** `npm run typecheck`, `npx vitest run`, `npm run test:e2e` (suite complète), `cargo test`.
- [ ] **Step 3 :** commit `docs: README, retour arrière et Paramètres`.
