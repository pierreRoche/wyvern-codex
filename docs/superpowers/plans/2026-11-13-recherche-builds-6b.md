# Recherche de builds (sous-projet 6b) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un onglet « Recherche » dans l'écran Builds : à partir d'une arme, d'un talisman, de 1 à 6 talents voulus et de contraintes (résistances minimales, talents négatifs), trouver les combinaisons de 5 pièces d'armure et de joyaux qui y arrivent, en garder les 50 meilleures selon le tri choisi, les afficher, et ouvrir celle choisie dans l'assembleur (nouveau build « Recherche N »).

**Architecture:** Aucune modification du pipeline ni de la base de jeu. Un module pur `app/src/domain/buildSearch.ts` (candidats par emplacement, dominance, bornes, placement exact des joyaux, parcours en profondeur torse d'abord, classement, contrôle par `computeBuild`, diagnostic) s'appuie sur `build.ts`. Il tourne dans un Web Worker (`app/src/workers/buildSearch.worker.ts`) derrière un client mince (`buildSearchClient.ts`, repli synchrone sans Worker, annulation par `terminate`) ; le protocole (`buildSearchJob.ts`) est pur et testé sans worker. La demande (pas les résultats) est enregistrée par jeu dans `build.search` (`buildSearchRequest.ts` : lecture, nettoyage, options du formulaire, conversion d'un résultat en build). L'écran vit dans `app/src/modules/builds/SearchTab.tsx`, monté dans `BuildsPage` à côté de l'assembleur.

**Tech Stack:** Tauri 2, React 19, TypeScript 6, Vite 8 (worker `new Worker(new URL(...), { type: "module" })`, `worker.format = "es"`), Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-13-recherche-builds-design.md](../specs/2026-11-13-recherche-builds-design.md).

## Global Constraints

- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Messages de commit et textes de l'interface en français, avec les noms de la version française du jeu.
- Paramètres SQL de la forme `?1`, `?2`… (ce sous-projet n'ajoute aucune requête : il réutilise `loadBuildData`).
- L'appli n'écrit jamais dans la base de jeu ; ce sous-projet ne modifie ni le pipeline ni la base de jeu (`schema_version` reste `6`).
- Réglage par jeu : `build.search` (dernière demande, pas les résultats) ; `build.saved` et `build.talismans` inchangés.
- Le moteur reste pur et testable sans worker ; le worker n'est qu'une enveloppe.
- Windows, Git Bash (syntaxe POSIX). Python : `.venv/Scripts/python` depuis la racine. Commandes npm dans `app/`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"`.
- `app/tests/fixtures/test.game.db` est versionnée et n'est pas modifiée par ce sous-projet.

## Faits de données utilisés (vérifiés le 2026-11-13)

- Vraie base (`data/mh4u.game.db`, schéma 6) : arbre « Attaque » `mh4u:skilltree:31`, paliers `mh4u:skill:50` « Attaque +1 » (10), `49` « Attaque +2 » (15), `48` « Attaque +3 » (20), `47` « Attaque +4 » (25), négatifs `51`/`52`/`53` (-10/-15/-20). Arbre « Expert » `mh4u:skilltree:37` : `mh4u:skill:80` « Œil critique +1 » (10), `76` « Vision critique » (30), `81` « Œil critique -1 » (-10). « Tranchant » `mh4u:skilltree:69` : `mh4u:skill:139` « Tranchant + » (10). « Garde » : `mh4u:skill:100` « Garde +1 » (10). « Restaurer » `mh4u:skilltree:93` : `mh4u:skill:194` « Restauration - » (-10).
- Noms des paliers positifs : tous différents (211 paliers positifs, 66 négatifs) ; le libellé du formulaire est « Nom (Arbre points) », par exemple « Attaque +3 (Attaque 20) ».
- Joyaux : 289, aucun `jp_only` dans la vraie base ; chaque joyau n'a de points positifs que dans **un seul** arbre (requête `SELECT decoration_id FROM decoration_skills WHERE points > 0 GROUP BY decoration_id HAVING count(*) > 1` : vide) — c'est ce qui rend valable la borne « somme des emplacements » (voir Méthode). Attaque : `mh4u:decoration:1631` (1 emplacement, Attaque +1, Défense -1), `1632` (2, +3, -1), `1633` (3, +5, -1).
- Armures : 625 torses, 639 têtes, 611 bras, 599 tailles, 613 jambes ; 41 pièces ont une défense ou une résistance inconnue (NULL) ; 49 pièces `jp_only`. Armes : jusqu'à 3 emplacements (par exemple `mh4u:weapon:5009` « Lame exceptionnelle », grande épée, rareté 8).
- Mesures du moteur sur la vraie base (sonde jetable, 2026-11-13, Node 24, poste de développement) : « Attaque +3 », Rang G, Lame, homme, sans arme ni talisman → 50 résultats en 4 à 13 ms, le premier étant le set Wroth complet (`mh4u:armor:4713` Tête, `4714` Cuir, `4715` Griffes, `4716` Dos, `4717` Pieds Wroth ; défense 600 → 780, aucun joyau). « Vision critique » (Expert 30) en Rang Bas → aucun résultat, diagnostic « au mieux 28 points », 4 ms. Trois talents en Rang G avec une arme à 3 emplacements : 4 ms. Quatre talents (Attaque +2, Œil critique +1, Tranchant +, Garde +1), tous les rangs, « aucun talent négatif », tri par nombre de joyaux : interrompue par la limite de temps (pas de borne sur ce tri), 50 résultats partiels. Même demande triée par défense avec une résistance Feu ≥ 10 en Rang G : 0,8 s.
- Base de test (`test.game.db`) : un seul arbre (`mh4u:skilltree:1` « Attaque »), un joyau : elle ne sert pas à ce sous-projet ; le moteur est testé sur une petite base inventée dans le test.

## Méthode du moteur (référence pour les tâches 1 et 2)

- **Arbres surveillés R** : les arbres des talents voulus (besoin = palier), puis les arbres négatifs surveillés (besoin = seuil négatif interdit + 1) : tous les arbres ayant un palier négatif si « Aucun talent négatif », sinon ceux des talents négatifs interdits. Chaque pièce, joyau et talisman devient un vecteur de points sur R.
- **Candidats** (spec §2.1) : pièces filtrées comme dans l'assembleur (`armorCandidates` : profil, sexe, rang, forgées, contenu masqué) ; une pièce dont une résistance contrainte est inconnue est écartée. On garde les pièces avec des points positifs dans un talent voulu, les pièces Torse +, et parmi les autres, par nombre d'emplacements (0 à 3), la meilleure défense maximale, complétée par la meilleure pour le tri (résistance, forgée), pour chaque résistance minimale, et la meilleure défense sans point négatif surveillé. Puis on écarte toute pièce dominée (même nature Torse + ou non, points voulus ≥, emplacements ≥, défense max ≥, résistances contraintes ≥, forgée ≥ pour le tri « forgées », pas de point négatif supplémentaire dans un talent négatif surveillé) ; à égalité parfaite, la première dans l'ordre de la base reste.
- **Parcours** : torse, tête, bras, taille, jambes ; pièces triées par défense maximale décroissante. Le torse étant choisi en premier, une pièce Torse + vaut exactement les points du torse, joyaux du torse compris (même règle que `skillTotals`).
- **Bornes** à chaque nœud, sans perte de solution :
  1. par arbre de R : points acquis + pour chaque emplacement restant le maximum de « points de la pièce + meilleur remplissage de ses emplacements » (`fill[t][c]`, sac à dos sur les joyaux positifs dans t ; une pièce Torse + vaut le torse avec son meilleur remplissage) + remplissage de l'arme et du talisman ≥ besoin ;
  2. par résistance minimale : acquis + maximum des emplacements restants ≥ minimum ;
  3. combinée (joyaux exclusifs) : la somme, sur les arbres en manque, de « manque / meilleur gain par emplacement » ne dépasse pas les emplacements disponibles (arme, talisman, pièces, emplacements du torse comptés une fois de plus par pièce Torse +) ;
  4. clé de tri : une fois 50 résultats gardés, branche abandonnée si la meilleure clé atteignable (défense, résistance, forgées) est strictement moins bonne que celle du 50ᵉ (pas de borne pour le tri par joyaux).
- **Joyaux (exact, moins de joyaux possible)** : pour une armure complète, les emplacements forment des éléments de capacité 1 à 3 (arme, 5 pièces, talisman ; ≤ 21 emplacements, en pratique ≤ 15). Un multi-ensemble de joyaux de tailles (n1, n2, n3) tient dans des éléments de capacités (b1, b2, b3) si et seulement si `n3 ≤ b3`, `n2 ≤ b2 + b3 − n3` et `n1 + 2·n2 + 3·n3 ≤ b1 + 2·b2 + 3·b3` (les joyaux de taille 3 ne vont que dans les éléments de 3 ; un joyau de taille 2 occupe un élément de 2, ou un élément de 3 en laissant 1 ; les joyaux de taille 1 remplissent n'importe quel reste). Le torse, quand des pièces Torse + le recopient, est un élément à part dont les joyaux comptent (1 + nombre de Torse +) fois. On cherche alors **par approfondissement itératif sur le nombre de joyaux k** (k = borne basse, k+1, …) un multi-ensemble de k joyaux (parcours des joyaux dans un ordre fixe, gros joyaux d'abord, chaque joyau en variante « ordinaire » ou « torse ») qui amène tous les arbres de R à leur besoin, élagué par : la formule de place, la place restante du torse, pour chaque arbre en manque « joyaux restants × meilleur gain par joyau des joyaux suivants » et « place restante × meilleur gain par emplacement », et la borne combinée. La première solution trouvée a donc le moins de joyaux. Seuls servent les joyaux non `jp_only` ayant des points positifs dans un arbre « à risque » (en manque, ou dont la marge peut être mangée par les effets négatifs des joyaux). Le résultat est mémorisé par (capacités, torse, manques bornés). Les joyaux sont ensuite répartis dans les éléments : taille 3, puis 2, puis 1, chacun dans l'élément le plus juste (glouton exact d'après la formule ci-dessus).
- **Contrôle** : chaque résultat qui entre dans les 50 est recalculé avec `computeBuild` et vérifié (`satisfies`) ; un échec est compté (`rejected`) et journalisé, jamais affiché.
- **Garde-fous** : progression (part des torses parcourus) et résultats partiels toutes les 250 ms ; temps, annulation et progression contrôlés tous les 16 nœuds ; arrêt à 60 s avec statut `timeout`. Dans l'appli, l'annulation termine le worker et garde les derniers résultats reçus (déjà contrôlés).
- **Diagnostic** (recherche complète sans résultat) : pour chaque talent voulu, maximum atteignable seul (sur toutes les pièces filtrées, avec le meilleur remplissage de chaque élément et le Torse +) ; pour chaque résistance minimale, somme des meilleures pièces ; une ligne par contrainte inatteignable, sinon une ligne « combinaison ».

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `app/src/domain/buildSearch.ts` | moteur pur : types de la demande et des résultats, préparation, candidats, dominance, joyaux, classement, contrôle, diagnostic, parcours |
| `app/src/domain/buildSearchRequest.ts` | demande enregistrée : valeur par défaut, lecture, nettoyage, options du formulaire, résistance minimale, nom « Recherche N », résultat → build |
| `app/src/workers/buildSearchJob.ts` | protocole pur worker ↔ écran (`runSearchJob`, messages) |
| `app/src/workers/buildSearch.worker.ts` | Web Worker (enveloppe de `runSearchJob`) |
| `app/src/workers/buildSearchClient.ts` | lancement, repli sans Worker, annulation, erreurs |
| `app/src/data/userDb.ts` | clé `build.search` |
| `app/vite.config.ts` | `worker.format = "es"` |
| `app/src/modules/builds/SearchTab.tsx` | onglet « Recherche » : formulaire, progression, annulation, résultats, diagnostic |
| `app/src/modules/builds/BuildsPage.tsx`, `app/src/App.tsx`, `app/src/styles.css` | onglets Assembleur / Recherche, « Ouvrir dans l'assembleur », réglage `build.search` |
| `app/tests/unit/buildSearch.test.ts`, `buildSearchRequest.test.ts`, `buildSearchClient.test.ts`, `realDb.test.ts` | tests |
| `app/tests/e2e/build-search.spec.ts` | bout en bout |

---

### Task 1 : Moteur, partie 1 — préparation, candidats, dominance, joyaux, classement

**Files:**
- Create: `app/src/domain/buildSearch.ts`
- Test: `app/tests/unit/buildSearch.test.ts`

**Interfaces:**
- Consumes (`app/src/domain/build.ts`, existant) : `armorCandidates(data, slot, f: PickerFilter, progress): BuildArmor[]`, `ELEMENTS`, `emptyJewels(): Record<GearSlot, string[]>`, types `ArmorSlotId`, `BuildArmor`, `BuildData` (`torsoUpTreeId`), `BuildDecoration`, `BuildResult`, `Gender`, `GearSlot`, `HunterProfile`, `RankFilter`, `ResElement`, `Talisman` ; `ProgressMap` (`app/src/domain/forgeTypes.ts`).
- Produces:

```ts
export const MAX_WANTED = 6;
export const RESULT_LIMIT = 50;
export const TIME_LIMIT_MS = 60_000;
export const SEARCH_ORDER: readonly ArmorSlotId[]; // Body, Head, Arms, Waist, Legs
export type SearchSort = "defense" | "jewels" | "resistance" | "forged";
export const SORT_LABELS: Record<SearchSort, string>;
export interface SearchRequest { hunter: HunterProfile; gender: Gender; rank: RankFilter; forgedOnly: boolean; weaponId: string | null; talismanId: string | null; wanted: string[]; minRes: Partial<Record<ResElement, number>>; noNegative: boolean; forbidden: string[]; sort: SearchSort; sortElement: ResElement }
export interface SearchInput { data: BuildData; talismans: readonly Talisman[]; progress: ProgressMap; showHidden: boolean; request: SearchRequest }
export interface SearchResult { key: string; armor: Record<ArmorSlotId, string>; jewels: Record<GearSlot, string[]>; jewelCount: number; forgedCount: number; result: BuildResult }
export interface SearchProgress { ratio: number; found: number; elapsedMs: number }
export type SearchStatus = "complete" | "timeout" | "cancelled";
export interface DiagnosisLine { kind: "skill" | "resistance" | "combination"; id: string; wanted: number | null; best: number | null; text: string }
export interface SearchOutcome { status: SearchStatus; results: SearchResult[]; rejected: number; diagnosis: DiagnosisLine[] | null; elapsedMs: number; stats: { nodes: number; leaves: number } }
export interface SearchOptions { now?: () => number; timeLimitMs?: number; limit?: number; shouldStop?: () => boolean; onProgress?: (p: SearchProgress, results: readonly SearchResult[]) => void; progressEveryMs?: number; checkEvery?: number }
export interface Prepared { trees: string[]; index: Map<string, number>; need: number[]; wanted: { skillId: string; treeId: string; nameFr: string; treeName: string; points: number }[]; decos: { deco: BuildDecoration; size: number; vec: number[] }[]; fill: number[][]; negPerSlot: number[]; ratio: number[]; exclusive: boolean; resMin: { e: ResElement; min: number }[] }
export function prepare(data: BuildData, req: SearchRequest): Prepared;
export function slotsNeeded(prep: Prepared, missing: (t: number) => number): number;
export interface Candidate { armor: BuildArmor; vec: number[]; torsoUp: boolean; slots: number; def: number; res: number[]; forged: number }
export function filteredPool(input: SearchInput, prep: Prepared, slot: ArmorSlotId): Candidate[];
export function dominates(a: Candidate, b: Candidate, nWanted: number, elements: readonly number[], forged: boolean): boolean;
export function slotCandidates(input: SearchInput, prep: Prepared, slot: ArmorSlotId): Candidate[];
export interface Bins { normal: { slot: GearSlot; cap: number }[]; body: { cap: number; mult: number } | null }
export interface JewelPlan { count: number; normal: string[]; body: string[] }
export function fitsSizes(n: readonly number[], b: readonly number[]): boolean; // indices 1..3
export function solveJewels(prep: Prepared, deficit: readonly number[], bins: Bins): JewelPlan | null;
export function packJewels(plan: JewelPlan, bins: Bins, bodySlot: GearSlot, data: BuildData): Record<GearSlot, string[]>;
export function compareResults(a: SearchResult, b: SearchResult, sort: SearchSort, element: ResElement): number;
export function satisfies(r: BuildResult, prep: Prepared, req: SearchRequest): boolean;
```

Règles : voir « Méthode du moteur ». `deficit[t]` = besoin − points sans joyaux (positif : manque). `JewelPlan.body` : joyaux posés dans le torse quand il est recopié par des pièces Torse + (`bins.body` non nul) ; sinon le torse est un élément ordinaire. À nombre de joyaux égal, les plus gros joyaux sont essayés d'abord.

- [ ] **Step 1 : test (base inventée, valeurs calculées à la main)**

Base inventée : arbres Torse +, Attaque (-10/10/15/20), Défense (-10/10), Expert (-10/10) ; joyaux `a1`/`a2`/`a3` (Attaque +1/+3/+5, Défense -1, tailles 1/2/3), `d1` (Défense +1, Attaque -1), `e1` (Expert +1), `dj` (`jp_only`) ; pièces de rang G, profil Lame (`l4` Artilleur, `h5` `jp_only`) ; arme `wp1` (1 emplacement) ; talisman `tal` (Attaque +3, 1 emplacement). Calculs à la main dans les commentaires (par exemple `fill` d'Attaque = [0, 1, 3, 5] ; `b4` dominée par `b1` ; `h2` dominée par `h3`).

```ts
// app/tests/unit/buildSearch.test.ts
import { describe, expect, it } from "vitest";
import {
  emptyJewels,
  type ArmorSlotId, type BuildArmor, type BuildData, type BuildDecoration, type BuildWeapon, type GearSlot,
  type SkillPoints, type SkillTree, type Talisman,
} from "../../src/domain/build";
import {
  compareResults, dominates, filteredPool, fitsSizes, packJewels, prepare, SEARCH_ORDER, slotCandidates, solveJewels,
  type Candidate, type SearchInput, type SearchRequest, type SearchResult,
} from "../../src/domain/buildSearch";
import type { ProgressMap } from "../../src/domain/forgeTypes";

// --- Petite base inventée -------------------------------------------------------------------------------------------
const TREES: SkillTree[] = [
  { id: "t:torso", nameFr: "Torse +", thresholds: [{ skillId: "s:torso", points: 1, nameFr: "Torse +" }] },
  { id: "t:atk", nameFr: "Attaque", thresholds: [
    { skillId: "s:atk-1", points: -10, nameFr: "Attaque -1" }, { skillId: "s:atk1", points: 10, nameFr: "Attaque +1" },
    { skillId: "s:atk2", points: 15, nameFr: "Attaque +2" }, { skillId: "s:atk3", points: 20, nameFr: "Attaque +3" },
  ] },
  { id: "t:def", nameFr: "Défense", thresholds: [
    { skillId: "s:def-1", points: -10, nameFr: "Défense -1" }, { skillId: "s:def1", points: 10, nameFr: "Défense +1" },
  ] },
  { id: "t:exp", nameFr: "Expert", thresholds: [
    { skillId: "s:exp-1", points: -10, nameFr: "Œil critique -1" }, { skillId: "s:exp1", points: 10, nameFr: "Œil critique +1" },
  ] },
];
const sp = (treeId: string, points: number): SkillPoints => ({ treeId, points });
const res = (fire = 0) => ({ fire, water: 0, thunder: 0, ice: 0, dragon: 0 });
const piece = (id: string, slot: ArmorSlotId, maxDefense: number, slots: number, skills: SkillPoints[], o: Partial<BuildArmor> = {}): BuildArmor => ({
  id, nameFr: id, slot, rank: "G", defense: maxDefense / 2, maxDefense, res: res(), gender: "Both", hunterType: "Blade",
  slots, jpOnly: false, skills, ...o,
});
const TU = [sp("t:torso", 1)];
const ARMOR: BuildArmor[] = [
  piece("b1", "Body", 50, 1, [sp("t:atk", 5), sp("t:def", -3)]),
  piece("b2", "Body", 45, 2, [sp("t:atk", 3), sp("t:exp", 3)]),
  piece("b3", "Body", 60, 3, []),
  piece("b4", "Body", 40, 0, [sp("t:atk", 2)]),
  piece("h1", "Head", 50, 1, [sp("t:atk", 4)]),
  piece("h2", "Head", 48, 0, [sp("t:exp", 4)]),
  piece("h3", "Head", 55, 2, []),
  piece("h4", "Head", 52, 2, []),
  piece("h5", "Head", 70, 0, [sp("t:atk", 10)], { jpOnly: true }),
  piece("r1", "Arms", 50, 1, [sp("t:atk", 3)], { res: res(3) }),
  piece("r2", "Arms", 46, 1, TU),
  piece("r3", "Arms", 58, 0, [], { res: res(-2) }),
  piece("r4", "Arms", 40, 0, [], { res: res(4) }),
  piece("w1", "Waist", 50, 2, [sp("t:atk", 2), sp("t:def", -2)]),
  piece("w2", "Waist", 44, 0, TU),
  piece("w3", "Waist", 57, 1, []),
  piece("l1", "Legs", 50, 0, [sp("t:atk", 3)], { res: res(2) }),
  piece("l2", "Legs", 49, 1, [sp("t:exp", 2)]),
  piece("l3", "Legs", 53, 3, []),
  piece("l4", "Legs", 80, 0, [sp("t:atk", 9)], { hunterType: "Gunner" }),
];
const deco = (id: string, slots: number, skills: SkillPoints[], jpOnly = false): [string, BuildDecoration] =>
  [id, { id, nameFr: id, slots, jpOnly, skills }];
const DATA: BuildData = {
  armor: new Map(ARMOR.map((a) => [a.id, a])),
  weapons: new Map<string, BuildWeapon>([["wp1", { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "G", slots: 1, jpOnly: false }]]),
  decorations: new Map([
    deco("a1", 1, [sp("t:atk", 1), sp("t:def", -1)]),
    deco("a2", 2, [sp("t:atk", 3), sp("t:def", -1)]),
    deco("a3", 3, [sp("t:atk", 5), sp("t:def", -1)]),
    deco("d1", 1, [sp("t:def", 1), sp("t:atk", -1)]),
    deco("e1", 1, [sp("t:exp", 1)]),
    deco("dj", 1, [sp("t:atk", 2)], true),
  ]),
  trees: new Map(TREES.map((t) => [t.id, t])),
  torsoUpTreeId: "t:torso",
};
const TAL: Talisman = { id: "tal", name: "", skill1: sp("t:atk", 3), skill2: null, slots: 1 };

const REQ: SearchRequest = {
  hunter: "Blade", gender: "Male", rank: "G", forgedOnly: false, weaponId: "wp1", talismanId: null,
  wanted: ["s:atk3"], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
};
const input = (r: Partial<SearchRequest> = {}, o: { progress?: ProgressMap; talismans?: Talisman[] } = {}): SearchInput => ({
  data: DATA, talismans: o.talismans ?? [TAL], progress: o.progress ?? new Map(), showHidden: false, request: { ...REQ, ...r },
});
const ids = (list: readonly Candidate[]) => list.map((c) => c.armor.id);
const cands = (inp: SearchInput) => Object.fromEntries(SEARCH_ORDER.map((s) => [s, ids(slotCandidates(inp, prepare(DATA, inp.request), s))]));

// --- Tests ----------------------------------------------------------------------------------------------------------
describe("préparation", () => {
  it("arbres surveillés, besoins, remplissage maximal d'un élément", () => {
    const p = prepare(DATA, REQ);
    expect(p.trees).toEqual(["t:atk"]);
    expect(p.need).toEqual([20]);
    expect(p.decos.map((d) => d.deco.id)).toEqual(["a1", "a2", "a3"]); // dj est jp_only, d1 n'a que des points négatifs d'Attaque
    expect(p.fill[0]).toEqual([0, 1, 3, 5]);
    const n = prepare(DATA, { ...REQ, noNegative: true });
    expect(n.trees).toEqual(["t:atk", "t:def", "t:exp"]);
    expect(n.need).toEqual([20, -9, -9]);
    const f = prepare(DATA, { ...REQ, forbidden: ["s:def-1"] });
    expect(f.trees).toEqual(["t:atk", "t:def"]);
    expect(f.need).toEqual([20, -9]);
  });
});

describe("candidats", () => {
  it("points voulus, Torse +, meilleure défense par nombre d'emplacements, dominance ; filtres de l'assembleur", () => {
    // b4 dominée par b1 ; h2 (0 emplacement) dominée par h3 ; h4 moins bonne que h3 (2 emplacements) ; h5 jp_only ; l2 dominée par l3 ; l4 Artilleur.
    expect(cands(input())).toEqual({
      Body: ["b1", "b2", "b3"], Head: ["h1", "h3"], Arms: ["r1", "r2", "r3"], Waist: ["w1", "w2", "w3"], Legs: ["l1", "l3"],
    });
  });

  const pool = (r: Partial<SearchRequest>, slot: ArmorSlotId) => {
    const inp = input(r);
    return Object.fromEntries(filteredPool(inp, prepare(DATA, inp.request), slot).map((c) => [c.armor.id, c]));
  };

  it("dominance : points voulus, pas de point négatif de plus dans un talent surveillé", () => {
    const plain = pool({}, "Body");
    expect(dominates(plain.b1, plain.b4, 1, [], false)).toBe(true);
    expect(dominates(plain.b1, plain.b2, 1, [], false)).toBe(false); // 1 emplacement < 2
    // « Aucun talent négatif » : b1 (Défense -3) ne domine plus b4 (Défense 0) ; b2 (Attaque 3, sans négatif) la domine toujours.
    const watched = pool({ noNegative: true }, "Body");
    expect(dominates(watched.b1, watched.b4, 1, [], false)).toBe(false);
    expect(dominates(watched.b2, watched.b4, 1, [], false)).toBe(true);
  });

  it("dominance : même nature, défense, résistances contraintes, forgée", () => {
    const arms = pool({}, "Arms");
    expect(dominates(arms.r1, arms.r2, 1, [], false)).toBe(false); // Torse + contre pièce ordinaire : jamais
    expect(dominates(arms.r1, arms.r3, 1, [], false)).toBe(false); // défense 50 < 58
    const strong = { ...arms.r1, def: 60 };
    expect(dominates(strong, arms.r3, 1, [], false)).toBe(true);
    expect(dominates(strong, arms.r4, 1, [], false)).toBe(true);
    expect(dominates(strong, arms.r4, 1, [0], false)).toBe(false); // Feu : 3 < 4
    expect(dominates(strong, { ...arms.r3, forged: 1 }, 1, [], true)).toBe(false);
  });

  it("résistance minimale : la meilleure pièce pour l'élément est gardée parmi les autres", () => {
    expect(cands(input()).Arms).toEqual(["r1", "r2", "r3"]);
    expect(cands(input({ minRes: { fire: 4 } })).Arms).toEqual(["r1", "r2", "r3", "r4"]);
  });
});

describe("joyaux", () => {
  const p = prepare(DATA, REQ);
  const n = prepare(DATA, { ...REQ, noNegative: true });

  it("tailles : un joyau de taille N occupe N emplacements d'un même élément", () => {
    expect(fitsSizes([0, 2, 0, 0], [0, 0, 1, 0])).toBe(true);
    expect(fitsSizes([0, 0, 1, 1], [0, 0, 0, 1])).toBe(false);
    expect(fitsSizes([0, 1, 1, 0], [0, 0, 1, 1])).toBe(true);
    expect(fitsSizes([0, 0, 2, 0], [0, 0, 1, 1])).toBe(true);
    expect(fitsSizes([0, 0, 2, 0], [0, 1, 0, 1])).toBe(false);
  });

  it("le moins de joyaux : tailles 1, 2 et 3", () => {
    expect(solveJewels(p, [5], { normal: [{ slot: "weapon", cap: 3 }], body: null })).toEqual({ count: 1, normal: ["a3"], body: [] });
    expect(solveJewels(p, [5], { normal: [{ slot: "Head", cap: 1 }, { slot: "Arms", cap: 2 }, { slot: "Legs", cap: 2 }], body: null }))
      .toEqual({ count: 2, normal: ["a2", "a2"], body: [] });
    expect(solveJewels(p, [3], { normal: [{ slot: "Head", cap: 1 }, { slot: "Arms", cap: 1 }, { slot: "Legs", cap: 1 }], body: null }))
      .toEqual({ count: 3, normal: ["a1", "a1", "a1"], body: [] });
    expect(solveJewels(p, [4], { normal: [{ slot: "Head", cap: 1 }, { slot: "Arms", cap: 1 }, { slot: "Legs", cap: 1 }], body: null })).toBeNull();
    expect(solveJewels(p, [0], { normal: [], body: null })).toEqual({ count: 0, normal: [], body: [] });
  });

  it("Torse + : un joyau du torse compte une fois de plus par pièce Torse +", () => {
    expect(solveJewels(p, [9], { normal: [{ slot: "Head", cap: 2 }], body: { cap: 2, mult: 3 } })).toEqual({ count: 1, normal: [], body: ["a2"] });
  });

  it("annulation d'un talent négatif par joyau", () => {
    // Attaque manque 2, Défense pile au besoin (-9) : Joyau Attaque 2 (Défense -1) plus Joyau Défense 1 (Attaque -1).
    expect(solveJewels(n, [2, 0, -5], { normal: [{ slot: "weapon", cap: 3 }], body: null })).toEqual({ count: 2, normal: ["a2", "d1"], body: [] });
    // Sans talent négatif surveillé, un seul joyau suffit (à nombre égal, le plus gros est essayé d'abord).
    expect(solveJewels(p, [2], { normal: [{ slot: "weapon", cap: 3 }], body: null })).toEqual({ count: 1, normal: ["a3"], body: [] });
  });

  it("répartition dans les éléments : les gros joyaux d'abord, chacun dans l'élément le plus juste", () => {
    const bins = { normal: [{ slot: "Head" as GearSlot, cap: 1 }, { slot: "weapon" as GearSlot, cap: 3 }], body: null };
    expect(packJewels({ count: 3, normal: ["a1", "a2", "a1"], body: [] }, bins, "Body", DATA))
      .toEqual({ ...emptyJewels(), Head: ["a1"], weapon: ["a2", "a1"] });
  });
});

describe("classement", () => {
  const fake = (key: string, max: number | null, jewelCount: number, forgedCount: number, fire: number | null): SearchResult => ({
    key, armor: { Head: "", Body: "", Arms: "", Waist: "", Legs: "" }, jewels: emptyJewels(), jewelCount, forgedCount,
    result: { trees: [], active: [], warnings: [], defense: { base: null, max }, res: { fire, water: 0, thunder: 0, ice: 0, dragon: 0 } },
  });
  const a = fake("a", 500, 3, 1, 2);
  const b = fake("b", 520, 5, 0, -1);
  const c = fake("c", 500, 2, 2, null);
  const d = fake("d", 500, 2, 2, 4);
  const order = (sort: SearchRequest["sort"]) => [a, b, c, d].sort((x, y) => compareResults(x, y, sort, "fire")).map((r) => r.key).join("");

  it("tris et égalités : défense max, puis moins de joyaux, puis identifiants", () => {
    expect(order("defense")).toBe("bcda");
    expect(order("jewels")).toBe("cdab");
    expect(order("resistance")).toBe("dabc");
    expect(order("forged")).toBe("cdab");
    expect(compareResults(fake("x", null, 0, 0, 0), fake("y", 1, 9, 0, 0), "defense", "fire")).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run (dans `app/`) : `npx vitest run tests/unit/buildSearch.test.ts`
Expected : FAIL (`Failed to resolve import "../../src/domain/buildSearch"`).

- [ ] **Step 3 : implémentation**

```ts
// app/src/domain/buildSearch.ts
// Recherche de builds (sous-projet 6b) : module pur, sans accès à la base ni au DOM ; exécuté dans un Web Worker par l'appli.
import {
  armorCandidates, ELEMENTS, emptyJewels,
  type ArmorSlotId, type BuildArmor, type BuildData, type BuildDecoration, type BuildResult, type Gender, type GearSlot,
  type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "./build";
import type { ProgressMap } from "./forgeTypes";

export const MAX_WANTED = 6;
export const RESULT_LIMIT = 50;
export const TIME_LIMIT_MS = 60_000;
/** Ordre du parcours : torse d'abord (les pièces Torse + en dépendent), puis tête, bras, taille, jambes. */
export const SEARCH_ORDER: readonly ArmorSlotId[] = ["Body", "Head", "Arms", "Waist", "Legs"];
export type SearchSort = "defense" | "jewels" | "resistance" | "forged";
export const SORT_LABELS: Record<SearchSort, string> = {
  defense: "Défense maximale", jewels: "Nombre de joyaux", resistance: "Résistance", forged: "Pièces déjà forgées",
};

export interface SearchRequest {
  hunter: HunterProfile;
  gender: Gender;
  rank: RankFilter;
  forgedOnly: boolean;
  weaponId: string | null;
  talismanId: string | null;
  /** Talents voulus : identifiants de paliers positifs (`skills.id`), un par arbre, 6 au plus. */
  wanted: string[];
  /** Résistance minimale par élément (absent : pas de contrainte). */
  minRes: Partial<Record<ResElement, number>>;
  noNegative: boolean;
  /** Talents négatifs interdits (paliers négatifs), pris en compte quand `noNegative` est faux. */
  forbidden: string[];
  sort: SearchSort;
  sortElement: ResElement;
}

export interface SearchInput {
  data: BuildData;
  talismans: readonly Talisman[];
  progress: ProgressMap;
  showHidden: boolean;
  request: SearchRequest;
}

export interface SearchResult {
  /** Identifiants des 5 pièces dans l'ordre Tête, Torse, Bras, Taille, Jambes, séparés par « | » (départage final). */
  key: string;
  armor: Record<ArmorSlotId, string>;
  jewels: Record<GearSlot, string[]>;
  jewelCount: number;
  forgedCount: number;
  result: BuildResult;
}

export interface SearchProgress { ratio: number; found: number; elapsedMs: number }
export type SearchStatus = "complete" | "timeout" | "cancelled";
export interface DiagnosisLine { kind: "skill" | "resistance" | "combination"; id: string; wanted: number | null; best: number | null; text: string }
export interface SearchOutcome {
  status: SearchStatus;
  results: SearchResult[];
  /** Résultats écartés par le contrôle `computeBuild` (devrait toujours valoir 0). */
  rejected: number;
  /** Seulement pour une recherche complète sans résultat. */
  diagnosis: DiagnosisLine[] | null;
  elapsedMs: number;
  /** Nœuds du parcours (pièces essayées) et armures complètes examinées : mesure de l'élagage. */
  stats: { nodes: number; leaves: number };
}
export interface SearchOptions {
  now?: () => number;
  timeLimitMs?: number;
  limit?: number;
  shouldStop?: () => boolean;
  onProgress?: (p: SearchProgress, results: readonly SearchResult[]) => void;
  progressEveryMs?: number;
  /** Fréquence du contrôle du temps, de l'annulation et de la progression, en nœuds (défaut 16). */
  checkEvery?: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Préparation : arbres surveillés, besoins, joyaux utiles, remplissage maximal d'un élément par arbre.

/** Contraintes résolues sur un vecteur d'arbres R (voulus d'abord, puis négatifs surveillés). */
export interface Prepared {
  trees: string[];
  index: Map<string, number>;
  /** Total minimal par arbre de R (palier voulu, ou seuil négatif interdit + 1). */
  need: number[];
  wanted: { skillId: string; treeId: string; nameFr: string; treeName: string; points: number }[];
  /** Joyaux autorisés (pas `jp_only`) ayant au moins un point positif dans un arbre de R. */
  decos: { deco: BuildDecoration; size: number; vec: number[] }[];
  /** fill[t][c] : points maximaux de l'arbre t dans un élément de c emplacements (effets secondaires ignorés). */
  fill: number[][];
  /** Pire effet négatif par emplacement de joyau sur l'arbre t (0 ou positif). */
  negPerSlot: number[];
  /** Meilleur gain de l'arbre t par emplacement de joyau (max fill[t][c] / c). */
  ratio: number[];
  /** Vrai si aucun joyau n'a de points positifs dans deux arbres de R : un emplacement ne sert alors qu'un arbre (borne par somme). */
  exclusive: boolean;
  resMin: { e: ResElement; min: number }[];
}

function treeName(data: BuildData, id: string) {
  return data.trees.get(id)?.nameFr ?? id;
}

export function prepare(data: BuildData, req: SearchRequest): Prepared {
  const trees: string[] = [];
  const index = new Map<string, number>();
  const need: number[] = [];
  const setNeed = (treeId: string, n: number) => {
    let i = index.get(treeId);
    if (i === undefined) {
      i = trees.length;
      trees.push(treeId);
      index.set(treeId, i);
      need.push(n);
    } else need[i] = Math.max(need[i], n);
  };
  const wanted: Prepared["wanted"] = [];
  const thresholdById = new Map<string, { treeId: string; points: number; nameFr: string }>();
  for (const t of data.trees.values()) for (const s of t.thresholds) thresholdById.set(s.skillId, { treeId: t.id, points: s.points, nameFr: s.nameFr });
  for (const id of req.wanted) {
    const s = thresholdById.get(id);
    if (!s || s.points <= 0 || s.treeId === data.torsoUpTreeId) continue;
    wanted.push({ skillId: id, treeId: s.treeId, nameFr: s.nameFr, treeName: treeName(data, s.treeId), points: s.points });
    setNeed(s.treeId, s.points);
  }
  if (req.noNegative) {
    for (const t of data.trees.values()) {
      const neg = t.thresholds.filter((s) => s.points < 0).map((s) => s.points);
      if (neg.length && t.id !== data.torsoUpTreeId) setNeed(t.id, Math.max(...neg) + 1);
    }
  } else {
    for (const id of req.forbidden) {
      const s = thresholdById.get(id);
      if (s && s.points < 0) setNeed(s.treeId, s.points + 1);
    }
  }
  const decos: Prepared["decos"] = [];
  for (const d of data.decorations.values()) {
    if (d.jpOnly || d.slots < 1 || d.slots > 3) continue;
    const vec = trees.map(() => 0);
    for (const s of d.skills) {
      const i = index.get(s.treeId);
      if (i !== undefined) vec[i] += s.points;
    }
    if (vec.some((v) => v > 0)) decos.push({ deco: d, size: d.slots, vec });
  }
  const fill = trees.map((_, t) => {
    const f = [0, 0, 0, 0];
    for (let c = 1; c <= 3; c++) {
      f[c] = f[c - 1];
      for (const d of decos) if (d.size <= c && d.vec[t] > 0) f[c] = Math.max(f[c], d.vec[t] + f[c - d.size]);
    }
    return f;
  });
  const negPerSlot = trees.map((_, t) => decos.reduce((m, d) => Math.max(m, d.vec[t] < 0 ? Math.ceil(-d.vec[t] / d.size) : 0), 0));
  const ratio = fill.map((f) => Math.max(f[1], f[2] / 2, f[3] / 3));
  const exclusive = decos.every((d) => d.vec.filter((v) => v > 0).length <= 1);
  const resMin = ELEMENTS.flatMap((e) => (req.minRes[e] === undefined ? [] : [{ e, min: req.minRes[e]! }]));
  return { trees, index, need, wanted, decos, fill, negPerSlot, ratio, exclusive, resMin };
}

/**
 * Emplacements de joyaux nécessaires au minimum pour combler les manques (`missing(t)` > 0) : somme des manques divisés par le
 * meilleur gain par emplacement quand les joyaux sont exclusifs (0 sinon) ; Infinity si un manque ne peut être comblé par aucun joyau.
 */
export function slotsNeeded(prep: Prepared, missing: (t: number) => number): number {
  let total = 0;
  for (let t = 0; t < prep.trees.length; t++) {
    const m = missing(t);
    if (m <= 0) continue;
    if (prep.ratio[t] === 0) return Infinity;
    if (prep.exclusive) total += m / prep.ratio[t];
  }
  return total;
}

// ---------------------------------------------------------------------------------------------------------------------
// Candidats par emplacement.

export interface Candidate {
  armor: BuildArmor;
  /** Points de la pièce sur R (vecteur nul pour une pièce Torse +, qui recopie le torse). */
  vec: number[];
  torsoUp: boolean;
  slots: number;
  /** Défense maximale (−∞ si inconnue). */
  def: number;
  /** Résistances dans l'ordre de ELEMENTS (−∞ si inconnue). */
  res: number[];
  forged: number;
}

const val = (v: number | null) => (v === null ? -Infinity : v);

function toCandidate(p: BuildArmor, prep: Prepared, data: BuildData, progress: ProgressMap): Candidate {
  const torsoUp = p.slot !== "Body" && data.torsoUpTreeId !== null && p.skills.some((s) => s.treeId === data.torsoUpTreeId && s.points > 0);
  const vec = prep.trees.map(() => 0);
  if (!torsoUp) {
    for (const s of p.skills) {
      const i = prep.index.get(s.treeId);
      if (i !== undefined) vec[i] += s.points;
    }
  }
  return {
    armor: p, vec, torsoUp, slots: Math.min(3, Math.max(0, p.slots)), def: val(p.maxDefense),
    res: ELEMENTS.map((e) => val(p.res[e])), forged: progress.get(p.id) === "forged" ? 1 : 0,
  };
}

/** Pièces qui passent les filtres de l'assembleur ; les résistances contraintes doivent être connues. */
export function filteredPool(input: SearchInput, prep: Prepared, slot: ArmorSlotId): Candidate[] {
  const r = input.request;
  const f = { hunter: r.hunter, gender: r.gender, rank: r.rank, forgedOnly: r.forgedOnly, showHidden: input.showHidden };
  const allowed = new Set(armorCandidates(input.data, slot, f, input.progress));
  // Ordre de la base (et non l'ordre alphabétique des sélecteurs) : départage stable des pièces équivalentes.
  return [...input.data.armor.values()]
    .filter((p) => allowed.has(p) && prep.resMin.every(({ e }) => p.res[e] !== null))
    .map((p) => toCandidate(p, prep, input.data, input.progress));
}

/** Éléments de résistance comparés par la dominance : ceux contraints, et celui du tri par résistance. */
function constrainedElements(req: SearchRequest, prep: Prepared): number[] {
  const set = new Set(prep.resMin.map(({ e }) => ELEMENTS.indexOf(e)));
  if (req.sort === "resistance") set.add(ELEMENTS.indexOf(req.sortElement));
  return [...set];
}

/**
 * a domine b : même nature (Torse + ou non), points voulus ≥, emplacements ≥, défense max ≥, résistances contraintes ≥,
 * forgée ≥ (tri « forgées »), et pas de point négatif supplémentaire dans un talent négatif surveillé (arbres de R après les voulus).
 */
export function dominates(a: Candidate, b: Candidate, nWanted: number, elements: readonly number[], forged: boolean): boolean {
  if (a.torsoUp !== b.torsoUp || a.slots < b.slots || a.def < b.def) return false;
  if (forged && a.forged < b.forged) return false;
  for (const e of elements) if (a.res[e] < b.res[e]) return false;
  for (let t = 0; t < a.vec.length; t++) {
    if (t < nWanted ? a.vec[t] < b.vec[t] : Math.min(a.vec[t], 0) < Math.min(b.vec[t], 0)) return false;
  }
  return true;
}

function bestBy(list: readonly Candidate[], score: (c: Candidate) => number): Candidate | null {
  let best: Candidate | null = null;
  for (const c of list) if (best === null || score(c) > score(best)) best = c;
  return best;
}

/**
 * Candidats d'un emplacement : pièces avec des points dans un talent voulu, pièces Torse +, et parmi les autres, pour chaque
 * nombre d'emplacements (0 à 3), la meilleure défense maximale (complétée par la meilleure pour le tri, pour chaque résistance
 * minimale et sans point négatif surveillé) ; puis on écarte les pièces dominées (à égalité, on garde la première dans l'ordre de la base).
 */
export function slotCandidates(input: SearchInput, prep: Prepared, slot: ArmorSlotId): Candidate[] {
  const req = input.request;
  const pool = filteredPool(input, prep, slot);
  const nWanted = prep.wanted.length;
  const kept = new Set<Candidate>();
  const others: Candidate[] = [];
  for (const c of pool) {
    const wantedPoints = c.vec.slice(0, nWanted).some((v) => v > 0);
    if (c.torsoUp || wantedPoints) kept.add(c);
    else others.push(c);
  }
  const watched = (c: Candidate) => c.vec.some((v, t) => t >= nWanted && v < 0);
  for (let s = 0; s <= 3; s++) {
    const group = others.filter((c) => c.slots === s);
    const picks = [bestBy(group, (c) => c.def)];
    if (req.sort === "resistance") picks.push(bestBy(group, (c) => c.res[ELEMENTS.indexOf(req.sortElement)]));
    if (req.sort === "forged") picks.push(bestBy(group, (c) => c.forged * 1e6 + c.def));
    for (const { e } of prep.resMin) picks.push(bestBy(group, (c) => c.res[ELEMENTS.indexOf(e)]));
    if (prep.trees.length > nWanted) picks.push(bestBy(group.filter((c) => !watched(c)), (c) => c.def));
    for (const p of picks) if (p) kept.add(p);
  }
  const list = pool.filter((c) => kept.has(c));
  const elements = constrainedElements(req, prep);
  const forged = req.sort === "forged";
  const dom = (a: Candidate, b: Candidate) => dominates(a, b, nWanted, elements, forged);
  return list.filter((b, j) => !list.some((a, i) => i !== j && dom(a, b) && (i < j || !dom(b, a))));
}

// ---------------------------------------------------------------------------------------------------------------------
// Joyaux : placement exact avec le moins de joyaux possible.

/** Emplacements libres d'une armure complète : éléments ordinaires (capacités 1 à 3) et torse (multiplié par 1 + nombre de Torse +). */
export interface Bins {
  /** Capacités des éléments ordinaires, avec leur emplacement d'équipement. */
  normal: { slot: GearSlot; cap: number }[];
  /** Torse traité à part quand des pièces Torse + le recopient (mult > 1) ; null sinon (le torse est alors un élément ordinaire). */
  body: { cap: number; mult: number } | null;
}

interface Item { d: number; size: number; body: boolean; gain: number[] }
export interface JewelPlan { count: number; normal: string[]; body: string[] }

/** Le multi-ensemble de tailles (n1, n2, n3) tient-il dans des éléments de capacités (b1, b2, b3) ? Un joyau de taille N occupe N emplacements d'un même élément. */
export function fitsSizes(n: readonly number[], b: readonly number[]): boolean {
  return n[3] <= b[3] && n[2] <= b[2] + b[3] - n[3] && n[1] + 2 * n[2] + 3 * n[3] <= b[1] + 2 * b[2] + 3 * b[3];
}

/**
 * Plus petit ensemble de joyaux qui amène chaque arbre de R à son besoin (`deficit[t] ≤ 0` partout), ou null.
 * Approfondissement itératif sur le nombre de joyaux k ; à k fixé, parcours des multi-ensembles de joyaux dans un ordre fixe,
 * élagué par la place (formule `fitsSizes`, place du torse) et, pour chaque arbre en manque, par le gain maximal encore possible
 * (joyaux restants × meilleur gain par joyau des joyaux suivants, et place restante × meilleur gain par emplacement).
 */
export function solveJewels(prep: Prepared, deficit: readonly number[], bins: Bins): JewelPlan | null {
  const T = prep.trees.length;
  const b = [0, 0, 0, 0];
  for (const x of bins.normal) b[x.cap]++;
  const normalCap = b[1] + 2 * b[2] + 3 * b[3];
  const bodyCap = bins.body?.cap ?? 0;
  const mult = bins.body?.mult ?? 1;
  const totalCap = normalCap + bodyCap;
  // Arbres « à risque » : en manque, ou dont la marge peut être mangée par les effets négatifs des joyaux.
  const atRisk = deficit.map((d, t) => d > 0 || -d < totalCap * prep.negPerSlot[t]);
  if (!deficit.some((d) => d > 0)) return { count: 0, normal: [], body: [] };
  const items: Item[] = [];
  prep.decos.forEach((x, d) => {
    if (!x.vec.some((v, t) => v > 0 && atRisk[t])) return;
    if (x.size <= 3 && b[3] + (x.size <= 2 ? b[2] : 0) + (x.size === 1 ? b[1] : 0) > 0) items.push({ d, size: x.size, body: false, gain: x.vec });
    if (bins.body && x.size <= bodyCap) items.push({ d, size: x.size, body: true, gain: x.vec.map((v) => v * mult) });
  });
  // Gros joyaux d'abord : les solutions courtes sont trouvées plus tôt.
  items.sort((p, q) => q.size - p.size || p.d - q.d || Number(p.body) - Number(q.body));
  const n = items.length;
  // Suffixes : meilleur gain par joyau et par emplacement pour chaque arbre, parmi les items j…n-1.
  const perJewel: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(T).fill(0));
  const perSlot: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(T).fill(0));
  for (let j = n - 1; j >= 0; j--) {
    for (let t = 0; t < T; t++) {
      const g = Math.max(0, items[j].gain[t]);
      perJewel[j][t] = Math.max(perJewel[j + 1][t], g);
      perSlot[j][t] = Math.max(perSlot[j + 1][t], g / items[j].size);
    }
  }
  const cur = [...deficit];
  const cnt = [0, 0, 0, 0];
  let bodyUsed = 0;
  const chosen: number[] = [];
  const lowerBound = (j: number) => {
    let lb = 0;
    for (let t = 0; t < T; t++) {
      if (cur[t] <= 0) continue;
      if (perJewel[j][t] === 0) return Infinity;
      lb = Math.max(lb, Math.ceil(cur[t] / perJewel[j][t]));
    }
    return lb;
  };
  const dfs = (j: number, left: number): boolean => {
    if (!cur.some((d) => d > 0)) return true;
    if (left === 0 || lowerBound(j) > left) return false;
    const room = normalCap - (cnt[1] + 2 * cnt[2] + 3 * cnt[3]) + (bodyCap - bodyUsed) * mult;
    let slotsNeed = 0;
    for (let t = 0; t < T; t++) {
      if (cur[t] <= 0) continue;
      if (cur[t] > room * perSlot[j][t] + 1e-9) return false;
      if (prep.exclusive) slotsNeed += cur[t] / perSlot[j][t];
    }
    if (slotsNeed > room + 1e-9) return false;
    for (let i = j; i < n; i++) {
      const it = items[i];
      if (it.body) {
        if (bodyUsed + it.size > bodyCap) continue;
        bodyUsed += it.size;
      } else {
        cnt[it.size]++;
        if (!fitsSizes(cnt, b)) {
          cnt[it.size]--;
          continue;
        }
      }
      for (let t = 0; t < T; t++) cur[t] -= it.gain[t];
      chosen.push(i);
      if (dfs(i, left - 1)) return true;
      chosen.pop();
      for (let t = 0; t < T; t++) cur[t] += it.gain[t];
      if (it.body) bodyUsed -= it.size;
      else cnt[it.size]--;
    }
    return false;
  };
  const start = lowerBound(0);
  if (start === Infinity) return null;
  for (let k = Math.max(1, start); k <= totalCap; k++) {
    if (dfs(0, k)) {
      const normal: string[] = [];
      const body: string[] = [];
      for (const i of chosen) (items[i].body ? body : normal).push(prep.decos[items[i].d].deco.id);
      return { count: chosen.length, normal, body };
    }
  }
  return null;
}

/** Répartit les joyaux ordinaires dans les éléments (taille 3, puis 2, puis 1 ; chacun dans l'élément le plus juste). */
export function packJewels(plan: JewelPlan, bins: Bins, bodySlot: GearSlot, data: BuildData): Record<GearSlot, string[]> {
  const out = emptyJewels();
  const free = bins.normal.map((x) => ({ slot: x.slot, free: x.cap }));
  const sized = [...plan.normal].sort((a, b) => (data.decorations.get(b)?.slots ?? 0) - (data.decorations.get(a)?.slots ?? 0));
  for (const id of sized) {
    const size = data.decorations.get(id)?.slots ?? 1;
    const target = [...free].filter((x) => x.free >= size).sort((p, q) => p.free - q.free)[0];
    if (!target) throw new Error(`Placement des joyaux impossible (${id})`);
    target.free -= size;
    out[target.slot].push(id);
  }
  out[bodySlot].push(...plan.body);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Classement.

const desc = (x: number, y: number) => (x === y ? 0 : y > x ? 1 : -1);
const num = (v: number | null) => (v === null ? -Infinity : v);

/** Tri choisi, puis défense maximale, puis moins de joyaux, puis identifiants des pièces. */
export function compareResults(a: SearchResult, b: SearchResult, sort: SearchSort, element: ResElement): number {
  let c = 0;
  if (sort === "jewels") c = a.jewelCount - b.jewelCount;
  else if (sort === "resistance") c = desc(num(a.result.res[element]), num(b.result.res[element]));
  else if (sort === "forged") c = b.forgedCount - a.forgedCount;
  return c
    || desc(num(a.result.defense.max), num(b.result.defense.max))
    || a.jewelCount - b.jewelCount
    || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

/** La demande est-elle satisfaite par ce résultat de l'assembleur ? */
export function satisfies(r: BuildResult, prep: Prepared, req: SearchRequest): boolean {
  const total = (treeId: string) => r.trees.find((t) => t.treeId === treeId)?.total ?? 0;
  if (prep.trees.some((treeId, i) => total(treeId) < prep.need[i])) return false;
  if (req.noNegative && r.active.some((s) => s.negative)) return false;
  return prep.resMin.every(({ e, min }) => r.res[e] !== null && r.res[e]! >= min);
}
```

- [ ] **Step 4 : vérifier**

Run : `npx vitest run tests/unit/buildSearch.test.ts` → PASS (11 tests) ; `npm run typecheck` → aucune erreur.

- [ ] **Step 5 : commit**

```bash
git add app/src/domain/buildSearch.ts app/tests/unit/buildSearch.test.ts
git commit -m "feat(domain): recherche de builds, candidats, dominance et placement exact des joyaux

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Moteur, partie 2 — parcours, bornes, classement des 50, temps et annulation, diagnostic, contrôle

**Files:**
- Modify: `app/src/domain/buildSearch.ts` (import, ajout en fin de fichier)
- Modify: `app/tests/unit/buildSearch.test.ts` (imports, recherche exhaustive de référence, nouveaux tests)

**Interfaces:**
- Consumes: tout ce que produit la Task 1 ; `ARMOR_SLOTS`, `computeBuild`, `ELEMENT_LABELS`, `newBuild`, `signed`, type `Build` (`build.ts`).
- Produces:

```ts
export function diagnose(input: SearchInput, prep: Prepared): DiagnosisLine[];
export function searchBuilds(input: SearchInput, opts?: SearchOptions): SearchOutcome;
```

Textes du diagnostic : « Attaque +3 (Attaque 20) impossible avec ces filtres : au mieux 15 points. », « Résistance Feu +10 impossible avec ces filtres : au mieux +6. », « … : aucune armure complète. », et la ligne « Chaque talent et chaque résistance est atteignable seul, mais aucune combinaison ne réunit toute la demande avec ces filtres. » (variante « (talents négatifs compris) » si des talents négatifs sont surveillés). `searchBuilds` sans talent voulu : statut `complete`, aucun résultat, pas de diagnostic (le formulaire empêche ce cas). `stats.leaves` (armures complètes examinées) mesure l'élagage.

- [ ] **Step 1 : tests**

Dans `app/tests/unit/buildSearch.test.ts`, remplacer le bloc d'imports (de `import { describe, expect, it } from "vitest";` jusqu'à `import type { ProgressMap } …`) par :

```ts
import { describe, expect, it } from "vitest";
import {
  ARMOR_SLOTS, computeBuild, emptyJewels, isTorsoUp, newBuild, skillTotals,
  type ArmorSlotId, type Build, type BuildArmor, type BuildData, type BuildDecoration, type BuildWeapon, type GearSlot,
  type SkillPoints, type SkillTree, type Talisman,
} from "../../src/domain/build";
import {
  compareResults, diagnose, dominates, filteredPool, fitsSizes, packJewels, prepare, satisfies, searchBuilds, SEARCH_ORDER, slotCandidates,
  solveJewels, type Candidate, type SearchInput, type SearchRequest, type SearchResult,
} from "../../src/domain/buildSearch";
import type { ProgressMap } from "../../src/domain/forgeTypes";
```

Juste avant la ligne `// --- Tests ---…`, insérer l'aide `summary` et la recherche exhaustive de référence (toutes les armures des listes données ; pour chacune, toutes les répartitions de joyaux élément par élément ; le moins de joyaux ; contrôle par `computeBuild`) :

```ts
const summary = (r: SearchResult) => `${r.key} j${r.jewelCount} d${r.result.defense.max}`;

// --- Recherche exhaustive de référence ------------------------------------------------------------------------------
// Toutes les armures complètes des listes données ; pour chacune, toutes les répartitions de joyaux élément par élément
// (joyaux utiles seulement : points positifs dans un arbre surveillé) ; on garde le moins de joyaux, puis on vérifie avec computeBuild.
function fillings(cap: number, decos: BuildDecoration[], from = 0): string[][] {
  const out: string[][] = [[]];
  for (let i = from; i < decos.length; i++) {
    if (decos[i].slots > cap) continue;
    for (const rest of fillings(cap - decos[i].slots, decos, i)) out.push([decos[i].id, ...rest]);
  }
  return out;
}
const satisfiesRes = (r: ReturnType<typeof computeBuild>, req: SearchRequest) =>
  Object.entries(req.minRes).every(([e, min]) => { const v = r.res[e as keyof typeof r.res]; return v !== null && v >= min!; });
function bruteForce(inp: SearchInput, pools: Record<ArmorSlotId, BuildArmor[]>): SearchResult[] {
  const prep = prepare(inp.data, inp.request);
  const useful = [...inp.data.decorations.values()].filter((d) => !d.jpOnly && d.skills.some((s) => prep.index.has(s.treeId) && s.points > 0));
  const talisman = inp.talismans.find((t) => t.id === inp.request.talismanId) ?? null;
  const weaponSlots = inp.request.weaponId ? (inp.data.weapons.get(inp.request.weaponId)?.slots ?? 0) : 0;
  const out: SearchResult[] = [];
  const combo = (i: number, armor: Partial<Record<ArmorSlotId, string>>) => {
    if (i === ARMOR_SLOTS.length) {
      const base: Build = {
        ...newBuild("x", inp.request.hunter, inp.request.gender, "x"), weaponId: inp.request.weaponId, talismanId: talisman?.id ?? null,
        armor: armor as Record<ArmorSlotId, string>,
      };
      const elements: GearSlot[] = ["weapon", ...ARMOR_SLOTS, "talisman"];
      const caps = elements.map((g) => (g === "weapon" ? weaponSlots : g === "talisman" ? (talisman?.slots ?? 0) : inp.data.armor.get(armor[g]!)!.slots));
      if (!satisfiesRes(computeBuild(base, inp.data, inp.talismans), inp.request)) return;
      // Totaux sans joyaux, puis chaque joyau compté une fois (une fois de plus par pièce Torse + s'il est dans le torse).
      const start = skillTotals(base, inp.data, inp.talismans);
      const copies = 1 + ARMOR_SLOTS.filter((s) => isTorsoUp(base, s, inp.data)).length;
      const choices = caps.map((c, k) => fillings(c, useful).map((f) => ({
        f, gain: prep.trees.map((t) => f.reduce((n, id) => n + (inp.data.decorations.get(id)!.skills.find((s) => s.treeId === t)?.points ?? 0), 0)
          * (elements[k] === "Body" ? copies : 1)),
      })));
      let best: Record<GearSlot, string[]> | null = null;
      let bestCount = Infinity;
      const totals = prep.trees.map((t) => start.get(t) ?? 0);
      const pick = (k: number, jewels: Record<GearSlot, string[]>, count: number) => {
        if (count >= bestCount) return;
        if (k === elements.length) {
          if (totals.every((v, i) => v >= prep.need[i])) {
            best = jewels;
            bestCount = count;
          }
          return;
        }
        for (const { f, gain } of choices[k]) {
          gain.forEach((g, i) => (totals[i] += g));
          pick(k + 1, { ...jewels, [elements[k]]: f }, count + f.length);
          gain.forEach((g, i) => (totals[i] -= g));
        }
      };
      pick(0, emptyJewels(), 0);
      if (best) {
        const b: Build = { ...base, jewels: best };
        expect(satisfies(computeBuild(b, inp.data, inp.talismans), prep, inp.request)).toBe(true);
        out.push({
          key: ARMOR_SLOTS.map((s) => armor[s]).join("|"), armor: b.armor as Record<ArmorSlotId, string>, jewels: b.jewels,
          jewelCount: bestCount, forgedCount: ARMOR_SLOTS.filter((s) => inp.progress.get(armor[s]!) === "forged").length,
          result: computeBuild(b, inp.data, inp.talismans),
        });
      }
      return;
    }
    for (const p of pools[ARMOR_SLOTS[i]]) combo(i + 1, { ...armor, [ARMOR_SLOTS[i]]: p.id });
  };
  combo(0, {});
  return out.sort((a, b) => compareResults(a, b, inp.request.sort, inp.request.sortElement)).slice(0, 50);
}
const candidatePools = (inp: SearchInput) => {
  const prep = prepare(inp.data, inp.request);
  return Object.fromEntries(ARMOR_SLOTS.map((s) => [s, slotCandidates(inp, prep, s).map((c) => c.armor)])) as Record<ArmorSlotId, BuildArmor[]>;
};
```

Ajouter en fin de fichier :

```ts
describe("recherche", () => {
  it("mêmes résultats qu'une recherche exhaustive sur les candidats, avec élagage", () => {
    for (const r of [
      {}, { noNegative: true }, { sort: "jewels" as const }, { sort: "resistance" as const, sortElement: "fire" as const },
      { minRes: { fire: 3 } }, { wanted: ["s:atk2", "s:exp1"] }, { talismanId: "tal" }, { weaponId: null },
    ]) {
      const inp = input(r);
      const out = searchBuilds(inp);
      expect(out.status).toBe("complete");
      expect(out.rejected).toBe(0);
      expect(out.results.map(summary)).toEqual(bruteForce(inp, candidatePools(inp)).map(summary));
      const pools = candidatePools(inp);
      expect(out.stats.leaves).toBeLessThan(ARMOR_SLOTS.reduce((n, s) => n * pools[s].length, 1));
    }
  });

  it("la réduction des candidats garde le meilleur build (exhaustif sur toutes les pièces filtrées)", () => {
    const inp = input();
    const all = Object.fromEntries(ARMOR_SLOTS.map((s) => [s, ARMOR.filter((a) => a.slot === s && !a.jpOnly && a.hunterType !== "Gunner")])) as Record<ArmorSlotId, BuildArmor[]>;
    const full = bruteForce(inp, all);
    const out = searchBuilds(inp);
    expect(out.results.length).toBeGreaterThan(0);
    expect(summary(out.results[0])).toBe(summary(full[0]));
  });

  it("Torse + : une pièce Torse + recopie le torse, joyaux du torse compris", () => {
    const out = searchBuilds(input());
    const tu = out.results.find((r) => r.armor.Arms === "r2" && r.armor.Waist === "w2")!;
    expect(tu).toBeDefined();
    const b: Build = { ...newBuild("x", "Blade", "Male", "x"), weaponId: "wp1", armor: tu.armor, jewels: tu.jewels };
    const atk = skillTotals(b, DATA, [TAL]).get("t:atk")!;
    expect(atk).toBeGreaterThanOrEqual(20);
    expect(tu.result.trees.find((t) => t.treeId === "t:atk")!.total).toBe(atk);
  });

  it("résistances minimales et talents négatifs : chaque résultat vérifie la demande avec computeBuild", () => {
    for (const r of [{ minRes: { fire: 3 } }, { noNegative: true }, { forbidden: ["s:def-1"] }]) {
      const inp = input(r);
      const prep = prepare(DATA, inp.request);
      const out = searchBuilds(inp);
      expect(out.results.length).toBeGreaterThan(0);
      for (const x of out.results) {
        const b: Build = { ...newBuild("x", "Blade", "Male", "x"), weaponId: "wp1", armor: x.armor, jewels: x.jewels };
        expect(satisfies(computeBuild(b, DATA, [TAL]), prep, inp.request)).toBe(true);
      }
    }
    // Contrôle : un build qui n'atteint pas le palier est refusé.
    const prep = prepare(DATA, REQ);
    const weak: Build = { ...newBuild("x", "Blade", "Male", "x"), armor: { Head: "h3", Body: "b3", Arms: "r3", Waist: "w3", Legs: "l3" } };
    expect(satisfies(computeBuild(weak, DATA, []), prep, REQ)).toBe(false);
  });

  it("limite : les N meilleurs, dans l'ordre", () => {
    const full = searchBuilds(input());
    const top = searchBuilds(input(), { limit: 3 });
    expect(top.results.map(summary)).toEqual(full.results.slice(0, 3).map(summary));
  });

  it("limite de 50 résultats", () => {
    // Base élargie : 8 pièces équivalentes par emplacement (ids différents, défenses différentes) → bien plus de 50 armures valides.
    const many = new Map(DATA.armor);
    for (const s of ARMOR_SLOTS) {
      for (let i = 0; i < 8; i++) many.set(`${s}-x${i}`, piece(`${s}-x${i}`, s, 40 + i, 0, [sp("t:atk", 5 + i)]));
    }
    const out = searchBuilds({ ...input(), data: { ...DATA, armor: many } });
    expect(out.results).toHaveLength(50);
  });

  it("progression, annulation, arrêt au bout du temps imparti : résultats partiels", () => {
    const seen: number[] = [];
    const done = searchBuilds(input(), { onProgress: (p) => seen.push(p.ratio), progressEveryMs: 0, checkEvery: 1 });
    expect(seen[seen.length - 1]).toBe(1);
    let calls = 0;
    const cancelled = searchBuilds(input(), { checkEvery: 1, shouldStop: () => ++calls > 20 });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.results.length).toBeLessThanOrEqual(done.results.length);
    expect(cancelled.diagnosis).toBeNull();
    let clock = 0;
    const timeout = searchBuilds(input(), { checkEvery: 1, timeLimitMs: 60_000, now: () => (clock += 1000) });
    expect(timeout.status).toBe("timeout");
    expect(timeout.diagnosis).toBeNull();
  });
});

describe("diagnostic sans résultat", () => {
  it("talent voulu : maximum atteignable seul avec ces filtres", () => {
    // Seulement les pièces forgées : b2 (Attaque 3 + 2 emplacements → 6), h3 (3), r3 (0), w3 (1), l3 (5) ; ni arme ni talisman : 15.
    const forged: ProgressMap = new Map(["b2", "h3", "r3", "w3", "l3"].map((id) => [id, "forged"]));
    const out = searchBuilds(input({ forgedOnly: true, weaponId: null }, { progress: forged }));
    expect(out.results).toEqual([]);
    expect(out.diagnosis).toEqual([{
      kind: "skill", id: "s:atk3", wanted: 20, best: 15, text: "Attaque +3 (Attaque 20) impossible avec ces filtres : au mieux 15 points.",
    }]);
  });

  it("résistance minimale : maximum atteignable seul", () => {
    // Feu : r4 (+4) et l1 (+2), 0 ailleurs.
    const out = searchBuilds(input({ minRes: { fire: 10 } }));
    expect(out.diagnosis).toEqual([{
      kind: "resistance", id: "fire", wanted: 10, best: 6, text: "Résistance Feu +10 impossible avec ces filtres : au mieux +6.",
    }]);
  });

  it("chaque contrainte atteignable seule mais pas ensemble ; aucune armure complète", () => {
    const inp = input({ minRes: { fire: 5 }, wanted: ["s:atk3", "s:exp1"], talismanId: null, weaponId: null });
    expect(searchBuilds(inp).diagnosis).toEqual([{
      kind: "combination", id: "combination", wanted: null, best: null,
      text: "Chaque talent et chaque résistance est atteignable seul, mais aucune combinaison ne réunit toute la demande avec ces filtres.",
    }]);
    const empty = input({ rank: "LR" });
    expect(diagnose(empty, prepare(DATA, empty.request))[0].text).toBe("Attaque +3 (Attaque 20) impossible avec ces filtres : aucune armure complète.");
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run : `npx vitest run tests/unit/buildSearch.test.ts`
Expected : FAIL (`diagnose` et `searchBuilds` absents de `buildSearch.ts`).

- [ ] **Step 3 : implémentation**

Dans `app/src/domain/buildSearch.ts`, remplacer l'import de `./build` par :

```ts
import {
  ARMOR_SLOTS, armorCandidates, computeBuild, ELEMENT_LABELS, ELEMENTS, emptyJewels, newBuild, signed,
  type ArmorSlotId, type Build, type BuildArmor, type BuildData, type BuildDecoration, type BuildResult, type Gender, type GearSlot,
  type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "./build";
```

et ajouter en fin de fichier :

```ts
// ---------------------------------------------------------------------------------------------------------------------
// Diagnostic sans résultat.

const pts = (n: number) => `${n} point${Math.abs(n) > 1 ? "s" : ""}`;

/** Maximum atteignable seul par talent voulu et par résistance minimale, avec les filtres (pièces filtrées, arme, talisman, joyaux). */
export function diagnose(input: SearchInput, prep: Prepared): DiagnosisLine[] {
  const req = input.request;
  const pools = Object.fromEntries(ARMOR_SLOTS.map((s) => [s, filteredPool(input, prep, s)])) as Record<ArmorSlotId, Candidate[]>;
  const complete = ARMOR_SLOTS.every((s) => pools[s].length > 0);
  const fixed = fixedPart(input, prep);
  const lines: DiagnosisLine[] = [];
  for (const w of prep.wanted) {
    const t = prep.index.get(w.treeId)!;
    const f = prep.fill[t];
    let best: number | null = null;
    for (const body of complete ? pools.Body : []) {
      const bodyBest = body.vec[t] + f[body.slots];
      let sum = bodyBest + fixed.best[t];
      for (const s of SEARCH_ORDER.slice(1)) sum += Math.max(...pools[s].map((c) => (c.torsoUp ? bodyBest : c.vec[t]) + f[c.slots]));
      best = best === null ? sum : Math.max(best, sum);
    }
    if (best === null || best < w.points) {
      lines.push({
        kind: "skill", id: w.skillId, wanted: w.points, best,
        text: best === null
          ? `${w.nameFr} (${w.treeName} ${w.points}) impossible avec ces filtres : aucune armure complète.`
          : `${w.nameFr} (${w.treeName} ${w.points}) impossible avec ces filtres : au mieux ${pts(best)}.`,
      });
    }
  }
  for (const { e, min } of prep.resMin) {
    const i = ELEMENTS.indexOf(e);
    const per = ARMOR_SLOTS.map((s) => (pools[s].length ? Math.max(...pools[s].map((c) => c.res[i])) : -Infinity));
    const sum = per.reduce((a, v) => a + v, 0);
    const best = Number.isFinite(sum) ? sum : null;
    if (best === null || best < min) {
      lines.push({
        kind: "resistance", id: e, wanted: min, best,
        text: best === null
          ? `Résistance ${ELEMENT_LABELS[e]} ${signed(min)} impossible avec ces filtres : aucune armure complète.`
          : `Résistance ${ELEMENT_LABELS[e]} ${signed(min)} impossible avec ces filtres : au mieux ${signed(best)}.`,
      });
    }
  }
  if (lines.length === 0) {
    lines.push({
      kind: "combination", id: "combination", wanted: null, best: null,
      text: req.noNegative || req.forbidden.length
        ? "Chaque talent et chaque résistance est atteignable seul, mais aucune combinaison ne réunit toute la demande (talents négatifs compris) avec ces filtres."
        : "Chaque talent et chaque résistance est atteignable seul, mais aucune combinaison ne réunit toute la demande avec ces filtres.",
    });
  }
  return lines;
}

// ---------------------------------------------------------------------------------------------------------------------
// Parcours.

interface Fixed { base: number[]; best: number[]; weaponSlots: number; talisman: Talisman | null; slots: number }

/** Points fixes (talisman) et borne des emplacements de l'arme et du talisman. */
function fixedPart(input: SearchInput, prep: Prepared): Fixed {
  const { data, request: req } = input;
  const weapon = req.weaponId ? data.weapons.get(req.weaponId) : undefined;
  const talisman = req.talismanId ? (input.talismans.find((t) => t.id === req.talismanId) ?? null) : null;
  const weaponSlots = Math.min(3, weapon?.slots ?? 0);
  const base = prep.trees.map(() => 0);
  for (const s of talisman ? [talisman.skill1, ...(talisman.skill2 ? [talisman.skill2] : [])] : []) {
    const i = prep.index.get(s.treeId);
    if (i !== undefined) base[i] += s.points;
  }
  const tSlots = Math.min(3, talisman?.slots ?? 0);
  const best = base.map((v, t) => v + prep.fill[t][weaponSlots] + prep.fill[t][tSlots]);
  return { base, best, weaponSlots, talisman, slots: weaponSlots + tSlots };
}

export function searchBuilds(input: SearchInput, opts: SearchOptions = {}): SearchOutcome {
  const now = opts.now ?? (() => Date.now());
  const started = now();
  const timeLimit = opts.timeLimitMs ?? TIME_LIMIT_MS;
  const limit = opts.limit ?? RESULT_LIMIT;
  const everyMs = opts.progressEveryMs ?? 250;
  const checkEvery = opts.checkEvery ?? 16;
  const { data, request: req } = input;
  const prep = prepare(data, req);
  const T = prep.trees.length;
  const results: SearchResult[] = [];
  let rejected = 0;
  if (prep.wanted.length === 0) return { status: "complete", results, rejected, diagnosis: null, elapsedMs: now() - started, stats: { nodes: 0, leaves: 0 } };

  const fixed = fixedPart(input, prep);
  const cands = SEARCH_ORDER.map((s) => slotCandidates(input, prep, s));
  // Les pièces prometteuses d'abord (défense, puis points voulus), pour remplir vite le classement et élaguer davantage.
  for (const list of cands) list.sort((a, b) => desc(a.def, b.def) || b.vec.slice(0, prep.wanted.length).reduce((x, y) => x + y, 0) - a.vec.slice(0, prep.wanted.length).reduce((x, y) => x + y, 0));
  const sortE = ELEMENTS.indexOf(req.sortElement);
  const resIdx = prep.resMin.map(({ e }) => ELEMENTS.indexOf(e));
  const primary = (c: Candidate) => (req.sort === "defense" ? c.def : req.sort === "resistance" ? c.res[sortE] : req.sort === "forged" ? c.forged : 0);
  const primaryOf = (r: SearchResult) =>
    req.sort === "defense" ? num(r.result.defense.max) : req.sort === "resistance" ? num(r.result.res[req.sortElement]) : req.sort === "forged" ? r.forgedCount : 0;
  // Suffixes (profondeur d → fin) indépendants du torse : clé de tri et résistances.
  const sufPrimary = new Array<number>(6).fill(0);
  const sufRes = Array.from({ length: 6 }, () => new Array<number>(resIdx.length).fill(0));
  for (let d = 4; d >= 0; d--) {
    sufPrimary[d] = sufPrimary[d + 1] + Math.max(-Infinity, ...cands[d].map(primary));
    resIdx.forEach((e, k) => {
      sufRes[d][k] = sufRes[d + 1][k] + Math.max(-Infinity, ...cands[d].map((c) => c.res[e]));
    });
  }

  let status: SearchStatus = "complete";
  let nodes = 0;
  let leaves = 0;
  let lastProgress = started;
  let ratio = 0;
  const memo = new Map<string, JewelPlan | null>();
  const chosen: Candidate[] = [];
  const acc = new Array<number>(T).fill(0);
  const resAcc = new Array<number>(resIdx.length).fill(0);
  let primaryAcc = 0;
  let sufPts: number[][] = [];
  const pureAcc = new Array<number>(T).fill(0);
  let slotAcc = 0;
  let sufPure: number[][] = [];
  let sufSlots: number[] = [];

  const stop = (): boolean => {
    if (status !== "complete") return true;
    if (++nodes % checkEvery !== 0) return false;
    const t = now();
    if (opts.shouldStop?.()) status = "cancelled";
    else if (t - started >= timeLimit) status = "timeout";
    else if (opts.onProgress && t - lastProgress >= everyMs) {
      lastProgress = t;
      opts.onProgress({ ratio, found: results.length, elapsedMs: t - started }, results);
    }
    return status !== "complete";
  };

  const pruneBySort = (ub: number) => results.length >= limit && req.sort !== "jewels" && ub < primaryOf(results[results.length - 1]);

  const leaf = () => {
    leaves++;
    const body = chosen[0];
    const tuCount = chosen.filter((c) => c.torsoUp).length;
    const deficit = prep.need.map((n, t) => n - fixed.base[t] - body.vec[t] * (1 + tuCount)
      - chosen.slice(1).reduce((s, c) => s + c.vec[t], 0));
    for (let k = 0; k < resIdx.length; k++) {
      if (chosen.reduce((s, c) => s + c.res[resIdx[k]], 0) < prep.resMin[k].min) return;
    }
    const normal: Bins["normal"] = [];
    if (fixed.weaponSlots) normal.push({ slot: "weapon", cap: fixed.weaponSlots });
    chosen.forEach((c, d) => {
      if (c.slots && (d > 0 || tuCount === 0)) normal.push({ slot: SEARCH_ORDER[d], cap: c.slots });
    });
    const tSlots = Math.min(3, fixed.talisman?.slots ?? 0);
    if (tSlots) normal.push({ slot: "talisman", cap: tSlots });
    const bins: Bins = { normal, body: tuCount > 0 && body.slots > 0 ? { cap: body.slots, mult: 1 + tuCount } : null };
    const caps = [0, 0, 0, 0];
    for (const x of normal) caps[x.cap]++;
    const totalCap = caps[1] + 2 * caps[2] + 3 * caps[3] + (bins.body?.cap ?? 0);
    if (slotsNeeded(prep, (t) => deficit[t]) > caps[1] + 2 * caps[2] + 3 * caps[3] + (bins.body ? bins.body.cap * bins.body.mult : 0) + 1e-9) return;
    const key = `${caps.join(",")}|${bins.body ? `${bins.body.cap}x${bins.body.mult}` : "-"}|${deficit
      .map((v, t) => Math.max(v, -totalCap * prep.negPerSlot[t])).join(",")}`;
    let plan = memo.get(key);
    if (plan === undefined) {
      plan = solveJewels(prep, deficit, bins);
      if (memo.size > 200_000) memo.clear();
      memo.set(key, plan);
    }
    if (plan === null) return;
    const armor = Object.fromEntries(SEARCH_ORDER.map((s, d) => [s, chosen[d].armor.id])) as Record<ArmorSlotId, string>;
    const jewels = packJewels(plan, bins, "Body", data);
    const build: Build = {
      ...newBuild("Recherche", req.hunter, req.gender, "search"), weaponId: req.weaponId, talismanId: fixed.talisman?.id ?? null,
      armor, jewels,
    };
    const result = computeBuild(build, data, input.talismans);
    const r: SearchResult = {
      key: ARMOR_SLOTS.map((s) => armor[s]).join("|"), armor, jewels, jewelCount: plan.count,
      forgedCount: chosen.reduce((s, c) => s + c.forged, 0), result,
    };
    if (results.length >= limit && compareResults(r, results[results.length - 1], req.sort, req.sortElement) >= 0) return;
    if (!satisfies(result, prep, req)) {
      rejected++;
      return;
    }
    let lo = 0;
    let hi = results.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (compareResults(results[mid], r, req.sort, req.sortElement) <= 0) lo = mid + 1;
      else hi = mid;
    }
    results.splice(lo, 0, r);
    if (results.length > limit) results.pop();
  };

  const visit = (d: number) => {
    if (d === 5) {
      leaf();
      return;
    }
    const list = cands[d];
    for (let i = 0; i < list.length; i++) {
      if (stop()) return;
      if (d === 0) ratio = i / list.length;
      else if (d === 1) ratio = (cands[0].indexOf(chosen[0]) + i / list.length) / cands[0].length;
      const c = list[i];
      if (d === 0) {
        // Torse choisi : bornes des pièces restantes (une pièce Torse + vaut le torse, joyaux du torse compris, plus ses propres joyaux).
        const bodyBest = c.vec.map((v, t) => v + prep.fill[t][c.slots]);
        sufPts = Array.from({ length: 6 }, () => new Array<number>(T).fill(0));
        sufPure = Array.from({ length: 6 }, () => new Array<number>(T).fill(0));
        sufSlots = new Array<number>(6).fill(0);
        for (let k = 4; k >= 1; k--) {
          for (let t = 0; t < T; t++) {
            let m = -Infinity;
            let p = -Infinity;
            for (const x of cands[k]) {
              m = Math.max(m, (x.torsoUp ? bodyBest[t] : x.vec[t]) + prep.fill[t][x.slots]);
              p = Math.max(p, x.torsoUp ? c.vec[t] : x.vec[t]);
            }
            sufPts[k][t] = sufPts[k + 1][t] + m;
            sufPure[k][t] = sufPure[k + 1][t] + p;
          }
          sufSlots[k] = sufSlots[k + 1] + Math.max(-Infinity, ...cands[k].map((x) => x.slots + (x.torsoUp ? c.slots : 0)));
        }
      }
      const body = d === 0 ? c : chosen[0];
      const gain = c.vec.map((v, t) => (c.torsoUp ? body.vec[t] + prep.fill[t][body.slots] : v) + prep.fill[t][c.slots]);
      const pure = c.torsoUp ? body.vec : c.vec;
      const slots = c.slots + (c.torsoUp ? body.slots : 0);
      let ok = true;
      for (let t = 0; t < T && ok; t++) if (fixed.best[t] + acc[t] + gain[t] + sufPts[d + 1][t] < prep.need[t]) ok = false;
      for (let k = 0; k < resIdx.length && ok; k++) if (resAcc[k] + c.res[resIdx[k]] + sufRes[d + 1][k] < prep.resMin[k].min) ok = false;
      // Borne combinée : les emplacements (arme, talisman, pièces, torse recopié) ne suffisent pas à combler tous les manques.
      if (ok) {
        const missing = (t: number) => prep.need[t] - fixed.base[t] - pureAcc[t] - pure[t] - sufPure[d + 1][t];
        if (slotsNeeded(prep, missing) > fixed.slots + slotAcc + slots + sufSlots[d + 1] + 1e-9) ok = false;
      }
      if (!ok || pruneBySort(primaryAcc + primary(c) + sufPrimary[d + 1])) continue;
      chosen.push(c);
      for (let t = 0; t < T; t++) {
        acc[t] += gain[t];
        pureAcc[t] += pure[t];
      }
      for (let k = 0; k < resIdx.length; k++) resAcc[k] += c.res[resIdx[k]];
      primaryAcc += primary(c);
      slotAcc += slots;
      visit(d + 1);
      slotAcc -= slots;
      primaryAcc -= primary(c);
      for (let k = 0; k < resIdx.length; k++) resAcc[k] -= c.res[resIdx[k]];
      for (let t = 0; t < T; t++) {
        acc[t] -= gain[t];
        pureAcc[t] -= pure[t];
      }
      chosen.pop();
      if (status !== "complete") return;
    }
  };

  visit(0);
  const elapsedMs = now() - started;
  opts.onProgress?.({ ratio: status === "complete" ? 1 : ratio, found: results.length, elapsedMs }, results);
  const diagnosis = status === "complete" && results.length === 0 ? diagnose(input, prep) : null;
  return { status, results, rejected, diagnosis, elapsedMs, stats: { nodes, leaves } };
}
```

- [ ] **Step 4 : vérifier**

Run : `npx vitest run tests/unit/buildSearch.test.ts` → PASS (21 tests, moins d'une seconde) ; `npm run typecheck` → aucune erreur. Le test « mêmes résultats qu'une recherche exhaustive » couvre 8 demandes (défaut, aucun talent négatif, tri par joyaux, tri par résistance, Feu ≥ 3, deux talents, talisman, sans arme).

- [ ] **Step 5 : commit**

```bash
git add app/src/domain/buildSearch.ts app/tests/unit/buildSearch.test.ts
git commit -m "feat(domain): parcours de la recherche de builds, bornes, classement, diagnostic

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Demande enregistrée `build.search`, worker et client

**Files:**
- Create: `app/src/domain/buildSearchRequest.ts`, `app/src/workers/buildSearchJob.ts`, `app/src/workers/buildSearch.worker.ts`, `app/src/workers/buildSearchClient.ts`
- Modify: `app/src/data/userDb.ts` (clé), `app/vite.config.ts` (format du worker)
- Test: `app/tests/unit/buildSearchRequest.test.ts`, `app/tests/unit/buildSearchClient.test.ts`

**Interfaces:**
- Consumes: `searchBuilds`, `MAX_WANTED`, types de la Task 1 ; `ARMOR_SLOTS`, `ELEMENTS`, `GEAR_SLOTS`, `newBuild`, types `Build`, `BuildData`, `RankFilter`, `ResElement`, `Talisman` (`build.ts`).
- Produces:

```ts
// buildSearchRequest.ts
export const DEFAULT_SEARCH: SearchRequest; // Lame, homme, tous les rangs, aucun talent, tri par défense, Feu
export const MAX_RES = 99;
export function parseSearchRequest(raw: string | null): { value: SearchRequest; error: boolean };
export interface SkillOption { skillId: string; treeId: string; points: number; label: string }
export const wantedOptions: (data: BuildData) => SkillOption[];    // « Attaque +3 (Attaque 20) »
export const forbiddenOptions: (data: BuildData) => SkillOption[]; // « Restauration - (Restaurer -10) »
export function addWanted(req: SearchRequest, opt: SkillOption, data: BuildData): SearchRequest;
export function setMinRes(req: SearchRequest, e: ResElement, raw: string): SearchRequest;
export function sanitizeSearchRequest(req: SearchRequest, data: BuildData, talismans: readonly Talisman[]): { request: SearchRequest; warnings: string[] };
export function nextSearchName(builds: readonly Build[]): string; // « Recherche N »
export function resultToBuild(r: SearchResult, req: SearchRequest, name: string, id?: string): Build;
// buildSearchJob.ts
export type SearchMessage = { type: "progress"; progress: SearchProgress; results: SearchResult[] } | { type: "done"; outcome: SearchOutcome } | { type: "error"; message: string };
export function runSearchJob(input: SearchInput, post: (m: SearchMessage) => void, opts?: SearchOptions): void;
// buildSearchClient.ts
export interface WorkerLike { postMessage(m: SearchInput): void; terminate(): void; onmessage: ((e: { data: SearchMessage }) => void) | null; onerror: ((e: { message?: string }) => void) | null }
export type WorkerFactory = () => WorkerLike;
export interface SearchHandlers { progress(p: SearchProgress, results: SearchResult[]): void; done(outcome: SearchOutcome): void; error(message: string): void }
export interface SearchHandle { cancel(): void }
export const browserWorker: WorkerFactory;
export const inlineWorker: WorkerFactory;
export function startSearch(input: SearchInput, on: SearchHandlers, factory?: WorkerFactory): SearchHandle;
// userDb.ts : GAME_SETTING_KEYS.search = "build.search"
```

Règles : une demande illisible (JSON invalide ou un champ invalide) redonne `DEFAULT_SEARCH` avec `error: true` (formulaire vide ; `useGameJson` affiche la notification). Le nettoyage retire talents voulus ou interdits, arme et talisman disparus, un avertissement par retrait. Un palier voulu d'un arbre déjà présent remplace l'ancien. L'annulation termine le worker et appelle `done` avec le statut `cancelled` et les derniers résultats reçus. Sans `Worker` (tests, environnement inattendu) : repli synchrone au tour suivant de la boucle. Les données (`Map`) passent au worker par clonage structuré.

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/buildSearchRequest.test.ts
import { describe, expect, it } from "vitest";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { emptyJewels, newBuild, type BuildData, type SkillTree, type Talisman } from "../../src/domain/build";
import type { SearchResult } from "../../src/domain/buildSearch";
import {
  addWanted, DEFAULT_SEARCH, forbiddenOptions, nextSearchName, parseSearchRequest, resultToBuild, sanitizeSearchRequest, setMinRes,
  wantedOptions,
} from "../../src/domain/buildSearchRequest";

const TREES: SkillTree[] = [
  { id: "t:torso", nameFr: "Torse +", thresholds: [{ skillId: "s:torso", points: 1, nameFr: "Torse +" }] },
  { id: "t:atk", nameFr: "Attaque", thresholds: [
    { skillId: "s:atk-1", points: -10, nameFr: "Attaque -1" }, { skillId: "s:atk1", points: 10, nameFr: "Attaque +1" },
    { skillId: "s:atk3", points: 20, nameFr: "Attaque +3" },
  ] },
  { id: "t:exp", nameFr: "Expert", thresholds: [{ skillId: "s:exp1", points: 10, nameFr: "Œil critique +1" }] },
];
const DATA: BuildData = {
  armor: new Map(), decorations: new Map(), trees: new Map(TREES.map((t) => [t.id, t])), torsoUpTreeId: "t:torso",
  weapons: new Map([["wp1", { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "G", slots: 1, jpOnly: false }]]),
};
const TAL: Talisman = { id: "tal", name: "", skill1: { treeId: "t:atk", points: 3 }, skill2: null, slots: 1 };

describe("demande de recherche enregistrée", () => {
  it("clé de réglage", () => {
    expect(GAME_SETTING_KEYS.search).toBe("build.search");
  });

  it("lecture : absente, valide, illisible", () => {
    expect(parseSearchRequest(null)).toEqual({ value: DEFAULT_SEARCH, error: false });
    const req = {
      ...DEFAULT_SEARCH, rank: "G", weaponId: "wp1", wanted: ["s:atk3"], minRes: { fire: 5, ice: -3 }, noNegative: true,
      sort: "resistance", sortElement: "ice",
    };
    expect(parseSearchRequest(JSON.stringify(req))).toEqual({ value: req, error: false });
    for (const raw of [
      "{", "[]", JSON.stringify({ ...req, hunter: "X" }), JSON.stringify({ ...req, rank: "MR" }), JSON.stringify({ ...req, wanted: [1] }),
      JSON.stringify({ ...req, wanted: ["a", "b", "c", "d", "e", "f", "g"] }), JSON.stringify({ ...req, minRes: { fire: 1.5 } }),
      JSON.stringify({ ...req, minRes: { earth: 1 } }), JSON.stringify({ ...req, sort: "name" }), JSON.stringify({ ...req, noNegative: "oui" }),
      JSON.stringify({ ...req, forbidden: undefined }),
    ]) expect(parseSearchRequest(raw)).toEqual({ value: DEFAULT_SEARCH, error: true });
  });

  it("nettoyage : talent, talent négatif, arme ou talisman disparus retirés, avec avertissement", () => {
    const req = { ...DEFAULT_SEARCH, weaponId: "wpX", talismanId: "talX", wanted: ["s:atk3", "s:gone", "s:torso"], forbidden: ["s:atk-1", "s:atk1"] };
    expect(sanitizeSearchRequest(req, DATA, [TAL])).toEqual({
      request: { ...req, weaponId: null, talismanId: null, wanted: ["s:atk3"], forbidden: ["s:atk-1"] },
      warnings: [
        "Talent voulu disparu de la base (s:gone) : retiré de la demande.",
        "Talent voulu disparu de la base (s:torso) : retiré de la demande.",
        "Talent négatif disparu de la base (s:atk1) : retiré de la demande.",
        "Arme disparue de la base (wpX) : retirée de la demande.",
        "Talisman supprimé : retiré de la demande.",
      ],
    });
    const ok = { ...DEFAULT_SEARCH, weaponId: "wp1", talismanId: "tal", wanted: ["s:atk3"] };
    expect(sanitizeSearchRequest(ok, DATA, [TAL])).toEqual({ request: ok, warnings: [] });
  });
});

describe("formulaire", () => {
  it("options : paliers positifs voulus, paliers négatifs interdits, sans Torse +", () => {
    expect(wantedOptions(DATA).map((o) => o.label)).toEqual(["Attaque +1 (Attaque 10)", "Attaque +3 (Attaque 20)", "Œil critique +1 (Expert 10)"]);
    expect(forbiddenOptions(DATA).map((o) => o.label)).toEqual(["Attaque -1 (Attaque -10)"]);
  });

  it("talents voulus : un palier par arbre, 6 au plus ; résistance minimale", () => {
    const [atk1, atk3, exp1] = wantedOptions(DATA);
    let req = addWanted(DEFAULT_SEARCH, atk1, DATA);
    req = addWanted(req, exp1, DATA);
    req = addWanted(req, atk3, DATA);
    expect(req.wanted).toEqual(["s:exp1", "s:atk3"]);
    const full = { ...DEFAULT_SEARCH, wanted: ["a", "b", "c", "d", "e", "f"] };
    expect(addWanted(full, atk1, DATA)).toBe(full);
    expect(setMinRes(DEFAULT_SEARCH, "fire", " 8 ").minRes).toEqual({ fire: 8 });
    expect(setMinRes(DEFAULT_SEARCH, "fire", "-4").minRes).toEqual({ fire: -4 });
    expect(setMinRes({ ...DEFAULT_SEARCH, minRes: { fire: 8 } }, "fire", "").minRes).toEqual({});
    expect(setMinRes(DEFAULT_SEARCH, "fire", "abc").minRes).toEqual({});
  });
});

describe("ouvrir dans l'assembleur", () => {
  it("nom « Recherche N » et build complet", () => {
    expect(nextSearchName([newBuild("Recherche 1", "Blade", "Male", "a"), newBuild("Build 1", "Blade", "Male", "b")])).toBe("Recherche 2");
    const r: SearchResult = {
      key: "h|b|a|w|l", armor: { Head: "h", Body: "b", Arms: "a", Waist: "w", Legs: "l" },
      jewels: { ...emptyJewels(), weapon: ["d1"], Body: ["d2"] }, jewelCount: 2, forgedCount: 0,
      result: { trees: [], active: [], warnings: [], defense: { base: 1, max: 2 }, res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 } },
    };
    const req = { ...DEFAULT_SEARCH, hunter: "Gunner" as const, gender: "Female" as const, weaponId: "wp1", talismanId: "tal" };
    expect(resultToBuild(r, req, "Recherche 2", "id")).toEqual({
      ...newBuild("Recherche 2", "Gunner", "Female", "id"), weaponId: "wp1", talismanId: "tal", armor: r.armor, jewels: r.jewels,
    });
  });
});
```

```ts
// app/tests/unit/buildSearchClient.test.ts
import { describe, expect, it } from "vitest";
import type { BuildArmor, BuildData, SkillTree } from "../../src/domain/build";
import type { SearchInput, SearchOutcome } from "../../src/domain/buildSearch";
import { DEFAULT_SEARCH } from "../../src/domain/buildSearchRequest";
import { runSearchJob, type SearchMessage } from "../../src/workers/buildSearchJob";
import { inlineWorker, startSearch, type WorkerLike } from "../../src/workers/buildSearchClient";

const TREES: SkillTree[] = [{ id: "t:atk", nameFr: "Attaque", thresholds: [{ skillId: "s:atk1", points: 10, nameFr: "Attaque +1" }] }];
const piece = (slot: BuildArmor["slot"]): BuildArmor => ({
  id: slot, nameFr: slot, slot, rank: "G", defense: 1, maxDefense: 2, res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 },
  gender: "Both", hunterType: "Both", slots: 0, jpOnly: false, skills: [{ treeId: "t:atk", points: 2 }],
});
const DATA: BuildData = {
  armor: new Map((["Head", "Body", "Arms", "Waist", "Legs"] as const).map((s) => [s, piece(s)])),
  weapons: new Map(), decorations: new Map(), trees: new Map(TREES.map((t) => [t.id, t])), torsoUpTreeId: null,
};
const INPUT: SearchInput = { data: DATA, talismans: [], progress: new Map(), showHidden: false, request: { ...DEFAULT_SEARCH, wanted: ["s:atk1"] } };

/** Faux worker : la recherche tourne au tour suivant, comme dans un vrai worker ; `terminate` coupe les messages. */
function fakeWorker(script?: (post: (m: SearchMessage) => void) => void): WorkerLike {
  let alive = true;
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(input) {
      setTimeout(() => {
        const post = (m: SearchMessage) => {
          if (alive) w.onmessage?.({ data: m });
        };
        if (script) script(post);
        else runSearchJob(input, post);
      }, 0);
    },
    terminate() {
      alive = false;
    },
  };
  return w;
}

