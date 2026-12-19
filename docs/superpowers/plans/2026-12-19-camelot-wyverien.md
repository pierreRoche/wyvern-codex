# Camelot wyvérien — plan de réalisation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Les matériaux obtenus par échange au Camelot wyvérien sont expliqués sur leur fiche, pris en compte par le plan de farm et par les filtres de fabrication des builds.

**Architecture:** Le pipeline importe la table `wyporium` de GHS dans une table `trades` (schéma 12). L'appli la lit par une seule requête (`loadTrades`). Deux modules purs (`domain/trades.ts`, `domain/tradeNeeds.ts`) décident quel échange sert et reportent le besoin sur le matériau à donner ; `craftability.ts` juge un matériau d'échange. Les écrans ne font qu'afficher.

**Tech Stack:** Python 3 (pytest), SQLite, TypeScript, React 19, Vitest, Playwright, Tauri 2.

**Spec:** `docs/superpowers/specs/2026-12-19-camelot-wyverien-design.md`

## Global Constraints

- Un échange se fait à 1 contre 1 ; aucun coût en zennies n'est affiché.
- Échange débloqué = quête de déblocage cochée « faite ». Une quête seulement disponible ne suffit pas.
- Progression indisponible (`null`) : l'état n'est pas affiché et l'échange compte comme débloqué.
- `SCHEMA_VERSION = 12` ; les schémas 5 à 11 restent lisibles, sans échanges.
- Dans `trades`, `item_id` est le matériau **reçu** (GHS `item_in_id`) et `offer_item_id` le matériau **donné** (GHS `item_out_id`).
- Un seul niveau d'échange : un matériau donné n'est jamais un matériau reçu.
- Tous les textes existent en français et en anglais (`xxxFr` / `xxxEn: typeof xxxFr`) ; « Camelot wyvérien » / « Wyporium ».
- Ne jamais commiter `data/`, `pipeline/sources/`, `.superpowers/`, `export/`. `app/tests/fixtures/test.game.db` est versionnée et doit être commitée quand elle change.
- Messages de commit en français, terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Branche : `feat/camelot-wyverien`.
- Commandes Python depuis la racine avec `.venv/Scripts/python.exe` ; commandes `npx` depuis `app/`.

## Fichiers

| Fichier | Rôle |
|---|---|
| `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py` | table `trades`, version 12 |
| `pipeline/importers/mh4u/ghs.py` | import de `wyporium` |
| `pipeline/validate.py` | refus des échanges en chaîne |
| `pipeline/corrections/mh4u.yaml` | correction de la ligne 17 |
| `app/src/data/queries/trades.ts` (nouveau) | `Trade`, `loadTrades` |
| `app/src/domain/trades.ts` (nouveau) | échange débloqué, choix de l'échange |
| `app/src/domain/tradeNeeds.ts` (nouveau) | report des besoins du farm, échanges à débloquer |
| `app/src/domain/craftability.ts`, `app/src/data/queries/craftability.ts` | état d'un matériau d'échange |
| `app/src/modules/trade/TradeUnlock.tsx` (nouveau) | quête de déblocage, état, chaîne repliée |
| `app/src/modules/item/TradeSection.tsx` (nouveau) | blocs de la fiche objet |
| `app/src/modules/progression/QuestProgression.tsx` | `UnlockChainList` extrait pour être partagé |
| `app/src/modules/farm/*` | besoins, section « À débloquer d'abord » |

---

### Task 1 : Pipeline, table `trades` et schéma 12

**Files:**
- Modify: `pipeline/schema/game_schema.sql`, `pipeline/schema/__init__.py`, `pipeline/importers/mh4u/ghs.py`, `pipeline/validate.py`, `pipeline/corrections/mh4u.yaml`, `pipeline/fixture_db.py`, `pipeline/tests/fixtures/ghs_mini.sql`, `pipeline/schema/LIRE_LES_DONNEES.md`
- Test: `pipeline/tests/test_schema.py`, `test_ghs_loader.py`, `test_validate.py`, `test_fixture_db.py`, `test_real_mh4u.py`

**Interfaces:**
- Produces: table `trades(id, item_id, offer_item_id, unlock_quest_id)`. Base de test : `mh4u:trade:1` (reçoit `mh4u:item:5`, donne `mh4u:item:2`, quête `mh4u:quest:1`) et `mh4u:trade:900` (reçoit `mh4u:item:9300`, sans autre source, donne `mh4u:item:1`, quête `mh4u:quest:2`).

- [ ] **Step 1: Écrire les tests qui échouent**

`pipeline/tests/test_schema.py` : ajouter `"trades"` à l'ensemble des tables attendues et remplacer `test_schema_version_is_11` par :

```python
def test_schema_version_is_12():
    assert SCHEMA_VERSION == 12
```

`pipeline/tests/test_ghs_loader.py`, à la fin :

```python
def test_trades_item_in_is_received(loaded):
    conn, _ = loaded
    assert conn.execute("SELECT id, item_id, offer_item_id, unlock_quest_id FROM trades").fetchall() == [
        ("mh4u:trade:1", "mh4u:item:5", "mh4u:item:2", "mh4u:quest:1")]
```

`pipeline/tests/test_validate.py`, à la fin :

```python
def test_chained_trade_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO trades VALUES ('mh4u:trade:2', 'mh4u:item:2', 'mh4u:item:1', 'mh4u:quest:1')")
    assert any("mh4u:trade:1" in e and "mh4u:item:2" in e for e in run(conn).errors)


def test_self_trade_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO trades VALUES ('mh4u:trade:3', 'mh4u:item:3', 'mh4u:item:3', 'mh4u:quest:1')")
    assert any("mh4u:trade:3" in e for e in run(conn).errors)


def test_trade_with_unknown_item_or_quest_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO trades VALUES ('mh4u:trade:4', 'mh4u:item:3', 'mh4u:item:999', 'mh4u:quest:999')")
    errors = [e for e in run(conn).errors if "orpheline" in e and "mh4u:trade:4" in e]
    assert len(errors) == 2
```

`pipeline/tests/test_fixture_db.py` : remplacer `"11"` par `"12"` et ajouter à la fin de `test_fixture_cas_appli`, avant `conn.close()` :

```python
    assert one("SELECT COUNT(*) FROM trades") == 2
    assert one("SELECT offer_item_id FROM trades WHERE item_id = 'mh4u:item:9300'") == "mh4u:item:1"
```

`pipeline/tests/test_real_mh4u.py` : remplacer `meta["schema_version"] == "11"` par `"12"` et ajouter :

```python
def test_trades(db):
    assert db.execute("SELECT COUNT(*), COUNT(DISTINCT item_id) FROM trades").fetchone() == (128, 128)
    rows = {r[0]: r[1:] for r in db.execute("SELECT item_id, offer_item_id, unlock_quest_id FROM trades")}
    assert rows["mh4u:item:1219"] == ("mh4u:item:1074", "mh4u:quest:442")  # Écaille Dire Miralis ← Rempart Gogmazios
    # Ligne 17 corrigée : Alfange Nargacuga contre Griffe Zinogre ; Rasoir Nargacuga + garde son échange de rang G.
    assert rows["mh4u:item:1110"] == ("mh4u:item:744", "mh4u:quest:71")
    assert rows["mh4u:item:1184"] == ("mh4u:item:746", "mh4u:quest:411")
```

- [ ] **Step 2: Vérifier qu'ils échouent**

Run: `.venv/Scripts/python.exe -m pytest -q pipeline`
Expected: FAIL (version 11, `no such table: trades`).

- [ ] **Step 3: Implémenter**

`pipeline/schema/__init__.py` : `SCHEMA_VERSION = 12`.

`pipeline/schema/game_schema.sql` : première ligne « version 12 » ; après la table `recipes` :

