# Langue anglaise, étape 1 (infrastructure et noms du jeu) — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'appli choisit le français ou l'anglais (langue de Windows au premier lancement, puis sélecteur FR / EN retenu), affiche les noms du jeu dans cette langue, cherche dans les deux langues, et traduit la barre latérale, l'en-tête et la palette de recherche.

**Architecture :** un module `app/src/i18n` (dictionnaires typés `fr` / `en`, détection de la langue, contexte React). La base de jeu ouverte reçoit une langue (`withLang`) ; les requêtes construisent leurs colonnes de texte avec `loc(db, "x.name")`, qui lit `x.name_en` ou `x.name_fr` avec repli sur l'autre langue. Un nouvel objet base par langue relance tous les chargements des écrans (ils dépendent déjà de `db`).

**Tech Stack :** React 19, TypeScript, Tauri 2 (Rust), SQLite (plugin SQL), Vitest, Playwright.

Spec : `docs/superpowers/specs/2026-12-03-langue-anglaise-design.md`.

## Global Constraints

- Aucune nouvelle dépendance npm ou Cargo.
- Langues : `type Lang = "fr" | "en"`. Langue système commençant par `fr` (insensible à la casse) → `fr`, sinon `en`.
- Réglage global `app.language` (table `settings` de `user.db`, clé non préfixée par le jeu), valeur `"fr"` ou `"en"` ; absente ou invalide → langue système.
- Les données saisies par le joueur (noms de builds, talismans, configurations) ne sont jamais traduites.
- Une valeur anglaise vide → valeur française (jamais de case vide).
- Les tests de bout en bout existants tournent en français sans modification de leurs sélecteurs.
- Commits : message en français, terminé par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ; ne jamais committer `.superpowers/`, `data/`, `pipeline/sources/`.
- Commandes : depuis `app/` ; sous Git Bash, préfixer par `export PATH="$HOME/.cargo/bin:$PATH"` pour tout ce qui compile Rust.
- Hors étape 1 (ne pas toucher) : textes des écrans autres que barre latérale, en-tête, accueil, chargement et palette (étape 2) ; colonnes sans pendant anglais `state_fr`, `status_fr`, `condition_fr`, `kind_fr`, `mode_fr`, `label_fr`, `ranged_shots.name_fr`, `ranged_coatings.name_fr`, `modifiers.name_fr`, `weapon_options.name_fr` (étape 3) ; affichage des noms de la cantine (étape 2).
- Convention de transition (étape 1 seulement) : dans les résultats de requête, les champs historiques `name_fr` / `nameFr` (et `item_name`, `label`…) contiennent le texte **dans la langue active** quand la requête utilise `loc`. Exceptions où `nameFr` et `nameEn` restent les vrais noms français et anglais, pour un titre et un sous-titre : `loadEntity`, `loadMonster`, l'objet de `loadMaterialSources`, l'index de recherche, la cantine. Le renommage en `name` est fait à l'étape 2.

---

## Fichiers