function run(factory: () => WorkerLike) {
  return new Promise<{ outcome: SearchOutcome | null; error: string | null; progress: number }>((resolve) => {
    let progress = 0;
    startSearch(INPUT, {
      progress: () => progress++,
      done: (outcome) => resolve({ outcome, error: null, progress }),
      error: (error) => resolve({ outcome: null, error, progress }),
    }, factory);
  });
}

describe("recherche dans un worker", () => {
  it("message de fin : 1 résultat (Attaque 10 : un seul build possible)", async () => {
    const r = await run(() => fakeWorker());
    expect(r.outcome!.status).toBe("complete");
    expect(r.outcome!.results.map((x) => x.key)).toEqual(["Head|Body|Arms|Waist|Legs"]);
    expect(r.progress).toBeGreaterThan(0);
  });

  it("repli sans Web Worker", async () => {
    const r = await run(inlineWorker);
    expect(r.outcome!.results).toHaveLength(1);
  });

  it("échec du worker : erreur", async () => {
    expect((await run(() => fakeWorker((post) => post({ type: "error", message: "boum" })))).error).toBe("boum");
    const crashing = fakeWorker(() => {});
    crashing.postMessage = () => {
      setTimeout(() => crashing.onerror?.({ message: "script introuvable" }), 0);
    };
    expect((await run(() => crashing)).error).toBe("script introuvable");
    expect((await run(() => {
      throw new Error("Worker indisponible");
    })).error).toBe("Worker indisponible");
  });

  it("annulation : le worker est terminé, les derniers résultats reçus sont gardés", async () => {
    let terminated = false;
    const outcome = await new Promise<SearchOutcome>((resolve) => {
      const w = fakeWorker((post) => post({ type: "progress", progress: { ratio: 0.5, found: 0, elapsedMs: 10 }, results: [] }));
      const terminate = w.terminate.bind(w);
      w.terminate = () => {
        terminated = true;
        terminate();
      };
      const handle = startSearch(INPUT, { progress: () => handle.cancel(), done: resolve, error: () => {} }, () => w);
    });
    expect(terminated).toBe(true);
    expect(outcome).toMatchObject({ status: "cancelled", results: [], elapsedMs: 10, diagnosis: null });
  });
});
```

- [ ] **Step 2 : vérifier l'échec**

Run : `npx vitest run tests/unit/buildSearchRequest.test.ts tests/unit/buildSearchClient.test.ts`
Expected : FAIL (modules `buildSearchRequest`, `buildSearchJob`, `buildSearchClient` introuvables).

- [ ] **Step 3 : implémentation**

`app/src/data/userDb.ts`, dans `GAME_SETTING_KEYS`, après `talismans: "build.talismans",` :

```ts
  search: "build.search",