```sql
-- Échanges du Camelot wyvérien (Wyporium), à 1 contre 1 : on donne offer_item_id, on reçoit item_id,
-- une fois la quête unlock_quest_id terminée.
CREATE TABLE trades (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  offer_item_id TEXT NOT NULL REFERENCES items(id),
  unlock_quest_id TEXT NOT NULL REFERENCES quests(id),
  UNIQUE (item_id, offer_item_id)
);
```

et, avec les autres index :

```sql
CREATE INDEX idx_trades_offer ON trades(offer_item_id);
```

`pipeline/importers/mh4u/ghs.py`, après `quest_links` :

```python
    def trades(self) -> None:
        """Camelot wyvérien : dans GHS, item_in est le matériau reçu et item_out celui que l'on donne."""
        for _id, received, offered, quest_id in self.ghs.execute(
                "SELECT _id, item_in_id, item_out_id, unlock_quest_id FROM wyporium ORDER BY _id"):
            self.insert("trades", {"id": sid("trade", _id), "item_id": sid("item", received),
                                   "offer_item_id": sid("item", offered), "unlock_quest_id": sid("quest", quest_id)})
```

et dans `run()`, la ligne `self.trades()` juste après `self.quest_links()`.

`pipeline/validate.py`, avant `_untranslated` :

```python
def _trades(conn: sqlite3.Connection, report: Report) -> None:
    """L'appli ne suit qu'un niveau d'échange : un matériau donné ne doit pas être lui-même un matériau reçu."""
    for trade_id, offer in conn.execute(
            "SELECT id, offer_item_id FROM trades WHERE offer_item_id IN (SELECT item_id FROM trades) ORDER BY id"):
        report.error(f"Échange en chaîne : {trade_id} demande {offer}, lui-même reçu par échange")
```

et `_trades(conn, report)` dans `validate()`, après `_weapon_tree(conn, report)`.

`pipeline/corrections/mh4u.yaml`, à la fin de la liste `fixes` (avant la section suivante du fichier) :

```yaml
  # Camelot wyvérien, ligne GHS 17 : « Rasoir Nargacuga + » (rareté 8) contre « Griffe Zinogre » (rareté 4).
  # L'objet 1110 suit 1109 dans la série des reçus, sert dans 10 recettes et n'a aucune autre source ;
  # 1184 a déjà son échange de rang G (ligne 99).
  - {table: trades, id: "mh4u:trade:17", field: item_id, value: "mh4u:item:1110",
     comment: "Alfange Nargacuga et non Rasoir Nargacuga + : déduit de la série GHS, à confirmer en jeu"}
```

`pipeline/tests/fixtures/ghs_mini.sql`, à la fin :

```sql

CREATE TABLE wyporium (_id INTEGER PRIMARY KEY, item_in_id INTEGER, item_out_id INTEGER, unlock_quest_id INTEGER);
INSERT INTO wyporium VALUES (1, 5, 2, 1);
```

`pipeline/fixture_db.py`, après le `APP_STATEMENTS.append` du joyau 9200 :

```python
# Camelot wyvérien : matériau qui ne s'obtient que par échange (mh4u:trade:1, lui, reçoit un objet aussi récolté).
APP_STATEMENTS.append(
    "INSERT INTO items (id, name_fr, name_en, type, rarity) VALUES "
    "('mh4u:item:9300', 'Carapace test échange', 'Test trade shell', 'Flesh', 5)")
APP_STATEMENTS.append("INSERT INTO trades VALUES ('mh4u:trade:900', 'mh4u:item:9300', 'mh4u:item:1', 'mh4u:quest:2')")
```

`pipeline/schema/LIRE_LES_DONNEES.md` : « version 9 » → « version 12 » en tête, et à la fin :

```markdown

## 13. Camelot wyvérien (échanges)

- `trades(id, item_id, offer_item_id, unlock_quest_id)` : on **donne** `offer_item_id` et on **reçoit** `item_id`, à 1 contre 1, une fois la quête `unlock_quest_id` terminée. Source : table `wyporium` de GHS (`item_in_id` = reçu, `item_out_id` = donné).
- Le taux de 1 contre 1 vient du joueur (2026-12-19) ; GHS ne donne aucune quantité.
- Un matériau donné n'est jamais lui-même un matériau reçu : le build échoue sinon.
- `mh4u:trade:17` est corrigé dans `pipeline/corrections/mh4u.yaml` (Alfange Nargacuga, à confirmer en jeu).
- Une base de schéma 11 ou plus ancienne (sans cette table) reste lisible : les échanges n'apparaissent pas.
```

- [ ] **Step 4: Reconstruire les deux bases, puis tout vérifier**

Run:
```bash
.venv/Scripts/python.exe -m pipeline build mh4u --offline
.venv/Scripts/python.exe -m pipeline build-fixture app/tests/fixtures/test.game.db
.venv/Scripts/python.exe -m pytest -q pipeline
```
Expected: « 0 erreur(s) », puis tous les tests passent.

- [ ] **Step 5: Commit**

```bash
git add pipeline app/tests/fixtures/test.game.db
git commit -m "feat(pipeline): échanges du Camelot wyvérien, schéma 12"
```

Les tests de l'appli échouent entre cette tâche et la suivante (schéma 12 refusé) : c'est attendu.

---

### Task 2 : Appli, lecture du schéma 12 et règles d'échange

**Files:**
- Create: `app/src/data/queries/trades.ts`, `app/src/domain/trades.ts`, `app/tests/unit/trades.test.ts`
- Modify: `app/src/data/gameDb.ts:6-13`, `app/scripts/prepare-game-db.mjs:7`