- Créer `app/src/i18n/lang.ts` : `Lang`, `LANGS`, `parseLang`, `systemLang`, `detectLang`, `pickName` (fonctions pures).
- Créer `app/src/i18n/fr.ts`, `app/src/i18n/en.ts` : dictionnaires (étape 1 : en-tête, barre latérale, palette, types d'entités, sélecteur).
- Créer `app/src/i18n/index.tsx` : `MESSAGES`, `LangProvider`, `useI18n`.
- Créer `app/src/shell/LangSwitch.tsx` : sélecteur FR / EN.
- Modifier `app/src/domain/format.ts` : paramètre `lang`.
- Modifier `app/src/data/gameDb.ts` : `lang`, `withLang`, `loc`, type `QueryDb`.
- Modifier `app/src/data/entities.ts`, `app/src/data/search.ts`, `app/src/data/queries/{armorSets,builds,canteen,damageRules,forge,gearTables,materialSources,monster,moves,progression,questDefense,weapon}.ts`.
- Modifier `app/src/data/fileOps.ts`, `app/src-tauri/src/lib.rs` : langue système forcée par `MHAPP_LANG`.
- Modifier `app/src/data/userDb.ts` (`SETTING_KEYS.language`), `app/src/state/useAppData.ts`, `app/src/App.tsx`, `app/src/shell/Sidebar.tsx`, `app/src/shell/SearchPalette.tsx`, `app/src/shell/labels.ts`, `app/src/modules/EntityPage.tsx`, `app/src/modules/monster/MonsterPage.tsx`, `app/src/modules/item/ItemPage.tsx`, `app/src/styles.css`.
- Tests : créer `app/tests/unit/i18n.test.ts`, `app/tests/unit/localizedQueries.test.ts`, `app/tests/e2e/language.spec.ts` ; modifier `app/tests/unit/format.test.ts`, `app/tests/unit/gameDb.test.ts`, `app/tests/unit/search.test.ts`, `app/tests/unit/realDb.test.ts`, `app/tests/e2e/harness.ts`.
- Doc : `README.md` (section « Langue »).

---

### Task 1 : module i18n (langue, dictionnaires, contexte) et formats de nombres

**Files :**
- Create : `app/src/i18n/lang.ts`, `app/src/i18n/fr.ts`, `app/src/i18n/en.ts`, `app/src/i18n/index.tsx`
- Modify : `app/src/domain/format.ts`
- Test : `app/tests/unit/i18n.test.ts`, `app/tests/unit/format.test.ts`

**Interfaces :**
- Produces : `type Lang = "fr" | "en"` ; `LANGS: Lang[]` ; `parseLang(v: string | null | undefined): Lang | null` ; `systemLang(tag: string | null | undefined): Lang` ; `detectLang(stored: string | null, system: string | null | undefined): Lang` ; `pickName(lang: Lang, fr: string, en: string): { main: string; other: string }` ; `type Messages` ; `fr: Messages`, `en: Messages` ; `MESSAGES: Record<Lang, Messages>` ; `LangProvider({ lang, setLang, children })` ; `useI18n(): { lang: Lang; t: Messages; setLang: (l: Lang) => void }` ; `formatChance(chance, lang = "fr")`, `formatPct(pct, lang = "fr")`, `formatCount(x, lang = "fr")`.

- [ ] **Step 1 : écrire les tests**

`app/tests/unit/i18n.test.ts` :

```ts
import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { detectLang, parseLang, pickName, systemLang } from "../../src/i18n/lang";

/** Chemins des feuilles d'un dictionnaire, avec leur type (« string » ou « function »). */
function leaves(o: unknown, prefix = ""): string[] {
  if (typeof o === "string" || typeof o === "function") return [`${prefix}:${typeof o}`];
  return Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe("dictionnaires", () => {
  it("fr et en ont les mêmes clés et les mêmes types", () => {
    expect(leaves(en).sort()).toEqual(leaves(fr).sort());
  });
  it("aucune valeur anglaise vide", () => {
    const empty = leaves(en).filter((l) => l.endsWith(":string"))
      .map((l) => l.split(":")[0])
      .filter((path) => (path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string).trim() === "");
    expect(empty).toEqual([]);
  });
});

describe("choix de la langue", () => {
  it("langue système", () => {
    expect(systemLang("fr-FR")).toBe("fr");
    expect(systemLang("fr")).toBe("fr");
    expect(systemLang("FR-ca")).toBe("fr");
    expect(systemLang("en-US")).toBe("en");
    expect(systemLang("de-DE")).toBe("en");
    expect(systemLang(undefined)).toBe("en");
  });
  it("réglage enregistré prioritaire, sinon langue système", () => {
    expect(parseLang("en")).toBe("en");
    expect(parseLang("de")).toBeNull();
    expect(parseLang(null)).toBeNull();
    expect(detectLang("en", "fr-FR")).toBe("en");
    expect(detectLang("fr", "en-US")).toBe("fr");
    expect(detectLang(null, "fr-FR")).toBe("fr");
    expect(detectLang("n'importe quoi", "de-DE")).toBe("en");
  });
  it("nom principal et nom secondaire", () => {
    expect(pickName("fr", "Grand Jaggi", "Great Jaggi")).toEqual({ main: "Grand Jaggi", other: "Great Jaggi" });
    expect(pickName("en", "Grand Jaggi", "Great Jaggi")).toEqual({ main: "Great Jaggi", other: "Grand Jaggi" });
    expect(pickName("en", "Nom", "")).toEqual({ main: "Nom", other: "" });
    expect(pickName("fr", "Rathalos", "Rathalos")).toEqual({ main: "Rathalos", other: "" });
  });
});
```

Ajouter à `app/tests/unit/format.test.ts`, dans le `describe("formats")` :

```ts
  it("en anglais", () => {
    expect(formatChance(0.042, "en")).toBe("4.2%");
    expect(formatChance(1, "en")).toBe("100%");
    expect(formatChance(0.996, "en")).toBe("> 99%");
    expect(formatChance(0.0004, "en")).toBe("< 0.1%");
    expect(formatPct(2.5, "en")).toBe("2.5%");
    expect(formatCount(3.2258, "en")).toBe("3.2");
    expect(formatCount(0.03, "en")).toBe("< 0.1");
  });
```

- [ ] **Step 2 : vérifier l'échec**

Run : `npx vitest run tests/unit/i18n.test.ts tests/unit/format.test.ts`
Expected : FAIL (modules `i18n/*` introuvables, formats anglais faux).

- [ ] **Step 3 : implémenter**

`app/src/i18n/lang.ts` :

```ts
export type Lang = "fr" | "en";
export const LANGS: Lang[] = ["fr", "en"];

export function parseLang(v: string | null | undefined): Lang | null {
  return v === "fr" || v === "en" ? v : null;
}

/** Langue de Windows (« fr-FR », « en-US »…) : français si elle commence par « fr », anglais sinon. */
export function systemLang(tag: string | null | undefined): Lang {
  return (tag ?? "").toLowerCase().startsWith("fr") ? "fr" : "en";
}

/** Réglage enregistré s'il est valide, sinon langue système. */
export function detectLang(stored: string | null, system: string | null | undefined): Lang {
  return parseLang(stored) ?? systemLang(system);
}

/** Nom affiché en titre (langue active, repli sur l'autre) et nom secondaire (vide s'il est identique ou absent). */
export function pickName(lang: Lang, fr: string, en: string): { main: string; other: string } {
  const [a, b] = lang === "en" ? [en, fr] : [fr, en];
  const main = a || b;
  const other = a && b && b !== main ? b : "";
  return { main, other };
}
```

`app/src/i18n/fr.ts` :

```ts
/** Dictionnaire de référence : toute clé ajoutée ici doit l'être aussi dans en.ts (vérifié par TypeScript et par i18n.test.ts). */
export const fr = {
  app: {
    loading: "Chargement…",
    home: "Choisir une catégorie à gauche, ou appuyer sur Ctrl+K pour rechercher.",
    showHidden: "Afficher le contenu masqué",
    alwaysOnTop: "Toujours au premier plan",
    langSaveError: "Impossible d'enregistrer la langue.",
  },
  lang: { label: "Langue", fr: "Français", en: "English" },
  kinds: {
    monster: { full: "Monstres", short: "Mon." },
    quest: { full: "Quêtes", short: "Qu." },
    item: { full: "Objets", short: "Obj." },
    weapon: { full: "Armes", short: "Arme" },
    armor: { full: "Armures", short: "Armu." },
    skill: { full: "Talents", short: "Tal." },
  },
  sidebar: {
    categories: "Catégories",
    comparator: { full: "Comparateur", short: "Comp.", title: "Comparateur de dégâts" },
    collection: { full: "Collection", short: "Coll.", title: "Collection" },
    farm: { full: "Farm", short: "Farm", title: "Farm" },
    progression: { full: "Progression", short: "Prog.", title: "Progression" },
    builds: { full: "Builds", short: "Build", title: "Builds" },
    canteen: { full: "Cantine", short: "Cant.", title: "Cantine" },
    assumptions: { full: "Hypothèses de calcul", short: "Hyp.", title: "Hypothèses de calcul" },
  },
  search: {
    dialog: "Recherche",
    placeholder: "Rechercher un monstre, un objet, une quête…",
    empty: "Aucun résultat",
  },
};

export type Messages = typeof fr;
```

`app/src/i18n/en.ts` :

```ts
import type { Messages } from "./fr";

export const en: Messages = {
  app: {
    loading: "Loading…",
    home: "Pick a category on the left, or press Ctrl+K to search.",
    showHidden: "Show hidden content",
    alwaysOnTop: "Always on top",
    langSaveError: "Could not save the language.",
  },
  lang: { label: "Language", fr: "Français", en: "English" },
  kinds: {
    monster: { full: "Monsters", short: "Mon." },
    quest: { full: "Quests", short: "Qst." },
    item: { full: "Items", short: "Item" },
    weapon: { full: "Weapons", short: "Wpn." },
    armor: { full: "Armor", short: "Arm." },
    skill: { full: "Skills", short: "Skl." },
  },
  sidebar: {
    categories: "Categories",
    comparator: { full: "Comparator", short: "Comp.", title: "Damage comparator" },
    collection: { full: "Collection", short: "Coll.", title: "Collection" },
    farm: { full: "Farm", short: "Farm", title: "Farm" },
    progression: { full: "Progress", short: "Prog.", title: "Progress" },
    builds: { full: "Builds", short: "Build", title: "Builds" },
    canteen: { full: "Canteen", short: "Cant.", title: "Canteen" },
    assumptions: { full: "Calculation assumptions", short: "Asm.", title: "Calculation assumptions" },
  },
  search: {
    dialog: "Search",
    placeholder: "Search for a monster, an item, a quest…",
    empty: "No results",
  },
};
```

`app/src/i18n/index.tsx` :

```tsx
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { en } from "./en";
import { fr, type Messages } from "./fr";
import type { Lang } from "./lang";

export type { Lang } from "./lang";
export type { Messages } from "./fr";

export const MESSAGES: Record<Lang, Messages> = { fr, en };

interface I18n {
  lang: Lang;
  t: Messages;
  setLang: (lang: Lang) => void;
}

const I18nContext = createContext<I18n>({ lang: "fr", t: fr, setLang: () => {} });

export function LangProvider({ lang, setLang, children }: { lang: Lang; setLang: (lang: Lang) => void; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: MESSAGES[lang], setLang }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
```

`app/src/domain/format.ts` (remplacer le contenu par) :

```ts
import type { Lang } from "../i18n/lang";

const LOCALES: Record<Lang, string> = { fr: "fr-FR", en: "en-US" };
const nf = (digits: number, lang: Lang) =>
  new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: digits, minimumFractionDigits: 0 });
/** Signe pour cent : espace avant en français (« 31 % »), collé en anglais (« 31% »). */
const pct = (text: string, lang: Lang) => (lang === "fr" ? `${text} %` : `${text}%`);

/** Chance 0–1 → « 31 % », « 4,2 % », « > 99 % » (anglais : « 4.2% »). */
export function formatChance(chance: number, lang: Lang = "fr"): string {
  if (chance >= 1) return pct("100", lang);
  const p = chance * 100;
  if (p >= 99.5) return pct("> 99", lang);
  if (p > 0 && p < 0.1) return pct(`< ${nf(1, lang).format(0.1)}`, lang);
  return pct(nf(p < 10 ? 1 : 0, lang).format(p), lang);
}

/** Pourcentage 0–100 → « 43 % », « 2,5 % ». */
export function formatPct(value: number, lang: Lang = "fr"): string {
  return pct(nf(1, lang).format(value), lang);
}

export function formatCount(x: number, lang: Lang = "fr"): string {
  if (x > 0 && x < 0.05) return `< ${nf(1, lang).format(0.1)}`;
  return nf(1, lang).format(x);
}
```

Garder dans `format.ts` toute autre fonction qui y existait déjà (lire le fichier entier avant de remplacer ; seules `formatChance`, `formatPct`, `formatCount` et `nf` changent).

- [ ] **Step 4 : vérifier**

Run : `npx vitest run tests/unit/i18n.test.ts tests/unit/format.test.ts && npm run typecheck`
Expected : PASS, typecheck sans erreur (les appels existants sans `lang` restent valides).

- [ ] **Step 5 : commit**

```bash
git add app/src/i18n app/src/domain/format.ts app/tests/unit/i18n.test.ts app/tests/unit/format.test.ts
git commit -m "feat(i18n): langues, dictionnaires et formats de nombres

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : base de jeu dans une langue (`withLang`, `loc`)

**Files :**
- Modify : `app/src/data/gameDb.ts`
- Test : `app/tests/unit/gameDb.test.ts`

**Interfaces :**
- Consumes : `Lang` (Task 1).
- Produces : `GameDb.lang: Lang` (`"fr"` à l'ouverture) ; `withLang(db: GameDb, lang: Lang): GameDb` ; `loc(db: { readonly lang?: Lang }, col: string): string` ; `type QueryDb = Pick<GameDb, "select"> & { readonly lang?: Lang }`.

- [ ] **Step 1 : écrire les tests** (ajouter à `app/tests/unit/gameDb.test.ts`)

```ts
import { DatabaseSync } from "node:sqlite";
import { loc, withLang, type GameDb } from "../../src/data/gameDb";

describe("langue de la base", () => {
  const sample = (expr: string, frValue: string, enValue: string) =>
    (new DatabaseSync(":memory:").prepare(`SELECT ${expr} AS v FROM (SELECT ? AS name_fr, ? AS name_en)`).get(frValue, enValue) as { v: string }).v;

  it("loc lit la colonne de la langue, avec repli si vide", () => {
    expect(sample(loc({ lang: "en" }, "name"), "Grand Jaggi", "Great Jaggi")).toBe("Great Jaggi");
    expect(sample(loc({ lang: "fr" }, "name"), "Grand Jaggi", "Great Jaggi")).toBe("Grand Jaggi");
    expect(sample(loc({}, "name"), "Grand Jaggi", "Great Jaggi")).toBe("Grand Jaggi");
    expect(sample(loc({ lang: "en" }, "name"), "Nom", "")).toBe("Nom");
    expect(loc({ lang: "en" }, "i.name")).toBe("COALESCE(NULLIF(i.name_en, ''), i.name_fr)");
  });

  it("withLang garde la connexion et change d'objet seulement si la langue change", async () => {
    const calls: string[] = [];
    const base: GameDb = { game: "mh4u", lang: "fr", select: async (sql) => { calls.push(sql); return []; }, close: async () => { calls.push("close"); } };
    expect(withLang(base, "fr")).toBe(base);
    const enDb = withLang(base, "en");
    expect(enDb).not.toBe(base);
    expect(enDb.lang).toBe("en");
    expect(enDb.game).toBe("mh4u");
    await enDb.select("SELECT 1");
    await enDb.close();
    expect(calls).toEqual(["SELECT 1", "close"]);
  });
});
```

Ajouter aussi, dans un test existant qui ouvre la base de test avec `openGameDb`, l'assertion `expect(db.lang).toBe("fr");`.

- [ ] **Step 2 : vérifier l'échec**

Run : `npx vitest run tests/unit/gameDb.test.ts`
Expected : FAIL (`loc`, `withLang` non exportés).

- [ ] **Step 3 : implémenter** (dans `app/src/data/gameDb.ts`)

```ts
import type { Lang } from "../i18n/lang";

export interface GameDb {
  readonly game: string;
  /** Langue des textes lus par les requêtes (`loc`). */
  readonly lang: Lang;
  select<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

/** Ce dont une requête a besoin : la lecture, et la langue (français si absente, pour les tests et les bases factices). */
export type QueryDb = Pick<GameDb, "select"> & { readonly lang?: Lang };

/** La même base dans une autre langue : nouvel objet (les écrans qui dépendent de `db` se rechargent), même connexion. */
export function withLang(db: GameDb, lang: Lang): GameDb {
  if (db.lang === lang) return db;
  return { game: db.game, lang, select: (sql, params) => db.select(sql, params), close: () => db.close() };
}

/** Expression SQL du texte `col` (« i.name » → colonnes i.name_fr / i.name_en) dans la langue de `db`, avec repli sur l'autre langue si vide. */
export function loc(db: { readonly lang?: Lang }, col: string): string {
  const [a, b] = db.lang === "en" ? ["en", "fr"] : ["fr", "en"];
  return `COALESCE(NULLIF(${col}_${a}, ''), ${col}_${b})`;
}
```

Dans `openGameDb`, l'objet renvoyé gagne `lang: "fr",`.

Corriger ensuite les objets `GameDb` construits à la main dans les tests (`npm run typecheck` les liste) en leur ajoutant `lang: "fr"`.

- [ ] **Step 4 : vérifier**

Run : `npx vitest run tests/unit/gameDb.test.ts && npm run typecheck`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add app/src/data/gameDb.ts app/tests/unit
git commit -m "feat(i18n): base de jeu dans une langue (withLang, loc)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : requêtes en deux langues

**Files :**
- Modify : `app/src/data/entities.ts`, `app/src/data/queries/armorSets.ts`, `builds.ts`, `canteen.ts`, `damageRules.ts`, `forge.ts`, `gearTables.ts`, `materialSources.ts`, `monster.ts`, `moves.ts`, `progression.ts`, `questDefense.ts`, `weapon.ts`
- Test : `app/tests/unit/localizedQueries.test.ts`, `app/tests/unit/realDb.test.ts`

**Interfaces :**
- Consumes : `loc`, `QueryDb`, `withLang` (Task 2).
- Produces : toutes ces fonctions acceptent une base `QueryDb` (au lieu de `Pick<GameDb, "select">`) et renvoient leurs textes dans la langue de la base, selon la convention de transition (Global Constraints). Signatures inchangées sinon.

**Règle de conversion.** Dans chaque requête de la liste ci-dessous :
1. le type du paramètre base devient `QueryDb` (importé de `../gameDb` ou `./gameDb`) ;
2. une colonne de texte qui a un pendant anglais (`name`, `description`, `part`, `goal`, `area`, `attack`) est remplacée dans le `SELECT` par `${loc(db, "<alias>.<col>")} AS <nom lu par le code>` — le nom lu par le code ne change pas (ex. `i.name_fr AS item_name` → `${loc(db, "i.name")} AS item_name` ; `name_fr` seul → `${loc(db, "name")} AS name_fr`) ;
3. un `ORDER BY x.name_fr` devient `ORDER BY ${loc(db, "x.name")}` ;
4. un tri JavaScript `localeCompare(…, "fr")` devient `localeCompare(…, db.lang ?? "fr")`.

Liste exhaustive (numéros de ligne au 2026-12-03, vérifier avec `grep -n "_fr" <fichier>`) :

| Fichier | À convertir | À laisser tel quel |
|---|---|---|
| `entities.ts` | les `sql` de `SECTIONS` (deviennent des fonctions `(db: QueryDb) => string`, appelées dans `loadEntity`) : `i.name_fr`, `q.name_fr`, `m.name_fr`, `w.name_fr`, `a.name_fr`, `p.name_fr`, `s.name_fr`, `t.name_fr`, `name_fr` (Améliorations), `part_fr`/`part_en` → `loc(db, "part")`, leurs `ORDER BY` ; `listEntities` (SELECT, ORDER BY et `localeCompare`) | `d.condition_fr`, `state_fr` (étape 3) ; `nameFr` / `nameEn` de `loadEntity` (vrais noms) ; titres de sections (étape 2) |
| `queries/armorSets.ts` | l. 9 et 15 | |
| `queries/builds.ts` | l. 31 `a.name_fr`, l. 51, l. 63, l. 72 (`SELECT id, ${loc(db, "name")} AS name_fr, name_en` : `name_en` reste lu pour « Torso Up »), l. 77, l. 88 `i.name_fr AS item_name` | |
| `queries/canteen.ts` | l. 58 `q.name_fr AS quest_name_fr` | noms et descriptions des talents, ingrédients et étiquettes (`nameFr` / `nameEn` vrais noms, affichage à l'étape 2) |
| `queries/damageRules.ts` | l. 37 `attack_fr` → `${loc(db, "attack")} AS attack_fr` | `modifiers.name_fr`, `weapon_options.name_fr` (étape 3) |
| `queries/forge.ts` | l. 12 ; l. 19 `i.name_fr AS item_name` et `ORDER BY … i.name_fr` | |
| `queries/gearTables.ts` | l. 30–31, 48–49, 56–57 (SELECT et ORDER BY) | |
| `queries/materialSources.ts` | l. 55 `COALESCE(description_fr, description_en)` → `${loc(db, "description")}` ; l. 68 `q.name_fr` → `${loc(db, "q.name")} AS name_fr`, `l.name_fr AS location` → `${loc(db, "l.name")} AS location` ; l. 95 et 99 `m.name_fr` ; l. 148 `g.area_fr` → `${loc(db, "g.area")} AS area_fr` | l. 55 `name_fr, name_en` de l'objet (titre et sous-titre) ; `condition_fr`, `kind_fr` (étape 3) |
| `queries/monster.ts` | `part_fr` des zones de dégâts → `${loc(db, "part")} AS part_fr` ; l. 67 `i.name_fr AS item_name` | l. 49 (vrais noms) ; `state_fr`, `status_fr`, `condition_fr` (étape 3) |
| `queries/moves.ts` | l. 26 `attack_fr` | `mode_fr` (étape 3) |
| `queries/progression.ts` | l. 32 `name_fr` | `label_fr` (étape 3) |
| `queries/questDefense.ts` | l. 25 `q.name_fr` | |
| `queries/weapon.ts` | l. 31 et 48 `name_fr` (le libellé l. 54 suit) | |
| `queries/rangedRules.ts` | (rien) | tout (étape 3) |

- [ ] **Step 1 : écrire les tests**

`app/tests/unit/localizedQueries.test.ts` :

```ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listEntities, loadEntity } from "../../src/data/entities";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadWeaponRows } from "../../src/data/queries/gearTables";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes en anglais (base de test)", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("les listes donnent le nom anglais, triées en anglais", async () => {
    const enDb = withLang(db, "en");
    const expected = (await db.select<{ id: string; name_en: string }>("SELECT id, name_en FROM items WHERE type NOT IN ('Weapon', 'Armor', 'Decoration') AND jp_only = 0 ORDER BY name_en"))
      .map((r) => ({ id: r.id, nameFr: r.name_en }))
      .sort((a, b) => a.nameFr.localeCompare(b.nameFr, "en"));
    expect(await listEntities(enDb, "item", false)).toEqual(expected);
  });

  it("les sections d'une fiche donnent les noms anglais, le titre garde les deux noms", async () => {
    const [m] = await db.select<{ id: string }>("SELECT monster_id AS id FROM monster_drops LIMIT 1");
    const enView = (await loadEntity(withLang(db, "en"), m.id))!;
    const frView = (await loadEntity(db, m.id))!;
    expect(enView.nameFr).toBe(frView.nameFr);
    expect(enView.nameEn).toBe(frView.nameEn);
    const enDrops = enView.sections[0].rows.map((r) => r.label);
    const names = await db.select<{ name_en: string }>(
      "SELECT i.name_en FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1", [m.id]);
    expect(new Set(enDrops)).toEqual(new Set(names.map((n) => n.name_en)));
  });

  it("le tableau des armes donne les noms anglais", async () => {
    const rows = await loadWeaponRows(withLang(db, "en"), true);
    const names = new Map((await db.select<{ id: string; name_en: string }>("SELECT id, name_en FROM weapons")).map((r) => [r.id, r.name_en]));
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.nameFr).toBe(names.get(r.id));
  });

  it("en français rien ne change", async () => {
    const rows = await loadWeaponRows(db, true);
    const names = new Map((await db.select<{ id: string; name_fr: string }>("SELECT id, name_fr FROM weapons")).map((r) => [r.id, r.name_fr]));
    for (const r of rows) expect(r.nameFr).toBe(names.get(r.id));
  });
});
```

(Vérifier la signature réelle de `loadWeaponRows` dans `gearTables.ts` avant d'écrire l'appel ; ajuster les arguments si elle diffère.)

Dans `app/tests/unit/realDb.test.ts`, ajouter dans le `describe` sur la vraie base :

```ts
  it("en anglais, Grand Jaggi s'appelle Great Jaggi", async () => {
    const list = await listEntities(withLang(db, "en"), "monster", false);
    expect(list).toContainEqual({ id: "mh4u:monster:31", nameFr: "Great Jaggi" });
  });