```

`app/vite.config.ts`, après `plugins: [react()],` :

```ts
  // Worker de recherche de builds (new Worker(new URL(...), { type: "module" })) : module ES, comme le reste de l'appli.
  worker: { format: "es" as const },
```

```ts
// app/src/domain/buildSearchRequest.ts
// Demande de recherche enregistrée (`build.search`) : lecture, nettoyage, options du formulaire, ouverture d'un résultat dans l'assembleur.
import {
  ARMOR_SLOTS, ELEMENTS, GEAR_SLOTS, newBuild,
  type Build, type BuildData, type RankFilter, type ResElement, type Talisman,
} from "./build";
import { MAX_WANTED, type SearchRequest, type SearchResult, type SearchSort } from "./buildSearch";

export const DEFAULT_SEARCH: SearchRequest = {
  hunter: "Blade", gender: "Male", rank: "all", forgedOnly: false, weaponId: null, talismanId: null,
  wanted: [], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
};
/** Bornes d'une résistance minimale saisie. */
export const MAX_RES = 99;
const SORTS: readonly SearchSort[] = ["defense", "jewels", "resistance", "forged"];
const RANKS: readonly RankFilter[] = ["all", "LR", "HR", "G"];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isRes = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= MAX_RES;

/** Demande illisible (JSON invalide, champ manquant ou d'un mauvais type) : formulaire vide et erreur (notification par `useGameJson`). */
export function parseSearchRequest(raw: string | null): { value: SearchRequest; error: boolean } {
  if (raw === null) return { value: DEFAULT_SEARCH, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: DEFAULT_SEARCH, error: true };
  }
  const bad = { value: DEFAULT_SEARCH, error: true };
  if (!isObject(o)) return bad;
  const { hunter, gender, rank, forgedOnly, weaponId, talismanId, wanted, minRes, noNegative, forbidden, sort, sortElement } = o;
  if (hunter !== "Blade" && hunter !== "Gunner") return bad;
  if (gender !== "Male" && gender !== "Female") return bad;
  if (!RANKS.includes(rank as RankFilter) || typeof forgedOnly !== "boolean" || typeof noNegative !== "boolean") return bad;
  if (!isStrOrNull(weaponId) || !isStrOrNull(talismanId) || !isStrList(wanted) || !isStrList(forbidden)) return bad;
  if (wanted.length > MAX_WANTED || !SORTS.includes(sort as SearchSort) || !ELEMENTS.includes(sortElement as ResElement)) return bad;
  if (!isObject(minRes)) return bad;
  const res: Partial<Record<ResElement, number>> = {};
  for (const [k, v] of Object.entries(minRes)) {
    if (!ELEMENTS.includes(k as ResElement) || !isRes(v)) return bad;
    res[k as ResElement] = v;
  }
  return {
    value: {
      hunter, gender, rank: rank as RankFilter, forgedOnly, weaponId, talismanId, wanted: [...wanted], minRes: res, noNegative,
      forbidden: [...forbidden], sort: sort as SearchSort, sortElement: sortElement as ResElement,
    },
    error: false,
  };
}