**Interfaces:**
- Consumes: table `trades` et base de test (Task 1).
- Produces:
  - `interface Trade { itemId: string; itemName: string; offerId: string; offerName: string; questId: string; questName: string }`
  - `loadTrades(db: QueryDb): Promise<Trade[]>` (vide si schéma < 12 ; triés par numéro d'objet donné)
  - `isTradeOpen(p: Progression | null, questId: string): boolean`
  - `chooseTrade(trades: readonly Trade[], itemId: string, p: Progression | null): Trade | null`

- [ ] **Step 1: Écrire les tests qui échouent**

`app/tests/unit/trades.test.ts` :

```ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadTrades, type Trade } from "../../src/data/queries/trades";
import type { Progression } from "../../src/domain/progression";
import { chooseTrade, isTradeOpen } from "../../src/domain/trades";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");
const trade = (itemId: string, offerId: string, questId: string): Trade =>
  ({ itemId, itemName: itemId, offerId, offerName: offerId, questId, questName: questId });
const prog = (done: string[], known = ["q1", "q2"]) =>
  ({ quests: new Map(known.map((q) => [q, {}])), done: new Set(done) }) as unknown as Progression;

describe("loadTrades", () => {
  let db: GameDb;
  beforeAll(async () => { db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true })); });
  afterAll(() => db.close());
  it("lit les échanges, triés par objet donné", async () => {
    const trades = await loadTrades(db);
    expect(trades.map((t) => [t.itemId, t.offerId, t.questId])).toEqual([
      ["mh4u:item:9300", "mh4u:item:1", "mh4u:quest:2"],
      ["mh4u:item:5", "mh4u:item:2", "mh4u:quest:1"],
    ]);
    expect(trades[0]).toMatchObject({ itemName: "Carapace test échange", offerName: "Éclat Rathalos" });
  });
  it("noms dans la langue de la base", async () => {
    expect((await loadTrades(withLang(db, "en")))[0]).toMatchObject({ itemName: "Test trade shell", offerName: "Rathalos Shard" });
  });
  it("base de schéma 11 : aucun échange, aucune requête", async () => {
    const old = { schemaVersion: 11, select: async () => { throw new Error("no such table: trades"); } };
    expect(await loadTrades(old as never)).toEqual([]);
  });
});

describe("règles d'échange", () => {
  it("débloqué seulement si la quête est faite ; sans Progression ou quête inconnue : débloqué", () => {
    expect(isTradeOpen(prog(["q1"]), "q1")).toBe(true);
    expect(isTradeOpen(prog([]), "q1")).toBe(false);
    expect(isTradeOpen(null, "q1")).toBe(true);
    expect(isTradeOpen(prog([]), "inconnue")).toBe(true);
  });
  it("choisit un échange débloqué d'abord, sinon le premier", () => {
    const trades = [trade("a", "x", "q1"), trade("a", "y", "q2"), trade("b", "z", "q1")];
    expect(chooseTrade(trades, "a", prog(["q2"]))?.offerId).toBe("y");
    expect(chooseTrade(trades, "a", prog([]))?.offerId).toBe("x");
    expect(chooseTrade(trades, "c", prog([]))).toBeNull();
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npx vitest run tests/unit/trades.test.ts`
Expected: FAIL (modules absents).

- [ ] **Step 3: Implémenter**

`app/src/data/gameDb.ts` : ajouter `"12"` à `SUPPORTED_SCHEMA_VERSIONS`, mettre `SUPPORTED_SCHEMA_VERSION = "12"`, et terminer le commentaire par « la 11 pas les échanges du Camelot wyvérien (`trades`), la 12 est la version courante. » `app/scripts/prepare-game-db.mjs` : `const SUPPORTED = "12";`.

`app/src/data/queries/trades.ts` :

```ts
import { loc, type QueryDb } from "../gameDb";

/** Échange du Camelot wyvérien, à 1 contre 1 : `offerId` donné, `itemId` reçu, une fois `questId` terminée. */
export interface Trade { itemId: string; itemName: string; offerId: string; offerName: string; questId: string; questName: string }

type Raw = Record<string, unknown>;
const idNumber = (id: string): number => Number(id.slice(id.lastIndexOf(":") + 1));

/** Tous les échanges, par numéro d'objet donné ; aucun avant le schéma 12 (table absente). */
export async function loadTrades(db: QueryDb): Promise<Trade[]> {
  if ((db.schemaVersion ?? 0) < 12) return [];
  const rows = await db.select<Raw>(
    `SELECT t.item_id, ${loc(db, "i.name")} AS item_name, t.offer_item_id, ${loc(db, "o.name")} AS offer_name,
       t.unlock_quest_id, ${loc(db, "q.name")} AS quest_name
     FROM trades t JOIN items i ON i.id = t.item_id JOIN items o ON o.id = t.offer_item_id JOIN quests q ON q.id = t.unlock_quest_id`);
  return rows
    .map((r) => ({
      itemId: String(r.item_id), itemName: String(r.item_name), offerId: String(r.offer_item_id),
      offerName: String(r.offer_name), questId: String(r.unlock_quest_id), questName: String(r.quest_name),
    }))
    .sort((a, b) => idNumber(a.offerId) - idNumber(b.offerId) || idNumber(a.itemId) - idNumber(b.itemId));
}
```

`app/src/domain/trades.ts` :

```ts
import type { Trade } from "../data/queries/trades";
import type { Progression } from "./progression";

/** Échange débloqué : sa quête est faite. Sans Progression, ou quête inconnue d'elle : compté comme débloqué. */
export function isTradeOpen(p: Progression | null, questId: string): boolean {
  return p === null || !p.quests.has(questId) || p.done.has(questId);
}

/** Échange retenu pour obtenir un matériau : un échange débloqué d'abord, sinon le premier de la liste. */
export function chooseTrade(trades: readonly Trade[], itemId: string, p: Progression | null): Trade | null {
  const own = trades.filter((t) => t.itemId === itemId);
  return own.find((t) => isTradeOpen(p, t.questId)) ?? own[0] ?? null;
}
```

- [ ] **Step 4: Toute la suite**

Run: `npx tsc --noEmit -p tsconfig.test.json` et `npx vitest run`
Expected: PASS. Si un test existant compte les objets de la base de test, l'objet 9300 en ajoute un : corriger le nombre attendu, rien d'autre.

- [ ] **Step 5: Commit**

```bash
git add app/src app/scripts app/tests
git commit -m "feat(appli): lecture des échanges du Camelot wyvérien"
```

---

### Task 3 : Fabrication, état d'un matériau d'échange

**Files:**
- Modify: `app/src/domain/craftability.ts`, `app/src/data/queries/craftability.ts`, `app/src/modules/builds/useCraftStates.ts`
- Test: `app/tests/unit/craftability.test.ts`, `app/tests/unit/craftabilityQuery.test.ts`

**Interfaces:**
- Consumes: `loadTrades`, `isTradeOpen` (Task 2).
- Produces: `CraftData.trades: Map<string, { offerId: string; questId: string }[]>` ; `craftStates(data, available, forged?, tradeOpen?)`, `tradeOpen: (questId: string) => boolean`, vrai par défaut.

- [ ] **Step 1: Écrire les tests qui échouent**

Dans `craftability.test.ts`, ajouter `trades: new Map(),` au résultat de `data()` (après `eventDrops`), puis :

```ts
describe("matériaux d'échange (Camelot wyvérien)", () => {
  const tradeData = (over: Partial<CraftData> = {}) => data({
    recipes: new Map([["a:trade", [["m:traded"]]]]),
    trades: new Map([["m:traded", [{ offerId: "m:open", questId: "q:unlock" }]]]),
    ...over,
  });
  const state = (d: CraftData, open: boolean) => craftStates(d, available, undefined, () => open).get("a:trade");
  const offering = (offerId: string) => tradeData({ trades: new Map([["m:traded", [{ offerId, questId: "q:unlock" }]]]) });

  it("fabricable si l'échange est débloqué et le matériau à donner obtenable", () => {
    expect(state(tradeData(), true)).toBe("ok");
    expect(state(tradeData(), false)).toBe("locked");
  });
  it("suit le matériau à donner : pas encore accessible, événement", () => {
    expect(state(offering("m:locked"), true)).toBe("locked");
    expect(state(offering("m:event"), true)).toBe("event");
    expect(state(offering("m:event"), false)).toBe("event");
  });
  it("la meilleure voie compte : source directe ou échange", () => {
    const direct = (quest: string) => tradeData({ sources: new Map([["m:traded", [quest]], ["m:open", ["q:open"]]]) });
    expect(state(direct("q:open"), false)).toBe("ok");
    expect(state(direct("q:locked"), true)).toBe("ok");
    expect(state(direct("q:locked"), false)).toBe("locked");
  });
  it("deux échanges : le meilleur compte", () => {
    const d = tradeData({ trades: new Map([["m:traded", [{ offerId: "m:locked", questId: "q:a" }, { offerId: "m:open", questId: "q:b" }]]]) });
    expect(craftStates(d, available, undefined, (q) => q === "q:b").get("a:trade")).toBe("ok");
  });
});
```

Dans `craftabilityQuery.test.ts`, dans `describe("loadCraftData")` :

```ts
  it("charge les échanges de la base de test", async () => {
    expect((await loadCraftData(db)).trades.get("mh4u:item:9300")).toEqual([{ offerId: "mh4u:item:1", questId: "mh4u:quest:2" }]);
  });
```

et dans `describe("loadCraftData sur la vraie base")` :

```ts
  it.skipIf(!existsSync(REAL))("une pièce Miralis suit l'échange et ses matériaux", async () => {
    const real = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
    try {
      const d = await loadCraftData(real);
      const miralis = "mh4u:armor:4833"; // Diadème Miralis
      expect(d.trades.get("mh4u:item:1219")).toEqual([{ offerId: "mh4u:item:1074", questId: "mh4u:quest:442" }]);
      expect(d.sources.get("mh4u:item:1074")?.length).toBeGreaterThan(0);
      expect(craftStates(d, () => true, undefined, () => false).get(miralis)).toBe("locked");
      expect(craftStates(d, () => true, undefined, () => true).get(miralis)).toBe("ok");
      expect(craftStates(d, () => false, undefined, () => true).get(miralis)).toBe("locked");
    } finally {
      await real.close();
    }
  });
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npx vitest run tests/unit/craftab`
Expected: FAIL (« a:trade » vaut « ok » quand l'échange est fermé ; `trades` absent).

- [ ] **Step 3: Implémenter**

`app/src/domain/craftability.ts` : dans `CraftData`, après `eventDrops` :

```ts
  /** Matériau reçu au Camelot wyvérien → échanges possibles (matériau à donner, quête qui débloque). */
  trades: Map<string, { offerId: string; questId: string }[]>;
```

Remplacer `materialState` par :

```ts
/** Sources directes, dans l'ordre : quête normale, drop de monstre (rang), combinaison, événement seul ; null sans source. */
function directState(data: CraftData, itemId: string, available: (questId: string) => boolean): CraftState | null {
  const quests = data.sources.get(itemId) ?? [];
  const normal = quests.filter((q) => !data.eventQuests.has(q));
  if (normal.length > 0) return normal.some(available) ? "ok" : "locked";
  const ranks = data.dropRanks.get(itemId) ?? [];
  if (ranks.length > 0) return ranks.some((r) => (data.rankQuests.get(r) ?? []).some(available)) ? "ok" : "locked";
  if (data.combinable.has(itemId)) return "ok";
  return quests.length > 0 || data.eventDrops.has(itemId) ? "event" : null;
}

/** Meilleure voie entre les sources directes et les échanges ; sans source ni échange (objet acheté…) : obtenable. */
function materialState(
  data: CraftData, itemId: string, available: (questId: string) => boolean, tradeOpen: (questId: string) => boolean,
): CraftState {
  let best = directState(data, itemId, available);
  for (const trade of data.trades.get(itemId) ?? []) {
    const offer = directState(data, trade.offerId, available) ?? "ok";
    const state = offer === "ok" && !tradeOpen(trade.questId) ? "locked" : offer;
    if (best === null || RANK[state] < RANK[best]) best = state;
  }
  return best ?? "ok";
}
```

Signature de `craftStates` (le commentaire existant reste) :

```ts
export function craftStates(
  data: CraftData, available: (questId: string) => boolean, forged?: (id: string) => boolean,
  tradeOpen: (questId: string) => boolean = () => true,
): Map<string, CraftState> {
```

et, dans sa fonction `material`, `materialState(data, id, available, tradeOpen)`.

`app/src/data/queries/craftability.ts` : importer `loadTrades` depuis `./trades` et remplacer la constante `MATERIALS` par :

```ts
/** Matériaux des recettes, et matériaux à donner pour ceux qui s'échangent (schéma 12). */
const materials = (withTrades: boolean) => {
  const own = `SELECT DISTINCT item_id FROM recipes
  WHERE kind = 'create' AND (entity_id LIKE '%:armor:%' OR entity_id LIKE '%:decoration:%')`;
  return withTrades ? `${own} UNION SELECT offer_item_id FROM trades` : own;
};
```

Dans `loadCraftData`, première ligne : `const MATERIALS = materials((db.schemaVersion ?? 0) >= 12);`. Avant le `return` :

```ts
  const trades: CraftData["trades"] = new Map();
  for (const t of await loadTrades(db)) {
    const entry = { offerId: t.offerId, questId: t.questId };
    const list = trades.get(t.itemId);
    if (list) list.push(entry);
    else trades.set(t.itemId, [entry]);
  }
```

et ajouter `trades` à l'objet rendu.

`app/src/modules/builds/useCraftStates.ts` : `trades: new Map(),` dans `NO_DATA` ; importer `isTradeOpen` ; appeler :

```ts
    const states = craftStates(data, (q) => isQuestAvailable(progression, q, t), (id) => progress.get(id) === "forged",
      (q) => isTradeOpen(progression, q));
```

- [ ] **Step 4: Vérifier**

Run: `npx tsc --noEmit -p tsconfig.test.json` et `npx vitest run`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src app/tests
git commit -m "feat(builds): un matériau d'échange suit sa quête de déblocage et le matériau à donner"
```

---

### Task 4 : Farm, report des besoins

**Files:**
- Create: `app/src/domain/tradeNeeds.ts`, `app/tests/unit/tradeNeeds.test.ts`

**Interfaces:**
- Consumes: `Trade`, `chooseTrade`, `isTradeOpen` (Task 2) ; `ShoppingLine` ; `Inventory`.
- Produces:
  - `interface TradeUse { trade: Trade; quantity: number }`
  - `expandTrades(items: ShoppingLine[], inventory: Inventory, trades: readonly Trade[], hasQuest: (itemId: string) => boolean, p: Progression | null): { items: ShoppingLine[]; uses: TradeUse[] }`
  - `interface TradeUnlockNeed { questId: string; questName: string; uses: TradeUse[] }`
  - `tradesToUnlock(uses: TradeUse[], p: Progression | null): TradeUnlockNeed[]`

- [ ] **Step 1: Écrire les tests qui échouent**

`app/tests/unit/tradeNeeds.test.ts` :

```ts
import { describe, expect, it } from "vitest";
import type { Trade } from "../../src/data/queries/trades";
import { farmTargets, needLines } from "../../src/domain/inventory";
import type { Progression } from "../../src/domain/progression";
import { expandTrades, tradesToUnlock } from "../../src/domain/tradeNeeds";

const trade = (itemId: string, offerId: string, questId: string): Trade =>
  ({ itemId, itemName: itemId, offerId, offerName: offerId, questId, questName: `Quête ${questId}` });
const line = (itemId: string, quantity: number) => ({ itemId, itemName: itemId, quantity });
const prog = (done: string[]) => ({ quests: new Map([["q1", {}], ["q2", {}]]), done: new Set(done) }) as unknown as Progression;
const TRADES = [trade("miralis", "gog", "q1"), trade("smelter", "gog", "q1"), trade("arzuros", "jaggi", "q2")];
const never = () => false;

describe("report des besoins sur le matériau à donner", () => {
  it("besoin direct + manque du matériau reçu, stock déduit, marge appliquée une fois", () => {
    const inv = { miralis: 1, gog: 3 };
    const r = expandTrades([line("miralis", 6), line("gog", 2)], inv, TRADES, never, null);
    expect(r.items).toEqual([line("miralis", 6), line("gog", 7)]); // 6 − 1 à échanger, + 2
    expect(r.uses.map((u) => [u.trade.itemId, u.quantity])).toEqual([["miralis", 5]]);
    const lines = needLines(r.items, inv, "fr").filter((l) => l.itemId === "gog");
    expect(lines[0]).toMatchObject({ need: 7, owned: 3, missing: 4 });
    expect(farmTargets(lines, 1.5)[0].target).toBe(6);
  });
  it("ajoute la ligne du matériau à donner ; deux matériaux reçus contre le même s'additionnent", () => {
    const r = expandTrades([line("miralis", 4), line("smelter", 2)], {}, TRADES, never, null);
    expect(r.items).toEqual([line("miralis", 4), line("smelter", 2), line("gog", 6)]);
  });
  it("une quête qui le donne avec les filtres passe avant l'échange", () => {
    expect(expandTrades([line("miralis", 4)], {}, TRADES, (id) => id === "miralis", null)).toEqual({ items: [line("miralis", 4)], uses: [] });
  });
  it("rien à échanger si le matériau reçu est complet ou sans échange ; la liste reçue n'est pas modifiée", () => {
    const items = [line("miralis", 4), line("fer", 1)];
    expect(expandTrades(items, { miralis: 9 }, TRADES, never, null)).toEqual({ items, uses: [] });
    const gog = line("gog", 2);
    expandTrades([line("miralis", 1), gog], {}, TRADES, never, null);
    expect(gog.quantity).toBe(2);
  });
});

describe("échanges à débloquer", () => {
  const { uses } = expandTrades([line("miralis", 4), line("smelter", 2), line("arzuros", 1)], {}, TRADES, never, prog([]));
  it("une entrée par quête, sans doublon", () => {
    expect(tradesToUnlock(uses, prog([])).map((n) => [n.questId, n.questName, n.uses.length])).toEqual([["q1", "Quête q1", 2], ["q2", "Quête q2", 1]]);
  });
  it("quête faite ou Progression inconnue : rien à débloquer", () => {
    expect(tradesToUnlock(uses, prog(["q1"])).map((n) => n.questId)).toEqual(["q2"]);
    expect(tradesToUnlock(uses, null)).toEqual([]);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npx vitest run tests/unit/tradeNeeds.test.ts`
Expected: FAIL (module absent).

- [ ] **Step 3: Implémenter**

`app/src/domain/tradeNeeds.ts` :

```ts
import type { Trade } from "../data/queries/trades";
import type { Inventory } from "./inventory";
import type { Progression } from "./progression";
import type { ShoppingLine } from "./shoppingList";
import { chooseTrade, isTradeOpen } from "./trades";

/** Échange utilisé par le farm : `quantity` exemplaires à échanger, à 1 contre 1. */
export interface TradeUse { trade: Trade; quantity: number }
export interface TradeUnlockNeed { questId: string; questName: string; uses: TradeUse[] }

/**
 * Reporte le manque des matériaux d'échange sur le matériau à donner, qui s'ajoute à la liste ou à son besoin direct.
 * L'échange ne sert que si aucune quête ne donne le matériau avec les filtres choisis (`hasQuest`).
 */
export function expandTrades(
  items: ShoppingLine[], inventory: Inventory, trades: readonly Trade[], hasQuest: (itemId: string) => boolean, p: Progression | null,
): { items: ShoppingLine[]; uses: TradeUse[] } {
  const uses: TradeUse[] = [];
  const out = new Map(items.map((i) => [i.itemId, { ...i }]));
  for (const item of items) {
    const missing = item.quantity - (inventory[item.itemId] ?? 0);
    if (missing <= 0 || hasQuest(item.itemId)) continue;
    const trade = chooseTrade(trades, item.itemId, p);
    if (!trade) continue;
    uses.push({ trade, quantity: missing });
    const offer = out.get(trade.offerId);
    if (offer) offer.quantity += missing;
    else out.set(trade.offerId, { itemId: trade.offerId, itemName: trade.offerName, quantity: missing });
  }
  return { items: [...out.values()], uses };
}

/** Quêtes à faire pour ouvrir les échanges utilisés, une entrée par quête. */
export function tradesToUnlock(uses: TradeUse[], p: Progression | null): TradeUnlockNeed[] {
  const byQuest = new Map<string, TradeUnlockNeed>();
  for (const use of uses) {
    const { questId, questName } = use.trade;
    if (isTradeOpen(p, questId)) continue;
    const need = byQuest.get(questId);
    if (need) need.uses.push(use);
    else byQuest.set(questId, { questId, questName, uses: [use] });
  }
  return [...byQuest.values()];
}
```

- [ ] **Step 4: Vérifier**

Run: `npx vitest run tests/unit/tradeNeeds.test.ts` et `npx tsc --noEmit -p tsconfig.test.json`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src/domain/tradeNeeds.ts app/tests/unit/tradeNeeds.test.ts
git commit -m "feat(farm): report des besoins sur les matériaux à échanger"
```

---

### Task 5 : Fiche d'un matériau

**Files:**
- Create: `app/src/modules/trade/TradeUnlock.tsx`, `app/src/modules/item/TradeSection.tsx`
- Modify: `app/src/modules/progression/QuestProgression.tsx`, `app/src/modules/item/ItemPage.tsx`, `app/src/i18n/areas/encyclopedia.ts`, `app/src/styles.css`
- Test: `app/tests/e2e/encyclopedia.spec.ts`

**Interfaces:**
- Consumes: `loadTrades`, `Trade`, `isTradeOpen` (Task 2) ; `rankQuests`, `loadFarmSources`, `QuestAccess` (existants).
- Produces:
  - `UnlockChainList({ progression: Progression; id: string; onOpen: (id: string) => void })`, exporté par `QuestProgression.tsx` ; rend `null` si la chaîne est vide.
  - `TradeUnlock({ questId: string; questName: string; progression: Progression | null; onOpen })` : lien, état, chaîne repliée.
  - `t.encyclopedia.trade` (textes du Step 4).

- [ ] **Step 1: Écrire le test de bout en bout**

Ajouter à `app/tests/e2e/encyclopedia.spec.ts` (`launch` et `open` existent en tête du fichier et utilisent la vraie base) :

```ts
test("Camelot wyvérien : matériau reçu, déblocage, meilleures quêtes ; matériau donné", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await open(page, "Écaille Dire Miralis", "Écaille Dire Miralis");
    const trade = page.getByTestId("trade-received");
    await expect(trade).toContainText("Rempart Gogmazios");
    await expect(page.getByTestId("no-source")).toHaveCount(0);
    await expect(trade.getByTestId("trade-unlock")).toHaveAttribute("data-open", "false");
    await expect(trade.getByTestId("trade-unlock")).toContainText("Avancé : Dieu destructeur");
    await expect(trade.getByTestId("quest-card").first()).toBeVisible();
    expect(await trade.getByTestId("quest-card").count()).toBeLessThanOrEqual(3);
    // Chaîne de quêtes repliée, puis dépliée.
    await expect(trade.getByTestId("quest-unlock-chain")).toBeHidden();
    await trade.getByTestId("trade-chain").locator("summary").click();
    await expect(trade.getByTestId("quest-unlock-chain")).toBeVisible();
    // Quête cochée « faite » : l'échange est débloqué.
    await trade.getByTestId("trade-quest").click();
    await page.getByTestId("quest-done").check();
    await expect(page.getByTestId("quest-done")).toBeChecked();
    await page.keyboard.press("Alt+ArrowLeft");
    await expect(page.getByTestId("trade-unlock")).toHaveAttribute("data-open", "true");
    // Dans l'autre sens.
    await page.getByTestId("trade-offer").click();
    await expect(page.getByTestId("entity-name")).toHaveText("Rempart Gogmazios");
    await expect(page.getByTestId("trade-given")).toContainText("Écaille Dire Miralis");
  } finally {
    await app.close();
  }
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npx playwright test encyclopedia -g "Camelot"`
Expected: FAIL (`trade-received` introuvable).

- [ ] **Step 3: Extraire la chaîne de déblocage**

Dans `QuestProgression.tsx`, ajouter (le `<ol>` est celui de `QuestUnlockSections`, déplacé sans changement) :

```tsx
/** Ce qu'il reste à faire avant une quête, dans l'ordre ; rien si elle n'attend rien. */
export function UnlockChainList({ progression: p, id, onOpen }: { progression: Progression; id: string; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const chain = unlockChain(p, id, t);
  if (chain.length === 0) return null;
  return (
    <ol data-testid="quest-unlock-chain">
      {chain.map((s) =>
        s.type === "quest" ? (
          <li key={s.quest.id} data-testid="quest-chain-quest" data-id={s.quest.id}>
            <button className="link" onClick={() => onOpen(s.quest.id)}>{s.quest.nameFr}</button>
            <span className="detail"> — {levelText(p, s.quest, t)} · {t.progression.categories[s.quest.category]} · {t.progression.statuses[s.status]}</span>
          </li>
        ) : (
          <li key={`${s.condition.questId}|${s.condition.kind}|${s.condition.value}|${s.condition.labelFr}`} data-testid="quest-chain-condition">
            {s.condition.labelFr}
            {s.condition.questId !== id ? t.progression.questPage.forQuest(p.quests.get(s.condition.questId)?.nameFr ?? s.condition.questId) : ""}
            <span className="detail">
              {" "}— {conditionText(s.state, t)}{s.condition.verified ? "" : t.progression.questPage.unverified}{t.progression.questPage.source(s.condition.source)}
            </span>
          </li>
        ),
      )}
    </ol>
  );
}
```

Dans `QuestUnlockSections`, `chain` reste calculé pour le message « rien avant », et le `<ol>` devient `<UnlockChainList progression={p} id={id} onOpen={onOpen} />`.

- [ ] **Step 4: Textes**

`encyclopedia.ts`, version française, au même niveau que `item` :

```ts
  trade: {
    title: "Camelot wyvérien",
    rate: "1 contre 1",
    unlocked: "échange débloqué",
    toUnlock: "à débloquer :",
    chain: "Ce qu'il reste à faire avant cette quête",
    bestQuests: (name: string) => `Meilleures quêtes pour ${name}`,
    noQuest: (name: string) => `Aucune quête ne donne ${name} avec ces filtres.`,
    allQuests: "Voir toutes les quêtes",
    givenTitle: "S'échange contre (Camelot wyvérien)",
    unavailable: "Échanges du Camelot indisponibles.",
  },
```

et version anglaise :

```ts
  trade: {
    title: "Wyporium",
    rate: "1 for 1",
    unlocked: "trade unlocked",
    toUnlock: "to unlock:",
    chain: "What is left to do before this quest",
    bestQuests: (name: string) => `Best quests for ${name}`,
    noQuest: (name: string) => `No quest gives ${name} with these filters.`,
    allQuests: "See all quests",
    givenTitle: "Can be traded for (Wyporium)",
    unavailable: "Wyporium trades unavailable.",
  },
```

- [ ] **Step 5: Composants**

`app/src/modules/trade/TradeUnlock.tsx` :

```tsx
import { unlockChain, type Progression } from "../../domain/progression";
import { isTradeOpen } from "../../domain/trades";
import { useI18n } from "../../i18n";
import { QuestAccess } from "../progression/QuestAccess";
import { UnlockChainList } from "../progression/QuestProgression";

/** État d'un échange : débloqué, ou la quête à faire avec ce qu'il reste avant elle. Rien sans Progression. */
export function TradeUnlock({ questId, questName, progression, onOpen }: {
  questId: string; questName: string; progression: Progression | null; onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const tr = t.encyclopedia.trade;
  if (progression === null) return null;
  if (isTradeOpen(progression, questId)) {
    return <span className="quest-access done" data-testid="trade-unlock" data-open="true">✓ {tr.unlocked}</span>;
  }
  return (
    <div data-testid="trade-unlock" data-open="false">
      🔒 {tr.toUnlock} <button className="link" data-testid="trade-quest" onClick={() => onOpen(questId)}>{questName}</button>
      <QuestAccess progression={progression} questId={questId} onOpen={onOpen} />
      {unlockChain(progression, questId, t).length > 0 ? (
        <details data-testid="trade-chain">
          <summary>{tr.chain}</summary>
          <UnlockChainList progression={progression} id={questId} onOpen={onOpen} />
        </details>
      ) : null}
    </div>
  );
}
```

`app/src/modules/item/TradeSection.tsx` :

```tsx
import type { MaterialQuest } from "../../data/queries/materialSources";
import type { Trade } from "../../data/queries/trades";
import type { RankedQuest } from "../../domain/materialRanking";
import type { Progression } from "../../domain/progression";
import type { RandomOverrides } from "../../domain/randomQuests";
import { useI18n } from "../../i18n";
import { TradeUnlock } from "../trade/TradeUnlock";
import { QuestCard } from "./QuestCard";

const BEST = 3;

/** Échanges qui donnent cet objet : matériau à donner, déblocage, meilleures quêtes pour le matériau à donner. */
export function TradeReceived({ trades, offers, rank, progression, randomOverrides, onOpen }: {
  trades: Trade[]; offers: ReadonlyMap<string, MaterialQuest[]>; rank: (quests: MaterialQuest[]) => RankedQuest[];
  progression: Progression | null; randomOverrides: RandomOverrides; onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const tr = t.encyclopedia.trade;
  if (trades.length === 0) return null;
  return (
    <div className="trade" data-testid="trade-received">
      <h4>{tr.title}</h4>
      {trades.map((trade) => {
        const ranked = rank(offers.get(trade.offerId) ?? []);
        return (
          <div key={trade.offerId} className="trade-item">
            <p>
              1 <button className="link" data-testid="trade-offer" onClick={() => onOpen(trade.offerId)}>{trade.offerName}</button>
              {" "}→ 1 {trade.itemName} <span className="meta">({tr.rate})</span>
            </p>
            <TradeUnlock questId={trade.questId} questName={trade.questName} progression={progression} onOpen={onOpen} />
            {ranked.length === 0 ? <p className="empty" data-testid="trade-no-quest">{tr.noQuest(trade.offerName)}</p> : (
              <>
                <p className="meta">{tr.bestQuests(trade.offerName)}</p>
                {ranked.slice(0, BEST).map((r) => (
                  <QuestCard key={r.quest.id} ranked={r} onOpen={onOpen} progression={progression} randomOverrides={randomOverrides} />
                ))}
                {ranked.length > BEST ? <button className="link" onClick={() => onOpen(trade.offerId)}>{tr.allQuests} ({ranked.length})</button> : null}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Échanges où cet objet est donné. */
export function TradeGiven({ trades, progression, onOpen }: { trades: Trade[]; progression: Progression | null; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  if (trades.length === 0) return null;
  return (
    <section data-testid="trade-given">
      <h3>{t.encyclopedia.trade.givenTitle}</h3>
      <ul>
        {trades.map((trade) => (
          <li key={trade.itemId}>
            <button data-testid="entity-link" onClick={() => onOpen(trade.itemId)}>{trade.itemName}</button>{" "}
            <TradeUnlock questId={trade.questId} questName={trade.questName} progression={progression} onOpen={onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}
```

`ItemPage.tsx` :

1. Hors du composant, après `PAGE` :

```ts
interface ItemTrades { received: Trade[]; given: Trade[]; offers: Map<string, MaterialQuest[]>; failed: boolean }
const NO_TRADES: ItemTrades = { received: [], given: [], offers: new Map(), failed: false };

/** Échanges de l'objet et quêtes des matériaux à donner ; un échec n'empêche pas d'afficher la fiche. */
async function loadItemTrades(db: GameDb, id: string): Promise<ItemTrades> {
  try {
    const all = await loadTrades(db);
    const received = all.filter((x) => x.itemId === id);
    return {
      received, given: all.filter((x) => x.offerId === id),
      offers: await loadFarmSources(db, received.map((x) => x.offerId)), failed: false,
    };
  } catch (e) {
    void error(`Échanges illisibles (${id}) : ${String(e)}`).catch(() => {});
    return { ...NO_TRADES, failed: true };
  }
}
```

2. État : `const [trades, setTrades] = useState<ItemTrades>(NO_TRADES);`. Dans l'effet : `Promise.all([loadMaterialSources(p.db, p.id), loadEntity(p.db, p.id, t), loadItemTrades(p.db, p.id)])`, `.then(([sources, view, itemTrades]) => …)`, avec `setTrades(itemTrades)` avant `setData(sources)`.
3. Classement partagé, à la place du `useMemo` de `ranked` :

```ts
  const rank = useCallback(
    (quests: MaterialQuest[]) => rankQuests(quests, p.filters, p.assumptions,
      { available: (id) => isQuestAvailable(progression, id, t), randomOverrides: p.randomOverrides }, t, lang),
    [p.filters, p.assumptions, progression, p.randomOverrides, t, lang],
  );
  const ranked = useMemo(() => (data ? rank(data.quests) : []), [data, rank]);
```

4. Juste après `<FilterBar … />` :

```tsx
        {trades.failed ? <p className="warn" data-testid="trades-unavailable">{t.encyclopedia.trade.unavailable}</p> : null}
        <TradeReceived trades={trades.received} offers={trades.offers} rank={rank} progression={progression}
          randomOverrides={p.randomOverrides} onOpen={p.onOpen} />
```

5. Le message sans source devient :

```tsx
        {!obtainable ? (
          trades.received.length > 0 ? null : <p className="empty" data-testid="no-source">{it.noSource}</p>
        ) : ranked.length === 0 ? (
```

6. Avant la section « Utilisé dans » : `<TradeGiven trades={trades.given} progression={progression} onOpen={p.onOpen} />`.

`styles.css`, après les règles `.quest-card` :

```css
.trade { border-left: 3px solid var(--muted); padding-left: 12px; margin: 12px 0; }
.trade h4 { margin: 0 0 4px; }
.trade-item + .trade-item { margin-top: 12px; }
.trade .meta { color: var(--muted); font-size: 12px; }
```

- [ ] **Step 6: Vérifier**

Run: `npx tsc --noEmit -p tsconfig.test.json`, `npx vitest run`, puis `npx playwright test encyclopedia progression language` (reconstruit l'exécutable de test au démarrage).
Expected: PASS (la fiche de quête garde sa chaîne de déblocage).

- [ ] **Step 7: Commit**

```bash
git add app/src app/tests
git commit -m "feat(fiche): bloc Camelot wyvérien, déblocage et quêtes du matériau à donner"
```

---

### Task 6 : Écran Farm

**Files:**
- Modify: `app/src/modules/farm/FarmPage.tsx`, `PlanView.tsx`, `InventoryList.tsx`, `app/src/i18n/areas/farm.ts`
- Test: `app/tests/e2e/farm.spec.ts`

**Interfaces:**
- Consumes: `loadTrades`, `Trade` (Task 2) ; `expandTrades`, `tradesToUnlock`, `TradeUse`, `TradeUnlockNeed` (Task 4) ; `TradeUnlock`, `t.encyclopedia.trade.unavailable` (Task 5).
- Produces: `InventoryList` accepte `notes?: ReadonlyMap<string, string>` ; `PlanView` accepte `unlocks?: TradeUnlockNeed[]` et `readyToTrade?: boolean`.

- [ ] **Step 1: Écrire le test de bout en bout**

Ajouter à `farm.spec.ts` :

```ts
test("farm : matériau d'échange → matériau à donner, échange à débloquer, puis débloqué", async () => {
  const app = await launch();
  try {
    const page = app.page;
    const line = (id: string) => page.locator(`[data-testid="farm-line"][data-id="mh4u:item:${id}"]`);
    // Diadème Miralis : 4 Écailles (contre 4 Remparts Gogmazios) et 2 Fonderies Dire Miralis (contre 2 Lacéreurs).
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Diadème Miralis");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Diadème Miralis");
    await page.getByTestId("armor-progress-goal").click();
    await page.getByTestId("sidebar-farm").click();
    await expect(line("1074")).toHaveAttribute("data-need", "4");
    await expect(line("1077")).toHaveAttribute("data-need", "2");
    await expect(line("1074").getByTestId("farm-line-note")).toContainText("4 à échanger contre Écaille Dire Miralis");
    await expect(line("1219").getByTestId("farm-line-note")).toHaveText("par échange");
    const unlocks = page.getByTestId("farm-unlock");
    await expect(unlocks).toHaveCount(1); // les deux échanges s'ouvrent par la même quête
    await expect(unlocks).toContainText("Avancé : Dieu destructeur");
    await expect(page.getByTestId("farm-step").first()).toBeVisible();
    await expect(page.getByTestId("farm-unreachable-quest").filter({ hasText: "Dire Miralis" })).toHaveCount(0);
    // Deux matériaux reçus déjà en stock : deux de moins à donner.
    await line("1219").getByTestId("farm-qty").fill("2");
    await line("1219").getByTestId("farm-qty").press("Enter");
    await expect(line("1074")).toHaveAttribute("data-need", "2");
    // Quête cochée « faite » : plus rien à débloquer.
    await unlocks.getByTestId("trade-quest").click();
    await page.getByTestId("quest-done").check();
    await expect(page.getByTestId("quest-done")).toBeChecked();
    await page.getByTestId("sidebar-farm").click();
    await expect(line("1074")).toHaveAttribute("data-need", "2");
    await expect(page.getByTestId("farm-plan")).toBeVisible();
    await expect(page.getByTestId("farm-unlock")).toHaveCount(0);
  } finally {
    await app.close();
  }
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npx playwright test farm -g "échange"`
Expected: FAIL (ligne 1074 absente).

- [ ] **Step 3: Textes**

`farm.ts`, dans `farmFr` :

```ts
  trade: {
    byTrade: "par échange",
    toTrade: (uses: { quantity: number; name: string }[]) => `dont ${uses.map((u) => `${u.quantity} à échanger contre ${u.name}`).join(", ")}`,
    unlockTitle: "À débloquer d'abord (Camelot wyvérien)",
    opens: (trades: { offer: string; item: string }[]) => `pour échanger : ${trades.map((x) => `${x.offer} → ${x.item}`).join(", ")}`,
    ready: "Tu as de quoi faire tes échanges au Camelot wyvérien.",
  },
```

et dans `farmEn` :

```ts
  trade: {
    byTrade: "by trade",
    toTrade: (uses: { quantity: number; name: string }[]) => `including ${uses.map((u) => `${u.quantity} to trade for ${u.name}`).join(", ")}`,
    unlockTitle: "Unlock first (Wyporium)",
    opens: (trades: { offer: string; item: string }[]) => `to trade: ${trades.map((x) => `${x.offer} → ${x.item}`).join(", ")}`,
    ready: "You have what you need for your Wyporium trades.",
  },
```

- [ ] **Step 4: `InventoryList`**

Ajouter `note?: string` aux props de `Row` et, après `farm-line-status` :

```tsx
      {note ? <span className="meta" data-testid="farm-line-note">{note}</span> : null}
```

`InventoryList` reçoit `notes?: ReadonlyMap<string, string>` et passe `note={notes?.get(l.itemId)}`.

- [ ] **Step 5: `PlanView`**

Nouvelles props `unlocks = []` (type `TradeUnlockNeed[]`) et `readyToTrade = false`. Juste après le `<h3>` :

```tsx
      {unlocks.length ? (
        <div data-testid="farm-unlocks">
          <h4>{t.farm.trade.unlockTitle}</h4>
          <ul>
            {unlocks.map((u) => (
              <li key={u.questId} data-testid="farm-unlock" data-id={u.questId}>
                <TradeUnlock questId={u.questId} questName={u.questName} progression={progression} onOpen={onOpen} />
                <span className="meta">{t.farm.trade.opens(u.uses.map((x) => ({ offer: x.trade.offerName, item: x.trade.itemName })))}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {readyToTrade ? <p className="tips" data-testid="farm-trade-ready">{t.farm.trade.ready}</p> : null}
```

- [ ] **Step 6: `FarmPage`**

1. Échanges (`undefined` : en cours ; `null` : échec) :

```ts
  const [trades, setTrades] = useState<Trade[] | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setTrades(undefined);
    loadTrades(p.db)
      .then((x) => { if (!cancelled) setTrades(x); })
      .catch((e) => {
        void error(`Farm : échanges illisibles : ${String(e)}`).catch(() => {});
        if (!cancelled) setTrades(null);
      });
    return () => { cancelled = true; };
  }, [p.db]);
```

2. Les sources se chargent pour **tous** les matériaux de la liste et leurs matériaux à donner, et non plus pour les seuls manquants : la clé ne dépend plus du stock, donc saisir une quantité ne recharge rien et les lignes ajoutées par échange ne disparaissent pas pendant la saisie. Remplacer `lines`, `missingIds` et `missingKey` par :

```ts
  const hasMissing = useMemo(
    () => (shopping ? needLines(shopping.list.items, p.inventory, lang).some((l) => l.missing > 0) : false),
    [shopping, p.inventory, lang],
  );
  const sourceIds = useMemo(() => {
    if (!shopping || trades === undefined) return [];
    const needed = new Set(shopping.list.items.map((i) => i.itemId));
    const offers = (trades ?? []).filter((x) => needed.has(x.itemId)).map((x) => x.offerId);
    return [...new Set([...needed, ...offers])];
  }, [shopping, trades]);
  const sourceKey = sourceIds.join("|");
```

L'effet de chargement et `current` gardent leur forme, avec `sourceIds` / `sourceKey` à la place de `missingIds` / `missingKey`.

3. Après `ctx`, les besoins complets :

```ts
  const expanded = useMemo(() => {
    const items = shopping?.list.items ?? [];
    if (!sources || !trades) return { items, uses: [] as TradeUse[] };
    const inQuest = new Set(buildFarmOptions(sources, p.filters, p.assumptions, ctx).flatMap((o) => Object.keys(o.expected)));
    return expandTrades(items, p.inventory, trades, (id) => inQuest.has(id), progression);
  }, [shopping, sources, trades, p.inventory, p.filters, p.assumptions, ctx, progression]);
  const lines = useMemo(() => needLines(expanded.items, p.inventory, lang), [expanded, p.inventory, lang]);
  const traded = useMemo(() => new Set(expanded.uses.map((u) => u.trade.itemId)), [expanded]);
  const unlocks = useMemo(() => tradesToUnlock(expanded.uses, progression), [expanded, progression]);
  const notes = useMemo(() => {
    const out = new Map<string, string>();
    const byOffer = new Map<string, { quantity: number; name: string }[]>();
    for (const u of expanded.uses) {
      out.set(u.trade.itemId, t.farm.trade.byTrade);
      byOffer.set(u.trade.offerId, [...(byOffer.get(u.trade.offerId) ?? []), { quantity: u.quantity, name: u.trade.itemName }]);
    }
    for (const [id, list] of byOffer) out.set(id, t.farm.trade.toTrade(list));
    return out;
  }, [expanded, t]);
```

4. `plan` : les matériaux reçus par échange ne sont plus des cibles.

```ts
  const plan = useMemo(() => {
    if (!sources) return null;
    const targets = farmTargets(lines.filter((l) => !traded.has(l.itemId)), MARGINS[p.margin].factor);
    const plan = planFarm(targets, buildFarmOptions(sources, p.filters, p.assumptions, ctx), lang);
    return {
      plan, unreachable: classifyUnreachable(plan.unreachable, sources, p.assumptions),
      readyToTrade: traded.size > 0 && targets.length === 0,
    };
  }, [sources, lines, traded, p.margin, p.filters, p.assumptions, ctx, lang]);
```

5. `perItem` ne garde que les matériaux à farmer :

```ts
  const perItem = useMemo(() => {
    const out = new Map<string, ReturnType<typeof rankQuests>>();
    for (const l of lines) {
      const quests = sources?.get(l.itemId);
      if (quests && l.missing > 0 && !traded.has(l.itemId)) out.set(l.itemId, rankQuests(quests, p.filters, p.assumptions, ctx, t, lang).slice(0, 3));
    }
    return out;
  }, [sources, lines, traded, p.filters, p.assumptions, ctx, t, lang]);
```

6. Rendu : `missingIds.length === 0` devient `!hasMissing` ; `<InventoryList … notes={notes} />` ; `<PlanView … unlocks={unlocks} readyToTrade={plan.readyToTrade} />` ; juste après la section des besoins : `{trades === null ? <p className="warn" data-testid="trades-unavailable">{t.encyclopedia.trade.unavailable}</p> : null}`.

- [ ] **Step 7: Vérifier**

Run: `npx tsc --noEmit -p tsconfig.test.json`, `npx vitest run`, `npx playwright test farm collection navigation`
Expected: PASS, dont les tests de farm existants.

- [ ] **Step 8: Commit**

```bash
git add app/src app/tests
git commit -m "feat(farm): échanges du Camelot wyvérien dans les besoins et le plan"
```

---

### Task 7 : Builds de bout en bout, README, contrôle final

**Files:**
- Modify: `app/tests/e2e/builds.spec.ts`, `README.md`

**Interfaces:**
- Consumes: tout ce qui précède ; `launch`, `openBuilds` et `pick` de `builds.spec.ts`.

- [ ] **Step 1: Test de l'assembleur**

« Heaume Arzuros » (`mh4u:armor:2160`) demande des matériaux échangés contre ceux du Grand Jaggi, donnés par des quêtes ★1 de la Guilde ouvertes dès le départ ; l’échange s'ouvre par « Primate primaire » (`mh4u:quest:32`). Ajouter à `builds.spec.ts` :

```ts
test("builds : une pièce du Camelot wyvérien devient accessible quand la quête de l'échange est faite", async () => {
  const app = await launch();
  try {
    const page = app.page;
    const option = (value: string) => page.locator(`#build-list-Head option[value="${value}"]`);
    await openBuilds(page);
    await page.getByTestId("build-new").click();
    await expect(option("Heaume Arzuros — pas encore accessible")).toBeAttached();
    await page.keyboard.press("Control+K");
    await page.getByTestId("search-input").fill("Primate primaire");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("entity-name")).toHaveText("Primate primaire");
    await page.getByTestId("quest-done").check();
    await expect(page.getByTestId("quest-done")).toBeChecked();
    await page.getByTestId("sidebar-builds").click();
    await expect(option("Heaume Arzuros — pas encore accessible")).toHaveCount(0);
    await expect(page.locator('#build-list-Head option[value^="Heaume Arzuros"]')).toBeAttached();
  } finally {
    await app.close();
  }
});
```

- [ ] **Step 2: README**

Dans la section Farm, avant « Limites » :

```markdown
Camelot wyvérien : un matériau qui ne s'obtient que par échange est remplacé dans le plan par le matériau à donner (1 contre 1), ajouté à « Ce qu'il te faut ». Si l'échange n'est pas débloqué, « À débloquer d'abord » donne la quête à faire et les étapes pour y accéder. Un échange compte comme débloqué quand sa quête est cochée « faite » dans Progression. Si une quête donne aussi le matériau avec les filtres choisis, le plan garde la quête. Après un échange en jeu, mets les deux quantités à jour toi-même.
```

Dans « Fonctionnalités », après « Farm » :

```markdown
- **Camelot wyvérien** : 128 échanges de matériaux, avec la quête qui débloque chacun et les quêtes à farmer pour le matériau à donner.
```

Dans « Filtres de fabrication », puce « Limites » :

- remplacer « , et n'est jamais « événement » : un monstre de fin de jeu sans quête connue est considéré comme accessible dès les premières quêtes de son rang. » par « . Exception : Fatalis, Fatalis blanc, Dalamadur, Rathian d'or et Rathalos d'argent de rang G, affrontés seulement par événement (`pipeline/rules/mh4u-event-monsters.yaml`), comptent comme « événement ». » ;
- ajouter à la fin de la puce : « Un matériau du Camelot wyvérien est obtenable si la quête qui débloque l'échange est cochée « faite » et si le matériau à donner est obtenable. »

- [ ] **Step 3: Contrôle final**

Run, depuis la racine puis `app/` :
```bash
.venv/Scripts/python.exe -m pytest -q pipeline
npx tsc --noEmit -p tsconfig.test.json
npx vitest run
npx playwright test
```
Expected: tout passe.

- [ ] **Step 4: Commit**

```bash
git add README.md app/tests
git commit -m "test(builds): matériaux d'échange de bout en bout ; README"
```