```

(importer `listEntities` et `withLang` si absents.)

- [ ] **Step 2 : vérifier l'échec**

Run : `npx vitest run tests/unit/localizedQueries.test.ts`
Expected : FAIL (noms français renvoyés).

- [ ] **Step 3 : convertir les fichiers** selon la règle et le tableau. Exemple complet pour `listEntities` :

```ts
export async function listEntities(db: QueryDb, kind: EntityKind, showHidden: boolean): Promise<{ id: string; nameFr: string }[]> {
  const where: string[] = [];
  if (kind === "item") where.push("type NOT IN ('Weapon', 'Armor', 'Decoration')");
  if (!showHidden) {
    if (kind === "item" || kind === "weapon" || kind === "armor") where.push("jp_only = 0");
    if (kind === "quest") where.push("not_in_fr = 0");
  }
  const clause = where.length ? ` WHERE ${where.join(" AND ")}` : "";
  const name = loc(db, "name");
  const rows = await db.select<{ id: string; name_fr: string }>(
    `SELECT id, ${name} AS name_fr FROM ${ENTITY_TABLES[kind]}${clause} ORDER BY ${name}`,
  );
  const lang = db.lang ?? "fr";
  return rows.map((r) => ({ id: r.id, nameFr: r.name_fr })).sort((a, b) => a.nameFr.localeCompare(b.nameFr, lang));
}
```

Exemple pour une section de `entities.ts` :

```ts
const SECTIONS: Record<EntityKind, { title: string; sql: (db: QueryDb) => string }[]> = {
  monster: [
    { title: "Drops", sql: (db) => `SELECT d.item_id AS id, ${loc(db, "i.name")} AS label,
        d.rank || ' · ' || d.condition_fr || ' · ' || d.percentage || ' % ×' || d.quantity AS detail
        FROM monster_drops d JOIN items i ON i.id = d.item_id WHERE d.monster_id = ?1
        ORDER BY d.rank, d.condition, d.percentage DESC` },
    // … les autres sections sur le même modèle
  ],
  // …
};
```

et dans `loadEntity` : `const found = await db.select<…>(sql(db), [id]);`.

- [ ] **Step 4 : vérifier qu'il ne reste que les exceptions**

Run : `grep -rnE "[a-z]\.name_fr|[^_]name_fr|attack_fr|part_fr|area_fr|description_fr|goal_fr" src/data | grep -v "loc(" `
Expected : seules les lignes de la colonne « À laisser tel quel » (et les `AS name_fr` produits par `loc`, déjà filtrés).

Run : `npx vitest run && npm run typecheck`
Expected : PASS (tous les tests existants restent verts : en français, le texte renvoyé est identique).

- [ ] **Step 5 : commit**

```bash
git add app/src/data app/tests/unit/localizedQueries.test.ts app/tests/unit/realDb.test.ts
git commit -m "feat(i18n): requêtes dans la langue de la base

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : recherche dans les deux langues