export interface SkillOption { skillId: string; treeId: string; points: number; label: string }

function skillOptions(data: BuildData, positive: boolean): SkillOption[] {
  const out: SkillOption[] = [];
  for (const t of data.trees.values()) {
    if (t.id === data.torsoUpTreeId) continue;
    for (const s of t.thresholds) {
      if (positive ? s.points > 0 : s.points < 0) out.push({ skillId: s.skillId, treeId: t.id, points: s.points, label: `${s.nameFr} (${t.nameFr} ${s.points})` });
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, "fr"));
}
/** Paliers positifs proposés comme talents voulus (« Attaque +3 (Attaque 20) »), hors Torse +. */
export const wantedOptions = (data: BuildData) => skillOptions(data, true);
/** Paliers négatifs proposés comme talents interdits (« Restauration - (Restaurer -10) »). */
export const forbiddenOptions = (data: BuildData) => skillOptions(data, false);

/** Ajoute un talent voulu ; un palier du même arbre remplace l'ancien ; ignoré au-delà de 6 talents. */
export function addWanted(req: SearchRequest, opt: SkillOption, data: BuildData): SearchRequest {
  const treeOf = (id: string) => wantedOptions(data).find((o) => o.skillId === id)?.treeId;
  const kept = req.wanted.filter((id) => treeOf(id) !== opt.treeId);
  if (kept.length >= MAX_WANTED) return req;
  return { ...req, wanted: [...kept, opt.skillId] };
}

export function setMinRes(req: SearchRequest, e: ResElement, raw: string): SearchRequest {
  const s = raw.trim();
  const minRes = { ...req.minRes };
  if (/^[+-]?\d+$/.test(s) && Math.abs(Number(s)) <= MAX_RES) minRes[e] = Number(s);
  else delete minRes[e];
  return { ...req, minRes };
}

/** Retire de la demande les talents, l'arme ou le talisman disparus ; un avertissement par retrait. */
export function sanitizeSearchRequest(req: SearchRequest, data: BuildData, talismans: readonly Talisman[]): { request: SearchRequest; warnings: string[] } {
  const warnings: string[] = [];
  const wantedOk = new Set(wantedOptions(data).map((o) => o.skillId));
  const forbiddenOk = new Set(forbiddenOptions(data).map((o) => o.skillId));
  const wanted = req.wanted.filter((id) => wantedOk.has(id));
  for (const id of req.wanted) if (!wantedOk.has(id)) warnings.push(`Talent voulu disparu de la base (${id}) : retiré de la demande.`);
  const forbidden = req.forbidden.filter((id) => forbiddenOk.has(id));
  for (const id of req.forbidden) if (!forbiddenOk.has(id)) warnings.push(`Talent négatif disparu de la base (${id}) : retiré de la demande.`);
  let { weaponId, talismanId } = req;
  if (weaponId !== null && !data.weapons.has(weaponId)) {
    warnings.push(`Arme disparue de la base (${weaponId}) : retirée de la demande.`);
    weaponId = null;
  }
  if (talismanId !== null && !talismans.some((t) => t.id === talismanId)) {
    warnings.push("Talisman supprimé : retiré de la demande.");
    talismanId = null;
  }
  return { request: warnings.length ? { ...req, wanted, forbidden, weaponId, talismanId } : req, warnings };
}