**Files :**
- Modify : `app/src/data/search.ts`, `app/src/shell/SearchPalette.tsx`
- Test : `app/tests/unit/search.test.ts`

**Interfaces :**
- Consumes : `Lang`, `pickName` (Task 1), `useI18n` (Task 1).
- Produces : `SearchEntry { id; kind; nameFr; nameEn; hidden; keyFr: string; keyEn: string }` (remplace `key`) ; `search(index, query, options: { showHidden?: boolean; limit?: number; lang?: Lang })` : un nom trouvé dans l'une ou l'autre langue ; score = meilleur des deux ; à score égal, tri par nom affiché (`pickName(lang, …).main`), longueur puis ordre alphabétique de la langue.

- [ ] **Step 1 : adapter et compléter les tests**

Dans `app/tests/unit/search.test.ts`, remplacer chaque entrée construite à la main `key: normalize(x)` par `keyFr: normalize(<nom français>), keyEn: normalize(<nom anglais>)`. Ajouter :

```ts
describe("recherche bilingue", () => {
  const entry = (id: string, nameFr: string, nameEn: string): SearchEntry =>
    ({ id, kind: "monster", nameFr, nameEn, hidden: false, keyFr: normalize(nameFr), keyEn: normalize(nameEn) });
  const index = [entry("a", "Grand Jaggi", "Great Jaggi"), entry("b", "Seltas du désert", "Desert Seltas")];

  it("trouve un nom français ou anglais, quelle que soit la langue", () => {
    expect(search(index, "great jaggi", { lang: "fr" }).map((h) => h.entry.id)).toEqual(["a"]);
    expect(search(index, "grand jaggi", { lang: "en" }).map((h) => h.entry.id)).toEqual(["a"]);
    expect(search(index, "desert", { lang: "fr" }).map((h) => h.entry.id)).toEqual(["b"]);
  });
  it("garde le meilleur score des deux noms", () => {
    expect(search(index, "desert seltas", { lang: "fr" })[0].score).toBe(0);
  });
});
```