export function nextSearchName(builds: readonly Build[]): string {
  for (let n = 1; ; n++) {
    const name = `Recherche ${n}`;
    if (!builds.some((b) => b.name === name)) return name;
  }
}

/** Nouveau build de l'assembleur à partir d'un résultat : arme, talisman, pièces et joyaux de la demande et du résultat. */
export function resultToBuild(r: SearchResult, req: SearchRequest, name: string, id?: string): Build {
  const b = newBuild(name, req.hunter, req.gender, id);
  const jewels = { ...b.jewels };
  for (const g of GEAR_SLOTS) jewels[g] = [...r.jewels[g]];
  const armor = { ...b.armor };
  for (const s of ARMOR_SLOTS) armor[s] = r.armor[s];
  return { ...b, weaponId: req.weaponId, talismanId: req.talismanId, armor, jewels };
}
```

```ts
// app/src/workers/buildSearchJob.ts
// Protocole entre l'écran et le worker de recherche ; `runSearchJob` est pur (testable sans worker).
import { searchBuilds, type SearchInput, type SearchOptions, type SearchOutcome, type SearchProgress, type SearchResult } from "../domain/buildSearch";

export type SearchMessage =
  | { type: "progress"; progress: SearchProgress; results: SearchResult[] }
  | { type: "done"; outcome: SearchOutcome }
  | { type: "error"; message: string };

/** Exécute une recherche et envoie progression (résultats partiels compris), résultat final ou erreur. */
export function runSearchJob(input: SearchInput, post: (m: SearchMessage) => void, opts: SearchOptions = {}): void {
  try {
    const outcome = searchBuilds(input, { ...opts, onProgress: (progress, results) => post({ type: "progress", progress, results: [...results] }) });
    post({ type: "done", outcome });
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e) });
  }
}
```

```ts
// app/src/workers/buildSearch.worker.ts
// Web Worker : reçoit les données et la demande, renvoie progression et résultats. L'annulation termine le worker (client).
import type { SearchInput } from "../domain/buildSearch";
import { runSearchJob, type SearchMessage } from "./buildSearchJob";

const ctx = self as unknown as { onmessage: ((e: MessageEvent<SearchInput>) => void) | null; postMessage(m: SearchMessage): void };
ctx.onmessage = (e) => runSearchJob(e.data, (m) => ctx.postMessage(m));
```

```ts
// app/src/workers/buildSearchClient.ts
// Lance une recherche dans un Web Worker (repli synchrone sans Worker) ; l'annulation termine le worker et garde les derniers résultats reçus.
import type { SearchInput, SearchOutcome, SearchProgress, SearchResult } from "../domain/buildSearch";
import { runSearchJob, type SearchMessage } from "./buildSearchJob";

export interface WorkerLike {
  postMessage(m: SearchInput): void;
  terminate(): void;
  onmessage: ((e: { data: SearchMessage }) => void) | null;
  onerror: ((e: { message?: string }) => void) | null;
}
export type WorkerFactory = () => WorkerLike;

export interface SearchHandlers {
  progress(p: SearchProgress, results: SearchResult[]): void;
  /** Fin de la recherche : complète, interrompue au bout du temps imparti, ou annulée (résultats partiels). */
  done(outcome: SearchOutcome): void;
  error(message: string): void;
}
export interface SearchHandle { cancel(): void }