Ajouter dans le test qui construit l'index sur la base de test : `expect(index.every((e) => e.keyEn === normalize(e.nameEn))).toBe(true);`.

- [ ] **Step 2 : vérifier l'échec**

Run : `npx vitest run tests/unit/search.test.ts`
Expected : FAIL.

- [ ] **Step 3 : implémenter**

Dans `search.ts` :

```ts
import { pickName, type Lang } from "../i18n/lang";

export interface SearchEntry { id: string; kind: EntityKind; nameFr: string; nameEn: string; hidden: boolean; keyFr: string; keyEn: string }
```

`buildSearchIndex` : `keyFr: normalize(r.name_fr), keyEn: normalize(r.name_en ?? "")` (à la place de `key`).

`search` :

```ts
function scoreOf(key: string, q: string): number | null {
  if (!key) return null;
  if (key === q) return 0;
  if (key.startsWith(q)) return 1;
  if (key.includes(q)) return 2;
  if (q.length >= 5) {
    let best = editDistance(q, key, 2);
    for (const word of key.split(" ")) best = Math.min(best, editDistance(q, word, 2));
    if (best <= 2) return 3;
  }
  return null;
}

export function search(
  index: SearchEntry[],
  query: string,
  options: { showHidden?: boolean; limit?: number; lang?: Lang } = {},
): SearchHit[] {
  const q = normalize(query);
  if (!q) return [];
  const lang = options.lang ?? "fr";
  const hits: SearchHit[] = [];
  for (const entry of index) {
    if (entry.hidden && !options.showHidden) continue;
    const a = scoreOf(entry.keyFr, q);
    const b = scoreOf(entry.keyEn, q);
    const score = a === null ? b : b === null ? a : Math.min(a, b);
    if (score !== null) hits.push({ entry, score });
  }
  const shown = (e: SearchEntry) => pickName(lang, e.nameFr, e.nameEn).main;
  hits.sort((x, y) => x.score - y.score || shown(x.entry).length - shown(y.entry).length || shown(x.entry).localeCompare(shown(y.entry), lang));
  return hits.slice(0, options.limit ?? SEARCH_LIMIT);
}
```

`SearchPalette.tsx` : `const { lang, t } = useI18n();` ; `search(index, query, { showHidden, lang })` (ajouter `lang` aux dépendances du `useMemo`) ; `aria-label={t.search.dialog}`, `placeholder={t.search.placeholder}`, titre de groupe `t.kinds[g.kind].full`, `t.search.empty` ; contenu du bouton :

```tsx
const { main, other } = pickName(lang, entry.nameFr, entry.nameEn);
// …
{main}
{other ? <span className="detail"> {other}</span> : null}
```

- [ ] **Step 4 : vérifier**

Run : `npx vitest run tests/unit/search.test.ts && npm run typecheck`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add app/src/data/search.ts app/src/shell/SearchPalette.tsx app/tests/unit/search.test.ts
git commit -m "feat(i18n): recherche dans les deux langues

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : réglage de langue, sélecteur et branchement de l'appli

**Files :**
- Modify : `app/src-tauri/src/lib.rs`, `app/src/data/fileOps.ts`, `app/src/data/userDb.ts`, `app/src/state/useAppData.ts`, `app/src/App.tsx`, `app/src/shell/Sidebar.tsx`, `app/src/shell/labels.ts`, `app/src/modules/EntityPage.tsx`, `app/src/modules/monster/MonsterPage.tsx`, `app/src/modules/item/ItemPage.tsx`, `app/src/styles.css`
- Create : `app/src/shell/LangSwitch.tsx`