export const browserWorker: WorkerFactory = () =>
  new Worker(new URL("./buildSearch.worker.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;

/** Repli sans Web Worker : la recherche s'exécute au prochain tour de boucle, sur le fil principal. */
export const inlineWorker: WorkerFactory = () => {
  let stopped = false;
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(input) {
      setTimeout(() => {
        if (!stopped) runSearchJob(input, (m) => w.onmessage?.({ data: m }), { shouldStop: () => stopped });
      }, 0);
    },
    terminate() {
      stopped = true;
    },
  };
  return w;
};

export function startSearch(input: SearchInput, on: SearchHandlers, factory?: WorkerFactory): SearchHandle {
  const make = factory ?? (typeof Worker === "undefined" ? inlineWorker : browserWorker);
  let finished = false;
  let last: SearchResult[] = [];
  let lastProgress: SearchProgress = { ratio: 0, found: 0, elapsedMs: 0 };
  let worker: WorkerLike;
  const finish = () => {
    finished = true;
    worker.terminate();
  };
  try {
    worker = make();
  } catch (e) {
    queueMicrotask(() => on.error(e instanceof Error ? e.message : String(e)));
    return { cancel() {} };
  }
  worker.onmessage = (e) => {
    if (finished) return;
    const m = e.data;
    if (m.type === "progress") {
      last = m.results;
      lastProgress = m.progress;
      on.progress(m.progress, m.results);
    } else if (m.type === "done") {
      finish();
      on.done(m.outcome);
    } else {
      finish();
      on.error(m.message);
    }
  };
  worker.onerror = (e) => {
    if (finished) return;
    finish();
    on.error(e.message ?? "erreur du worker");
  };
  worker.postMessage(input);
  return {
    cancel() {
      if (finished) return;
      finish();
      on.done({ status: "cancelled", results: last, rejected: 0, diagnosis: null, elapsedMs: lastProgress.elapsedMs, stats: { nodes: 0, leaves: 0 } });
    },
  };
}
```

- [ ] **Step 4 : vérifier**

Run : `npx vitest run tests/unit/buildSearchRequest.test.ts tests/unit/buildSearchClient.test.ts` → PASS (10 tests) ; `npm run typecheck` → aucune erreur ; `npx vite build` → la sortie liste `dist/assets/buildSearch.worker-<hash>.js` (environ 17 kB) à côté de `index-<hash>.js`.

La CSP de `tauri.conf.json` (`default-src 'self'`) autorise un worker servi par l'appli : rien à changer.

- [ ] **Step 5 : commit**

```bash
git add app/src/domain/buildSearchRequest.ts app/src/workers app/src/data/userDb.ts app/vite.config.ts app/tests/unit/buildSearchRequest.test.ts app/tests/unit/buildSearchClient.test.ts
git commit -m "feat: demande de recherche enregistrée (build.search), worker et client de recherche

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Onglet « Recherche » de l'écran Builds

**Files:**
- Create: `app/src/modules/builds/SearchTab.tsx`
- Modify: `app/src/modules/builds/BuildsPage.tsx`, `app/src/App.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: Tasks 1 à 3 ; `weaponCandidates`, `weaponLabels`, `talismanLabel`, `addBuild`, `ELEMENT_LABELS`, `GENDER_LABELS`, `HUNTER_LABELS`, `RANK_LABELS`, `SLOT_LABELS`, `signed` (`build.ts`) ; `useGameJson` (`[value, update, loaded]`) ; `error` de `@tauri-apps/plugin-log`.
- Produces:

```ts
// SearchTab.tsx
export interface SearchTabProps {
  data: BuildData; talismans: Talisman[]; progress: ProgressMap; showHidden: boolean; request: SearchRequest; loaded: boolean;
  onRequest: (r: SearchRequest) => void; onOpenResult: (r: SearchResult, request: SearchRequest) => void;
}
export function SearchTab(p: SearchTabProps): JSX.Element;
// BuildsPageProps : + search: SearchRequest; searchLoaded: boolean; onSearch: (r: SearchRequest) => void
```

Identifiants de test : `builds-tab-assembler`, `builds-tab-search` (`aria-selected`), `search-tab`, `search-hunter`, `search-gender`, `search-rank`, `search-forged-only`, `search-weapon` (liste `#search-weapon-list`), `search-weapon-clear`, `search-talisman`, `search-skill` (`data-id`), `search-skill-remove`, `search-skill-add` (liste `#search-skill-add-list`), `search-res-<élément>`, `search-no-negative`, `search-forbid`, `search-forbid-remove`, `search-forbid-add`, `search-sort`, `search-sort-element`, `search-run`, `search-cancel`, `search-need-skill`, `search-notices`, `search-progress`, `search-status` (`data-state` = `running`, `complete`, `timeout`, `cancelled`, `error`), `search-diagnosis`, `search-diagnosis-line`, `search-result` (`data-key`), `search-result-defense`, `search-result-jewels`, `search-result-skill` (`data-negative`), `search-open`.

Comportements :
- Chaque changement du formulaire est enregistré aussitôt dans `build.search` ; les résultats ne le sont pas.
- « Rechercher » désactivé sans talent voulu (message `search-need-skill`) et pendant une recherche ; « Annuler » visible pendant une recherche.
- Statuts : « Recherche… 42 % · 12 build(s) trouvé(s) », « 50 builds trouvés. », « Aucun build ne répond à la demande. » (avec le diagnostic), « Recherche interrompue après 60 s : résultats partiels (N). », « Recherche annulée : résultats partiels (N). », « Recherche impossible. » (échec du worker, erreur journalisée ; le reste de l'écran fonctionne).
- Changer le tri retrie les résultats affichés, avec « Relancer la recherche pour obtenir les 50 meilleurs selon ce tri. ».
- Changer de profil vide l'arme (une arme de Lame n'est pas proposée à un Artilleur).
- « Ouvrir dans l'assembleur » : nouveau build « Recherche N » (arme, talisman, pièces, joyaux de la demande lancée), devenu courant, onglet Assembleur affiché.
- L'onglet Recherche reste monté (caché) quand l'assembleur est affiché : une recherche en cours et ses résultats ne sont pas perdus ; quitter l'écran Builds annule la recherche.

- [ ] **Step 1 : onglet Recherche**

```tsx
import { useEffect, useMemo, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import {
  ARMOR_SLOTS, ELEMENT_LABELS, ELEMENTS, GEAR_SLOTS, GENDER_LABELS, HUNTER_LABELS, RANK_LABELS, signed, SLOT_LABELS, talismanLabel,
  weaponCandidates, weaponLabels,
  type BuildData, type BuildRank, type Gender, type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "../../domain/build";
import {
  compareResults, MAX_WANTED, SORT_LABELS, TIME_LIMIT_MS,
  type DiagnosisLine, type SearchOutcome, type SearchProgress, type SearchRequest, type SearchResult, type SearchSort,
} from "../../domain/buildSearch";
import { addWanted, forbiddenOptions, sanitizeSearchRequest, setMinRes, wantedOptions, type SkillOption } from "../../domain/buildSearchRequest";
import type { ProgressMap } from "../../domain/forgeTypes";
import { startSearch, type SearchHandle } from "../../workers/buildSearchClient";

export interface SearchTabProps {
  data: BuildData;
  talismans: Talisman[];
  progress: ProgressMap;
  showHidden: boolean;
  request: SearchRequest;
  /** Vrai quand `request` et `talismans` sont chargés depuis la base du jeu courant. */
  loaded: boolean;
  onRequest: (r: SearchRequest) => void;
  onOpenResult: (r: SearchResult, request: SearchRequest) => void;
}

type Run =
  | { state: "idle" }
  | { state: "running"; progress: SearchProgress; results: SearchResult[]; request: SearchRequest }
  | { state: "done"; outcome: SearchOutcome; request: SearchRequest }
  | { state: "error" };

/** Champ de recherche d'un talent (liste de suggestions) : un libellé exact choisit le palier, puis le champ se vide. */
function SkillAdd({ testId, options, onPick, disabled }: { testId: string; options: SkillOption[]; onPick: (o: SkillOption) => void; disabled?: boolean }) {
  const [text, setText] = useState("");
  return (
    <>
      <input data-testid={testId} list={`${testId}-list`} placeholder="Ajouter un talent…" value={text} disabled={disabled}
        onChange={(e) => {
          const o = options.find((x) => x.label === e.target.value);
          if (o) {
            onPick(o);
            setText("");
          } else setText(e.target.value);
        }} />
      <datalist id={`${testId}-list`}>
        {options.map((o) => <option key={o.skillId} value={o.label} />)}
      </datalist>
    </>
  );
}

function statusText(run: Run): string | null {
  if (run.state === "running") return `Recherche… ${Math.round(run.progress.ratio * 100)} % · ${run.results.length} build(s) trouvé(s)`;
  if (run.state === "error") return "Recherche impossible.";
  if (run.state !== "done") return null;
  const n = run.outcome.results.length;
  if (run.outcome.status === "timeout") return `Recherche interrompue après ${TIME_LIMIT_MS / 1000} s : résultats partiels (${n}).`;
  if (run.outcome.status === "cancelled") return `Recherche annulée : résultats partiels (${n}).`;
  return n === 0 ? "Aucun build ne répond à la demande." : `${n} build${n > 1 ? "s" : ""} trouvé${n > 1 ? "s" : ""}.`;
}

export function SearchTab(p: SearchTabProps) {
  const { data, request: req } = p;
  const [run, setRun] = useState<Run>({ state: "idle" });
  const [notices, setNotices] = useState<string[]>([]);
  const handle = useRef<SearchHandle | null>(null);
  useEffect(() => () => handle.current?.cancel(), []);

  // Talent, arme ou talisman de la demande disparus : retirés, enregistrés, signalés.
  useEffect(() => {
    if (!p.loaded) return;
    const r = sanitizeSearchRequest(req, data, p.talismans);
    if (r.warnings.length === 0) return;
    p.onRequest(r.request);
    setNotices((n) => [...n, ...r.warnings]);
  }, [p.loaded, req, data, p.talismans]); // eslint-disable-line react-hooks/exhaustive-deps

  const wanted = useMemo(() => wantedOptions(data), [data]);
  const forbidden = useMemo(() => forbiddenOptions(data), [data]);
  const labels = useMemo(() => weaponLabels(data.weapons.values()), [data.weapons]);
  const weapons = useMemo(() => weaponCandidates(
    data, { hunter: req.hunter, gender: req.gender, rank: req.rank, forgedOnly: req.forgedOnly, showHidden: p.showHidden }, p.progress,
  ).map((w) => ({ id: w.id, label: labels.get(w.id) ?? w.nameFr })), [data, labels, req.hunter, req.gender, req.rank, req.forgedOnly, p.showHidden, p.progress]);
  const weaponLabel = req.weaponId ? (labels.get(req.weaponId) ?? req.weaponId) : "";
  const [weaponText, setWeaponText] = useState(weaponLabel);
  useEffect(() => setWeaponText(weaponLabel), [weaponLabel]);

  const set = (change: Partial<SearchRequest>) => p.onRequest({ ...req, ...change });
  const running = run.state === "running";
  const label = (id: string, list: SkillOption[]) => list.find((o) => o.skillId === id)?.label ?? id;

  const launch = () => {
    handle.current?.cancel();
    const request = req;
    setRun({ state: "running", progress: { ratio: 0, found: 0, elapsedMs: 0 }, results: [], request });
    handle.current = startSearch({ data, talismans: p.talismans, progress: p.progress, showHidden: p.showHidden, request }, {
      progress: (progress, results) => setRun({ state: "running", progress, results, request }),
      done: (outcome) => {
        handle.current = null;
        if (outcome.rejected > 0) void error(`Recherche de builds : ${outcome.rejected} résultat(s) écarté(s) par le contrôle de l'assembleur.`).catch(() => {});
        setRun({ state: "done", outcome, request });
      },
      error: (message) => {
        handle.current = null;
        void error(`Recherche de builds : échec du worker : ${message}`).catch(() => {});
        setRun({ state: "error" });
      },
    });
  };

  const shownRequest = run.state === "running" || run.state === "done" ? run.request : req;
  const results = run.state === "running" ? run.results : run.state === "done" ? run.outcome.results : [];
  // Changer le tri retrie les résultats affichés ; une nouvelle recherche donne les 50 meilleurs selon ce tri.
  const sorted = useMemo(() => [...results].sort((a, b) => compareResults(a, b, req.sort, req.sortElement)), [results, req.sort, req.sortElement]);
  const diagnosis: DiagnosisLine[] = run.state === "done" ? (run.outcome.diagnosis ?? []) : [];
  const status = statusText(run);

  return (
    <section className="build-search" data-testid="search-tab">
      <div className="filters-row">
        <label>
          Profil{" "}
          <select data-testid="search-hunter" value={req.hunter} onChange={(e) => set({ hunter: e.target.value as HunterProfile, weaponId: null })}>
            {(Object.keys(HUNTER_LABELS) as HunterProfile[]).map((h) => <option key={h} value={h}>{HUNTER_LABELS[h]}</option>)}
          </select>
        </label>
        <label>
          Personnage{" "}
          <select data-testid="search-gender" value={req.gender} onChange={(e) => set({ gender: e.target.value as Gender })}>
            {(Object.keys(GENDER_LABELS) as Gender[]).map((g) => <option key={g} value={g}>{GENDER_LABELS[g]}</option>)}
          </select>
        </label>
        <label>
          Rang{" "}
          <select data-testid="search-rank" value={req.rank} onChange={(e) => set({ rank: e.target.value as RankFilter })}>
            <option value="all">Tous les rangs</option>
            {(Object.keys(RANK_LABELS) as BuildRank[]).map((r) => <option key={r} value={r}>{RANK_LABELS[r]}</option>)}
          </select>
        </label>
        <label>
          <input type="checkbox" data-testid="search-forged-only" checked={req.forgedOnly} onChange={(e) => set({ forgedOnly: e.target.checked })} />{" "}
          Seulement mes pièces forgées
        </label>
      </div>
      <div className="filters-row">
        <label>
          Arme{" "}
          <input data-testid="search-weapon" list="search-weapon-list" placeholder="Aucune arme" value={weaponText} onChange={(e) => {
            setWeaponText(e.target.value);
            const o = weapons.find((x) => x.label === e.target.value);
            if (o) set({ weaponId: o.id });
          }} />
          <datalist id="search-weapon-list">{weapons.map((w) => <option key={w.id} value={w.label} />)}</datalist>
        </label>
        {req.weaponId ? <button data-testid="search-weapon-clear" title="Retirer" onClick={() => set({ weaponId: null })}>×</button> : null}
        <label>
          Talisman{" "}
          <select data-testid="search-talisman" value={req.talismanId ?? ""} onChange={(e) => set({ talismanId: e.target.value || null })}>
            <option value="">Aucun talisman</option>
            {p.talismans.map((t) => <option key={t.id} value={t.id}>{talismanLabel(t, data.trees)}</option>)}
          </select>
        </label>
      </div>
      <div className="filters-row">
        <b>Talents voulus</b>
        {req.wanted.map((id) => (
          <span key={id} className="chip static" data-testid="search-skill" data-id={id}>
            {label(id, wanted)}
            <button data-testid="search-skill-remove" aria-label="Retirer le talent" onClick={() => set({ wanted: req.wanted.filter((x) => x !== id) })}>×</button>
          </span>
        ))}
        <SkillAdd testId="search-skill-add" options={wanted} disabled={req.wanted.length >= MAX_WANTED} onPick={(o) => p.onRequest(addWanted(req, o, data))} />
      </div>
      <div className="filters-row">
        <b>Résistances minimales</b>
        {ELEMENTS.map((e: ResElement) => (
          <label key={e}>
            {ELEMENT_LABELS[e]}{" "}
            <input className="res-input" data-testid={`search-res-${e}`} inputMode="numeric" value={req.minRes[e] === undefined ? "" : String(req.minRes[e])}
              onChange={(ev) => p.onRequest(setMinRes(req, e, ev.target.value))} />
          </label>
        ))}
      </div>
      <div className="filters-row">
        <label>
          <input type="checkbox" data-testid="search-no-negative" checked={req.noNegative} onChange={(e) => set({ noNegative: e.target.checked })} />{" "}
          Aucun talent négatif
        </label>
        {req.noNegative ? null : (
          <>
            {req.forbidden.map((id) => (
              <span key={id} className="chip static negative" data-testid="search-forbid" data-id={id}>
                {label(id, forbidden)}
                <button data-testid="search-forbid-remove" aria-label="Retirer le talent" onClick={() => set({ forbidden: req.forbidden.filter((x) => x !== id) })}>×</button>
              </span>
            ))}
            <SkillAdd testId="search-forbid-add" options={forbidden.filter((o) => !req.forbidden.includes(o.skillId))}
              onPick={(o) => set({ forbidden: [...req.forbidden, o.skillId] })} />
          </>
        )}
      </div>
      <div className="filters-row">
        <label>
          Tri{" "}
          <select data-testid="search-sort" value={req.sort} onChange={(e) => set({ sort: e.target.value as SearchSort })}>
            {(Object.keys(SORT_LABELS) as SearchSort[]).map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </label>
        {req.sort === "resistance" ? (
          <select data-testid="search-sort-element" aria-label="Élément" value={req.sortElement} onChange={(e) => set({ sortElement: e.target.value as ResElement })}>
            {ELEMENTS.map((e) => <option key={e} value={e}>{ELEMENT_LABELS[e]}</option>)}
          </select>
        ) : null}
        <button data-testid="search-run" disabled={req.wanted.length === 0 || running} onClick={launch}>Rechercher</button>
        {running ? <button data-testid="search-cancel" onClick={() => handle.current?.cancel()}>Annuler</button> : null}
      </div>
      {req.wanted.length === 0 ? <p className="meta" data-testid="search-need-skill">Choisir au moins un talent voulu pour lancer la recherche.</p> : null}
      {notices.length ? (
        <ul data-testid="search-notices">
          {notices.map((n, i) => <li key={`${i}-${n}`} className="warn">{n}</li>)}
        </ul>
      ) : null}
      {running ? <progress data-testid="search-progress" max={1} value={run.progress.ratio} /> : null}
      {status ? <p data-testid="search-status" data-state={run.state === "done" ? run.outcome.status : run.state}>{status}</p> : null}
      {run.state === "done" && req.sort !== run.request.sort ? <p className="meta">Relancer la recherche pour obtenir les 50 meilleurs selon ce tri.</p> : null}
      {diagnosis.length ? (
        <ul data-testid="search-diagnosis">
          {diagnosis.map((d) => <li key={d.id} className="warn" data-testid="search-diagnosis-line">{d.text}</li>)}
        </ul>
      ) : null}
      <ol className="search-results">
        {sorted.map((r) => (
          <li key={r.key} className="search-result" data-testid="search-result" data-key={r.key}>
            <div className="search-result-head">
              <b data-testid="search-result-defense">Défense {r.result.defense.base ?? "—"} → {r.result.defense.max ?? "—"}</b>
              <span>{r.jewelCount} joyau{r.jewelCount > 1 ? "x" : ""}</span>
              <span className="meta">{r.forgedCount}/5 forgée{r.forgedCount > 1 ? "s" : ""}</span>
              <button data-testid="search-open" onClick={() => p.onOpenResult(r, shownRequest)}>Ouvrir dans l'assembleur</button>
            </div>
            <ul className="search-pieces">
              {ARMOR_SLOTS.map((s) => <li key={s}>{SLOT_LABELS[s]} : {data.armor.get(r.armor[s])?.nameFr ?? r.armor[s]}</li>)}
            </ul>
            {GEAR_SLOTS.some((g) => r.jewels[g].length) ? (
              <p className="meta" data-testid="search-result-jewels">
                Joyaux : {GEAR_SLOTS.filter((g) => r.jewels[g].length).map((g) =>
                  `${SLOT_LABELS[g]} : ${r.jewels[g].map((j) => data.decorations.get(j)?.nameFr ?? j).join(", ")}`).join(" · ")}
              </p>
            ) : null}
            <p>
              {r.result.active.map((s) => (
                <span key={s.skillId} className={s.negative ? "chip static negative" : "chip static"} data-testid="search-result-skill"
                  data-negative={String(s.negative)}>{s.nameFr}</span>
              ))}
            </p>
            <p className="meta">
              {ELEMENTS.map((e) => `${ELEMENT_LABELS[e]} ${r.result.res[e] === null ? "—" : signed(r.result.res[e]!)}`).join(" · ")}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
```

- [ ] **Step 2 : onglets dans `BuildsPage.tsx`**

Imports, après `import { TalismanSection } from "./TalismanSection";` :

```tsx
import { SearchTab } from "./SearchTab";
import type { SearchRequest, SearchResult } from "../../domain/buildSearch";
import { nextSearchName, resultToBuild } from "../../domain/buildSearchRequest";
```

`BuildsPageProps`, après `onSendToComparator: (config: DamageConfig) => void;` :

```tsx
  /** Dernière demande de recherche (`build.search`). */
  search: SearchRequest;
  /** Vrai quand `search` est chargée depuis la base du jeu courant. */
  searchLoaded: boolean;
  onSearch: (r: SearchRequest) => void;
```

État, après `const [confirmDelete, setConfirmDelete] = useState(false);` :

```tsx
  const [tab, setTab] = useState<"assembler" | "search">("assembler");
```

Remplacer le début du rendu :

```tsx
  return (
    <article className="builds-page" data-testid="builds-page">
      <h2>Builds</h2>
      <div className="filters-row">
```

par :

```tsx
  // « Ouvrir dans l'assembleur » : nouveau build « Recherche N », devenu le build courant, puis onglet Assembleur.
  const openResult = (r: SearchResult, request: SearchRequest) => {
    switchTo(addBuild(p.saved, resultToBuild(r, request, nextSearchName(p.saved.builds))));
    setTab("assembler");
  };

  return (
    <article className="builds-page" data-testid="builds-page">
      <h2>Builds</h2>
      <div className="tabs" role="tablist">
        <button role="tab" data-testid="builds-tab-assembler" aria-selected={tab === "assembler"} onClick={() => setTab("assembler")}>Assembleur</button>
        <button role="tab" data-testid="builds-tab-search" aria-selected={tab === "search"} onClick={() => setTab("search")}>Recherche</button>
      </div>
      {/* L'onglet Recherche reste monté (caché) : une recherche en cours et ses résultats survivent au passage par l'assembleur. */}
      <div hidden={tab !== "search"}>
        <SearchTab data={data} talismans={p.talismans} progress={p.progress} showHidden={p.showHidden} request={p.search}
          loaded={p.searchLoaded && p.loaded} onRequest={p.onSearch} onOpenResult={openResult} />
      </div>
      <div hidden={tab !== "assembler"}>
      <div className="filters-row">
```

et la fin du rendu :

```tsx
        onTalismans={p.onTalismans} onSaved={p.onSaved} />
    </article>
```

par :

```tsx
        onTalismans={p.onTalismans} onSaved={p.onSaved} />
      </div>
    </article>
```

(le contenu existant de l'assembleur, entre les deux, ne change pas ; le réindenter est facultatif).

- [ ] **Step 3 : `App.tsx`**

Import, après `import { loadBuildData } from "./data/queries/builds";` :

```tsx
import { DEFAULT_SEARCH, parseSearchRequest } from "./domain/buildSearchRequest";
```

Après la ligne `const [talismans, setTalismans, talismansLoaded] = useGameJson(…);` :

```tsx
  const [searchRequest, setSearchRequest, searchLoaded] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.search, parseSearchRequest, DEFAULT_SEARCH, data.notify);
```

Dans le rendu de `BuildsPage`, remplacer `onOpen={openEntity} notify={data.notify} onSendToComparator={sendToComparator} onTalismans={setTalismans} />;` par :

```tsx
      onOpen={openEntity} notify={data.notify} onSendToComparator={sendToComparator} onTalismans={setTalismans}
      search={searchRequest} searchLoaded={searchLoaded} onSearch={setSearchRequest} />;
```

- [ ] **Step 4 : styles (fin de `app/src/styles.css`)**

```css
.builds-page .tabs { display: flex; gap: 6px; margin: 6px 0 10px; }
.builds-page .tabs button[aria-selected="true"] { border-color: var(--accent); color: var(--accent); }
.build-search .filters-row { margin: 6px 0; }
.build-search input, .build-search select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 3px 6px; font: inherit; }
.build-search .res-input { width: 48px; }
.build-search .chip.negative, .search-result .chip.negative { color: #ff8a80; }
.build-search .warn { color: #ffb4a8; }
.build-search .meta { color: var(--muted); font-size: 12px; }
.build-search progress { width: 100%; }
.search-results { padding-left: 22px; }
.search-result { background: var(--panel); border-radius: 6px; padding: 6px 10px; margin-bottom: 6px; font-size: 13px; }
.search-result-head { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.search-result-head button { margin-left: auto; }
.search-pieces { display: flex; flex-wrap: wrap; gap: 2px 14px; list-style: none; padding-left: 0; margin: 4px 0; }
```

- [ ] **Step 5 : vérifier**

Run (dans `app/`) : `npm run typecheck` → aucune erreur ; `npm test` → PASS ; `npm run build` → PASS, worker listé. Contrôle visuel facultatif (`npm run tauri dev`) : Builds > Recherche, Rang G, « Attaque +3 (Attaque 20) », Rechercher → « 50 builds trouvés. » ; le parcours complet est couvert par l'e2e de la Task 5.

- [ ] **Step 6 : commit**

```bash
git add app/src/modules/builds/SearchTab.tsx app/src/modules/builds/BuildsPage.tsx app/src/App.tsx app/src/styles.css
git commit -m "feat(app): onglet « Recherche » de l'écran Builds (formulaire, progression, annulation, résultats, diagnostic)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : Vraie base, bout en bout, documentation

**Files:**
- Modify: `app/tests/unit/realDb.test.ts`
- Create: `app/tests/e2e/build-search.spec.ts`
- Modify: `README.md`, `docs/roadmap.md`, `docs/superpowers/specs/2026-11-13-recherche-builds-design.md` (nouvelle section « Écarts d'implémentation »)

**Interfaces:**
- Consumes: tout ce qui précède ; `data/mh4u.game.db` (schéma 6, inchangé).

**Seuil de durée.** Mesuré le 2026-11-13 : 4 à 13 ms pour « Attaque +3 », Rang G, Lame, sans talisman (la première exécution inclut la compilation à la volée) et 4 ms pour la demande impossible. Seuil fixé à **2 000 ms** (chargement de la base exclu) : plus de 100 fois la mesure, pour tolérer une machine lente, un antivirus ou une exécution parallèle des tests, tout en échouant nettement si l'élagage casse (une demande difficile non élaguée dépasse 60 s).

- [ ] **Step 1 : vraie base**

Dans `app/tests/unit/realDb.test.ts`, ajouter l'import :

```ts
import { prepare, satisfies, searchBuilds, type SearchRequest } from "../../src/domain/buildSearch";
```

et, à la fin du `describe` :

```ts
  it("recherche de builds : Attaque +3 (Attaque 20), Rang G, Lame, sans talisman ; demande impossible ; durée", async () => {
    const data = await loadBuildData(db);
    const request: SearchRequest = {
      hunter: "Blade", gender: "Male", rank: "G", forgedOnly: false, weaponId: null, talismanId: null,
      wanted: ["mh4u:skill:48"], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
    };
    const input = { data, talismans: [], progress: new Map(), showHidden: false, request };
    const started = performance.now();
    const out = searchBuilds(input);
    const elapsed = performance.now() - started;
    expect(out.status).toBe("complete");
    expect(out.rejected).toBe(0);
    expect(out.results).toHaveLength(50);
    // Meilleure défense : set Wroth complet (Attaque +3 sans joyau), défense 600 → 780.
    expect(out.results[0].armor).toEqual({
      Head: "mh4u:armor:4713", Body: "mh4u:armor:4714", Arms: "mh4u:armor:4715", Waist: "mh4u:armor:4716", Legs: "mh4u:armor:4717",
    });
    expect(out.results[0].result.defense).toEqual({ base: 600, max: 780 });
    const prep = prepare(data, request);
    for (const r of out.results) {
      const b = { ...newBuild("x", "Blade", "Male", "x"), armor: r.armor, jewels: r.jewels };
      const check = computeBuild(b, data, []);
      expect(satisfies(check, prep, request)).toBe(true);
      expect(check.active.some((s) => s.skillId === "mh4u:skill:48")).toBe(true);
    }
    // Mesuré à 4–13 ms sur le poste de développement (2026-11-13) ; seuil large pour une machine lente,
    // mais bien en dessous d'une recherche non élaguée (plus de 60 s sur une demande difficile).
    expect(elapsed).toBeLessThan(2000);

    // Vision critique (Expert 30) en Rang Bas : au mieux 28 points.
    const impossible = searchBuilds({ ...input, request: { ...request, rank: "LR", wanted: ["mh4u:skill:76"] } });
    expect(impossible.status).toBe("complete");
    expect(impossible.results).toEqual([]);
    expect(impossible.diagnosis!.map((d) => d.text)).toEqual(["Vision critique (Expert 30) impossible avec ces filtres : au mieux 28 points."]);
    expect(impossible.elapsedMs).toBeLessThan(2000);
  });
```

Run (dans `app/`) : `npx vitest run tests/unit/realDb.test.ts` → PASS (le nouveau test prend environ 30 ms).

- [ ] **Step 2 : bout en bout**

```ts
// app/tests/e2e/build-search.spec.ts
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");

async function launch(userDir: string) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openSearch(page: Page) {
  await page.getByTestId("sidebar-builds").click();
  await expect(page.getByTestId("builds-page")).toBeVisible();
  await page.getByTestId("builds-tab-search").click();
  await expect(page.getByTestId("search-tab")).toBeVisible();
}

async function addSkill(page: Page, label: string) {
  const before = await page.getByTestId("search-skill").count();
  await page.getByTestId("search-skill-add").fill(label);
  await expect(page.getByTestId("search-skill")).toHaveCount(before + 1);
}

test("recherche : demande → résultats → « Ouvrir dans l'assembleur » (mêmes talents) ; demande retrouvée au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openSearch(page);
    await expect(page.getByTestId("search-run")).toBeDisabled();
    await expect(page.getByTestId("search-need-skill")).toBeVisible();
    await page.getByTestId("search-rank").selectOption("G");
    await addSkill(page, "Attaque +3 (Attaque 20)");
    await expect(page.getByTestId("search-need-skill")).toHaveCount(0);
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveAttribute("data-state", "complete");
    await expect(page.getByTestId("search-status")).toHaveText("50 builds trouvés.");
    await expect(page.getByTestId("search-result")).toHaveCount(50);
    const first = page.getByTestId("search-result").first();
    await expect(first.getByTestId("search-result-defense")).toHaveText("Défense 600 → 780");
    const skills = await first.getByTestId("search-result-skill").allTextContents();
    expect(skills).toContain("Attaque +3");
    await first.getByTestId("search-open").click();
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Recherche 1");
    await expect(page.getByTestId("build-pick-Head")).toHaveValue("Tête Wroth");
    await expect(page.getByTestId("build-skill")).toHaveText(skills);
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await openSearch(page);
    await expect(page.getByTestId("search-rank")).toHaveValue("G");
    await expect(page.getByTestId("search-skill")).toHaveText(["Attaque +3 (Attaque 20)×"]);
    await expect(page.getByTestId("search-result")).toHaveCount(0);
    await page.getByTestId("builds-tab-assembler").click();
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Recherche 1");
  } finally {
    await app.close();
  }
});

test("recherche : annulation d'une recherche longue ; diagnostic d'une demande impossible", async () => {
  const app = await launch(makeTempDir("mhapp-user-"));
  try {
    const page = app.page;
    await openSearch(page);
    // Quatre talents, tous les rangs, aucun talent négatif, tri par nombre de joyaux : plus de 15 s sur la vraie base.
    for (const label of ["Attaque +2 (Attaque 15)", "Œil critique +1 (Expert 10)", "Tranchant + (Tranchant 10)", "Garde +1 (Garde 10)"]) {
      await addSkill(page, label);
    }
    await page.getByTestId("search-no-negative").check();
    await page.getByTestId("search-sort").selectOption("jewels");
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-progress")).toBeVisible();
    await page.getByTestId("search-cancel").click();
    await expect(page.getByTestId("search-status")).toHaveAttribute("data-state", "cancelled");
    await expect(page.getByTestId("search-status")).toContainText("Recherche annulée : résultats partiels");
    await expect(page.getByTestId("search-cancel")).toHaveCount(0);
    await expect(page.getByTestId("search-run")).toBeEnabled();
    // Demande impossible : Vision critique (Expert 30) en Rang Bas.
    for (let n = await page.getByTestId("search-skill-remove").count(); n > 0; n--) await page.getByTestId("search-skill-remove").first().click();
    await page.getByTestId("search-no-negative").uncheck();
    await page.getByTestId("search-rank").selectOption("LR");
    await addSkill(page, "Vision critique (Expert 30)");
    await page.getByTestId("search-run").click();
    await expect(page.getByTestId("search-status")).toHaveText("Aucun build ne répond à la demande.");
    await expect(page.getByTestId("search-diagnosis-line")).toHaveText(["Vision critique (Expert 30) impossible avec ces filtres : au mieux 28 points."]);
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npx playwright test tests/e2e/build-search.spec.ts` → 2 passed (compile l'appli en debug ; le worker est servi par l'appli), puis `E2E_SKIP_BUILD=1 npm run test:e2e` → toutes les specs passent.

- [ ] **Step 3 : documentation**

- `README.md`, dans la section « ## Builds », avant le dernier paragraphe (« Builds et talismans sont enregistrés… ») :

```markdown
Onglet « Recherche » : profil, personnage, rang, « seulement mes pièces forgées », arme (pour ses emplacements) et talisman choisis d'avance ; 1 à 6 talents voulus (palier, par exemple « Attaque +3 (Attaque 20) ») ; résistances minimales facultatives ; « Aucun talent négatif » ou une liste de talents négatifs interdits ; tri par défense maximale, nombre de joyaux, résistance à un élément ou nombre de pièces déjà forgées. La recherche (dans un Web Worker, progression affichée, « Annuler », arrêt au bout de 60 s avec les résultats partiels) fait varier les 5 pièces et les joyaux et garde les 50 meilleurs builds : pièces, joyaux par élément, talents actifs (négatifs en rouge), défense, résistances. « Ouvrir dans l'assembleur » crée le build « Recherche N ». Sans résultat, un diagnostic donne le maximum atteignable pour chaque talent ou résistance impossible avec ces filtres.
```

et remplacer ce dernier paragraphe par :

```markdown
Builds, talismans et dernière demande de recherche sont enregistrés par jeu dans `user.db` (réglages `build.saved`, `build.talismans` et `build.search` ; les résultats de recherche ne sont pas enregistrés) ; aucune donnée n'est écrite dans la base de jeu.
```

- `docs/roadmap.md`, ligne du sous-projet 6b : remplacer `| En cours (spec 2026-11-13) |` par `| ✅ Terminé (spec et plan 2026-11-13) |`.
- Spec, ajouter à la fin :

```markdown
## Écarts d'implémentation

- Talents voulus : un palier (« Attaque +3 (Attaque 20) ») ; « Attaque +20 » s'entend comme 20 points d'Attaque, soit Attaque +3. Un seul palier par arbre (le dernier choisi remplace l'ancien) ; l'arbre Torse + n'est pas proposé.
- Arme facultative (« Aucune arme » : aucun emplacement). Changer de profil retire l'arme de la demande.
- Candidats : parmi les pièces sans point voulu ni Torse +, la meilleure défense maximale par nombre d'emplacements est complétée par la meilleure pièce pour le tri choisi (résistance, forgée), pour chaque résistance minimale, et la meilleure défense sans point négatif surveillé ; sans ces compléments, une demande avec résistance minimale ou un tri par résistance pouvait manquer des solutions.
- Dominance : « pas de point supplémentaire dans un talent négatif surveillé » compare seulement les points négatifs ; une pièce dont les points positifs dans un arbre négatif surveillé auraient compensé un malus peut donc être écartée (les joyaux restent possibles). À égalité parfaite, la première pièce dans l'ordre de la base est gardée. Une pièce dont une résistance contrainte est inconnue (NULL) n'est pas candidate.
- Exactitude : les résultats sont ceux d'une recherche exhaustive sur les candidats (test sur une base inventée) ; la réduction des candidats garde le meilleur build pour une demande sans résistance ni talent négatif.
- Élagage supplémentaire, sans perte : borne combinée sur les emplacements (chaque joyau n'a de points positifs que dans un arbre, vérifié sur la vraie base ; borne désactivée sinon) et, une fois 50 résultats gardés, borne sur la clé de tri (défense, résistance, forgées ; aucune pour le tri par joyaux, qui peut donc atteindre la limite de 60 s sur une demande difficile).
- Joyaux : à nombre égal, les plus gros joyaux sont choisis d'abord ; avec des pièces Torse +, les joyaux qui profitent de la copie sont placés dans le torse.
- Annulation : le worker est terminé ; les derniers résultats reçus (déjà contrôlés) restent affichés avec « Recherche annulée : résultats partiels ». Limite de 60 s : contrôlée tous les 16 nœuds, elle peut être dépassée de quelques centaines de millisecondes.
- Changer le tri après une recherche retrie les résultats affichés ; un message invite à relancer pour obtenir les 50 meilleurs selon ce tri.
- Diagnostic : si chaque talent et chaque résistance est atteignable seul, une ligne indique qu'aucune combinaison ne réunit toute la demande.
- Demande enregistrée illisible : toute la demande revient aux valeurs par défaut (Lame, homme, tous les rangs, tri par défense).
- Onglets « Assembleur » et « Recherche » dans l'écran Builds ; l'onglet Recherche reste monté quand l'assembleur est affiché, une recherche en cours continue ; quitter l'écran Builds l'annule.
```

- [ ] **Step 4 : vérification complète et commit**

Run : dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe ; à la racine : `.venv/Scripts/python -m pytest -q` → PASS (pipeline inchangé) ; `git status --short` ne montre ni `data/`, ni `pipeline/sources/`, ni `.superpowers/`.

```bash
git add app/tests/unit/realDb.test.ts app/tests/e2e/build-search.spec.ts README.md docs/roadmap.md docs/superpowers/specs/2026-11-13-recherche-builds-design.md
git commit -m "test: recherche de builds sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| 1. Demande : profil, sexe, rang, forgées (mêmes filtres que l'assembleur) | 1 (`filteredPool` via `armorCandidates`), 3 (lecture), 4 (formulaire) |
| 1. Arme et talisman choisis d'avance, seuls pièces et joyaux varient | 2 (`fixedPart`), 4, 5 (e2e) |
| 1. 1 à 6 talents voulus avec palier | 1 (`prepare`), 3 (`addWanted`, `MAX_WANTED`), 4 |
| 1. Résistances minimales facultatives | 1, 2 (bornes, test exhaustif Feu ≥ 3), 3 (`setMinRes`), 4 |
| 1. « Aucun talent négatif » / talents négatifs interdits ; joyaux pour remonter un arbre | 1 (`prepare`, test « annulation d'un talent négatif »), 2, 4 |
| 1. Au plus 50 résultats, 4 tris, égalités (défense, joyaux, identifiants) | 1 (`compareResults`), 2 (limite de 50, limite N), 4 |
| 1. Affichage : pièces, joyaux par élément, talents (négatifs en rouge), défense base → max, résistances | 4, 5 (e2e) |
| 1. « Ouvrir dans l'assembleur » → « Recherche N », ouvert | 3 (`nextSearchName`, `resultToBuild`), 4, 5 (e2e : mêmes talents) |
| 1. Aucun résultat : maximum atteignable par talent et par résistance | 2 (`diagnose`, tests), 5 (vraie base, e2e) |
| 2.1 Candidats et dominance | 1 (tests « candidats ») |
| 2.2 Parcours torse d'abord, bornes, abandon de branche | 2 (`searchBuilds`, élagage mesuré par `stats.leaves`) |
| 2.3 Torse + (points du torse, joyaux compris) | 1 (`solveJewels` avec torse multiplié), 2 (test Torse +, recherche exhaustive) |
| 2.4 Joyaux exacts, moins de joyaux, taille N sur un même élément, pas de `jp_only` | 1 (`fitsSizes`, `solveJewels`, `packJewels`), 2 (recherche exhaustive) |
| 2.5 Classement au fil de l'eau | 2 |
| 2.6 Progression, annulation, 60 s et résultats partiels | 2 (options `onProgress`, `shouldStop`, `now`), 3 (client), 4, 5 (e2e annulation) |
| 2.7 Contrôle par `computeBuild`, écart journalisé | 2 (`satisfies`, `rejected`), 4 (journal), 5 (vraie base) |
| 3. Architecture : module pur, worker, onglet, réglage `build.search`, pas de pipeline | 1 à 4 |
| 4. Aucun talent voulu : bouton désactivé, message | 4, 5 (e2e) |
| 4. Échec du worker : « Recherche impossible », journal | 3 (tests d'erreur du client), 4 |
| 4. Demande illisible : formulaire vide, notification | 3 (`parseSearchRequest`), 4 (`useGameJson`) |
| 4. Talent, arme ou talisman disparu : retiré, avertissement | 3 (`sanitizeSearchRequest`), 4 |
| 5. Domaine : recherche exhaustive, élagage, Torse +, tailles 1-3, négatif, résistances, tris, 50, diagnostic, contrôle | 1, 2 |
| 5. Vraie base : Attaque 20 / Rang G / Lame / sans talisman, demande impossible, durée < seuil | 5 (seuil 2 000 ms justifié) |
| 5. Bout en bout : demande → résultats → assembleur (mêmes talents), annulation, demande retrouvée au redémarrage | 5 |