**Interfaces :**
- Consumes : tout ce qui précède.
- Produces : `SETTING_KEYS.language = "app.language"` ; `AppPaths.lang: string | null` (variable d'environnement `MHAPP_LANG`, pour les tests) ; `AppData.lang: Lang`, `AppData.setLang(lang: Lang): Promise<void>` ; test ids `lang-switch`, `lang-fr`, `lang-en` (attribut `aria-pressed`).

- [ ] **Step 1 : Rust — langue système forcée pour les tests**

Dans `app_paths` (`lib.rs`) :

```rust
    let lang = std::env::var("MHAPP_LANG").ok();
    Ok(serde_json::json!({ "dataDir": plain(&data_dir), "userDir": plain(&user), "lang": lang }))
```

Dans `fileOps.ts` : `export interface AppPaths { dataDir: string; userDir: string; /** Langue système imposée (MHAPP_LANG, tests) ; null : langue de la WebView. */ lang: string | null }`.

- [ ] **Step 2 : réglage et état de la langue** (`userDb.ts`, `useAppData.ts`)

`SETTING_KEYS` gagne `language: "app.language",`.

Dans `useAppData.ts` :
- `AppData` gagne `lang: Lang; setLang: (lang: Lang) => Promise<void>;` ;
- état : `const [lang, setLangState] = useState<Lang>(() => systemLang(navigator.language));` et `const systemTag = useRef<string>(navigator.language);` ;
- au démarrage, juste après la lecture de `alwaysOnTop` : `if (paths.lang) systemTag.current = paths.lang;` puis `const storedLang = await opened.db.getSetting(SETTING_KEYS.language);` et, avant `setSettings(...)`, `setLangState(detectLang(storedLang, systemTag.current));` ;
- `setLang` :

```ts
  const langRef = useRef(lang);
  langRef.current = lang;
  const setLang = useCallback(async (next: Lang) => {
    const previous = langRef.current;
    if (next === previous) return;
    setLangState(next);
    const db = userDb.current;
    if (!db) return;
    try {
      await db.setSetting(SETTING_KEYS.language, next);
    } catch (e) {
      setLangState(previous);
      await error(`Langue non enregistrée : ${String(e)}`).catch(() => {});
      notify(MESSAGES[next].app.langSaveError);
    }
  }, [notify]);
```

- ajouter `lang, setLang` à l'objet renvoyé. Imports : `detectLang, systemLang, type Lang` de `../i18n/lang`, `MESSAGES` de `../i18n`.

- [ ] **Step 3 : `LangSwitch` et barre latérale**

`app/src/shell/LangSwitch.tsx` :

```tsx
import { useI18n } from "../i18n";
import { LANGS } from "../i18n/lang";

export function LangSwitch() {
  const { lang, t, setLang } = useI18n();
  return (
    <div className="lang-switch" data-testid="lang-switch" role="group" aria-label={t.lang.label}>
      {LANGS.map((l) => (
        <button key={l} data-testid={`lang-${l}`} aria-pressed={l === lang} className={l === lang ? "active" : ""}
          title={t.lang[l]} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
```

`labels.ts` : supprimer `KIND_LABELS` (garder `KIND_ORDER`) ; remplacer ses usages (`grep -rn KIND_LABELS src`) par `t.kinds[k]` via `useI18n()`.

`Sidebar.tsx` : `const { t } = useI18n();` ; `aria-label={t.sidebar.categories}` ; pour chaque bouton, `title`, texte `full` et `short` depuis `t.kinds[k]` ou `t.sidebar.<entrée>` (ex. comparateur : `title={t.sidebar.comparator.title}`, `{t.sidebar.comparator.full}`, `{t.sidebar.comparator.short}`) ; ajouter `<LangSwitch />` en dernier enfant du `<nav>`.

`styles.css` : ajouter

```css
.lang-switch { display: flex; gap: 4px; margin-top: auto; padding-top: 8px; }
.lang-switch button { flex: 1; padding: 2px 0; }
.lang-switch button.active { font-weight: bold; }
```

(vérifier que `.sidebar` est en `display: flex; flex-direction: column` ; sinon remplacer `margin-top: auto` par `margin-top: 12px`).

- [ ] **Step 4 : `App.tsx`**

- `const db = useMemo(() => (data.gameDb ? withLang(data.gameDb, data.lang) : null), [data.gameDb, data.lang]);`
- remplacer **tous** les `data.gameDb` du fichier par `db` (rendu des écrans, `tryInBuild` et ses dépendances, `dbRef.current = db`) ;
- `useEffect(() => { document.documentElement.lang = data.lang; }, [data.lang]);`
- `const t = MESSAGES[data.lang];` ; textes : `t.app.loading`, `t.app.home`, `t.app.showHidden`, `t.app.alwaysOnTop` ;
- envelopper le `<div className="app">` dans `<LangProvider lang={data.lang} setLang={(l) => void data.setLang(l)}>` (passer une fonction stable : `const setLang = useCallback((l: Lang) => void data.setLang(l), [data.setLang]);`).

- [ ] **Step 5 : titres des fiches**

Dans `EntityPage.tsx`, `MonsterPage.tsx`, `ItemPage.tsx` : `const { lang } = useI18n();` puis

```tsx
const { main, other } = pickName(lang, view.nameFr, view.nameEn); // data.nameFr / item.nameFr selon le fichier
// titre : {main} ; sous-titre : {other ? <p className="subtitle">{other}</p> : null}
```

- [ ] **Step 6 : vérifier**

Run : `npx vitest run && npm run typecheck`
Expected : PASS.

Run : `export PATH="$HOME/.cargo/bin:$PATH" && npm run test:e2e -- tests/e2e/smoke.spec.ts tests/e2e/navigation.spec.ts`
Expected : PASS (Windows en français : l'appli démarre en français). Si la machine n'est pas en français, ces tests passeront après la Task 6 (harness).

- [ ] **Step 7 : commit**

```bash
git add app/src app/src-tauri/src/lib.rs
git commit -m "feat(i18n): réglage de langue, sélecteur FR / EN et noms du jeu dans la langue choisie

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : tests de bout en bout et README

**Files :**
- Modify : `app/tests/e2e/harness.ts`, `README.md`
- Create : `app/tests/e2e/language.spec.ts`

**Interfaces :**
- Consumes : `MHAPP_LANG` (Task 5), test ids `lang-*`, `sidebar-monster`, `search-input`, `search-result`, `entity-name`.
- Produces : `launchApp(opts: { dataDir: string; userDir: string; lang?: string })`, `lang` par défaut `"fr-FR"`.

- [ ] **Step 1 : harness**

Dans `launchApp`, ajouter `lang?: string` aux options et, dans `env`, `MHAPP_LANG: opts.lang ?? "fr-FR",`.

- [ ] **Step 2 : écrire les tests** (`app/tests/e2e/language.spec.ts`)

```ts
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);

const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir: string, lang: string) {
  const app = await launchApp({ dataDir: DATA, userDir, lang });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

test("Windows en anglais : appli en anglais, recherche d'un nom français", async () => {
  const app = await launch(makeTempDir("mhapp-user-"), "en-US");
  const { page } = app;
  try {
    await expect(page.getByTestId("sidebar-monster")).toContainText("Monsters");
    await expect(page.getByTestId("lang-en")).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("grand jaggi");
    await expect(page.getByTestId("search-result").first()).toContainText("Great Jaggi");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Great Jaggi");
  } finally {
    await app.close();
  }
});

test("le choix FR / EN change l'appli tout de suite et est retenu", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir, "en-US");
  try {
    await app.page.getByTestId("lang-fr").click();
    await expect(app.page.getByTestId("sidebar-monster")).toContainText("Monstres");
    await expect(app.page.locator(".home")).toContainText("Choisir une catégorie");
  } finally {
    await app.close();
  }
  app = await launch(userDir, "en-US"); // Windows toujours en anglais : le choix enregistré l'emporte
  try {
    await expect(app.page.getByTestId("sidebar-monster")).toContainText("Monstres");
  } finally {
    await app.close();
  }
});
```

(Vérifier que la fiche monstre affiche son titre avec `data-testid="entity-name"` ; sinon utiliser le test id réel du titre de `MonsterPage.tsx`.)

- [ ] **Step 3 : lancer**

Run : `export PATH="$HOME/.cargo/bin:$PATH" && npm run test:e2e`
Expected : tous les tests PASS (relancer une fois un test qui échoue par dépassement de délai : instabilité connue).

- [ ] **Step 4 : README**

Ajouter après la section « Licence » de `README.md` :

```markdown
## Langue

L'appli s'affiche en français ou en anglais. Au premier lancement, elle prend la langue de Windows (français si Windows est en français, anglais sinon) ; le sélecteur FR / EN en bas de la barre latérale change la langue tout de suite, et le choix est retenu (réglage `app.language` de `user.db`). En anglais, les noms du jeu sont ceux de la version US. La recherche (Ctrl+K) trouve un nom dans les deux langues. Les écrans sont traduits progressivement : à ce stade, la barre latérale, l'en-tête, la recherche et les noms du jeu.

Pour les tests, la variable d'environnement `MHAPP_LANG` (ex. `en-US`) remplace la langue de Windows.
```

- [ ] **Step 5 : vérification finale et commit**

Run : `npm run typecheck && npx vitest run`
Expected : PASS.

```bash
git add app/tests/e2e README.md
git commit -m "test(i18n): langue en bout en bout, README

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
