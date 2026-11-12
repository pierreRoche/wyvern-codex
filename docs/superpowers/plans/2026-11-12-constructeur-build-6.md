# Constructeur de build, assembleur manuel (sous-projet 6) — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un écran « Builds » pour composer un build (arme, 5 pièces d'armure, talisman, joyaux) et voir aussitôt les talents actifs, les points par arbre, la défense et les résistances ; des builds nommés et une liste de talismans enregistrés par jeu ; l'envoi d'un build au comparateur de dégâts ; un bouton « Essayer dans un build » sur les pièces d'armure de la collection.

**Architecture:** Aucune modification du pipeline ni de la base de jeu. Une requête (`app/src/data/queries/builds.ts`) charge en une fois pièces, armes, joyaux, arbres et paliers de talents ; un module pur (`app/src/domain/build.ts`) calcule points, Torse +, talents actifs, place des joyaux, cohérence, défense et résistances, et lit/valide le JSON enregistré (`build.saved`, `build.talismans`, réglages par jeu dans `user.db`). `app/src/domain/buildToComparator.ts` convertit les talents actifs en modificateurs du comparateur (`modifiers.source_kind = 'skill'`, `source_id`). L'écran vit dans `app/src/modules/builds/`.

**Tech Stack:** Tauri 2, React 19, TypeScript 6, Vite 8, Vitest 5, Playwright 1.65 (WebView2 CDP), `node:sqlite` dans les tests.

**Spec :** [docs/superpowers/specs/2026-11-12-constructeur-build-design.md](../specs/2026-11-12-constructeur-build-design.md).

## Global Constraints

- Ne jamais commiter `.superpowers/`, `data/` ni `pipeline/sources/`.
- Chaque message de commit se termine par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Messages de commit et textes de l'interface en français, avec les noms de la version française du jeu.
- Paramètres SQL de la forme `?1`, `?2`…
- L'appli n'écrit jamais dans la base de jeu ; ce sous-projet ne modifie ni le pipeline ni la base de jeu (`schema_version` reste `6`).
- Réglages par jeu : `build.saved` et `build.talismans`.
- Accès à Kiranico : mis en cache, au moins 1 s entre requêtes, usage personnel, aucun contournement de protection anti-robot.
- Windows, Git Bash (syntaxe POSIX). Python : `.venv/Scripts/python` depuis la racine. Commandes npm dans `app/`. Si `cargo` n'est pas dans le PATH (e2e) : `export PATH="/c/Users/Pierre Roche/.cargo/bin:$PATH"`.
- `app/tests/fixtures/test.game.db` est versionnée et n'est pas modifiée par ce sous-projet.

## Faits de données utilisés (vérifiés le 2026-11-12)

- Vraie base (`data/mh4u.game.db`, schéma 6) : l'arbre « Torse + » est `mh4u:skilltree:1` (`name_en = 'Torso Up'`), avec un palier `mh4u:skill:1` (« Torse + », 1 point) qui n'est **pas** un talent : il est exclu des totaux et des talents actifs. 70 pièces portent 1 point de Torse +, par exemple `mh4u:armor:1953` « Grèves en alliage » (jambes, Lame, 0 emplacement).
- Base de test : `mh4u:skilltree:1` y est « Attaque » (`name_en = 'Attack'`), palier unique `mh4u:skill:1` « Attaque + (P) » à 10 points ; aucun arbre Torse +. L'arbre Torse + est donc repéré par son nom anglais `Torso Up`, jamais par son identifiant.
- Base de test : armure `mh4u:armor:1914` « Casque Rathalos » (tête, rareté 5, sans set, défense 40 → 80, résistances 3/1/0/0/-2, `Both`/`Both`, 1 emplacement, Attaque +2) ; pièces `mh4u:armor:9100`–`9109` (sets `HR`, défenses et résistances NULL, sans talent ; `9109` jambes `Female`/`Gunner`) ; joyau `mh4u:decoration:1572` « Joyau attaque 1 » (1 emplacement, Attaque +1) ; arme `mh4u:weapon:6635` « Lame garde d'élite + » (Volto-hache, rareté 2, 1 emplacement), `mh4u:weapon:9000` rareté NULL, `mh4u:weapon:7000` `jp_only` ; modificateur `mh4u:modifier:attack_up_s` → `mh4u:skill:1` ; recette `mh4u:armor:1914` : Éclat Rathalos ×3.
- Vraie base, set Rathalos Rang Bas Lame (`mh4u:armor_set:327`) : `mh4u:armor:2240` Heaume, `2241` Cotte, `2242` Avant-bras (1 emplacement), `2243` Tassette (1), `2244` Grèves (1) ; chaque pièce défense 23 → 125, résistances 2/0/-2/0/-3 ; total Attaque 15, Feu 7, Restaurer -10 (Kiranico, `https://kiranico.com/fr/mh4u/armure/ensemble/tout`). Paliers : Attaque +1/+2/+3/+4 à 10/15/20/25 (`mh4u:skill:50`/`49`/`48`/`47`), Restauration - à -10 (`mh4u:skill:194`). Joyaux : `mh4u:decoration:1631` « Joyau Attaque 1 » (1 emplacement, Attaque +1, Défense -1), `1632` « Joyau Attaque 2 » (2, Attaque +3, Défense -1). Arme `mh4u:weapon:6705` « Casca Daora » (Volto-hache, 2 emplacements). Modificateurs : `mh4u:modifier:attack_up_m` → `mh4u:skill:49`, `attack_up_l` → `mh4u:skill:48`. `mh4u:armor:2142` « Avant-bras Kut-Ku » : bras, Lame, 0 emplacement.
- Deux modificateurs partagent un talent : `fortify_1` et `fortify_2` → `mh4u:skill:198` (groupe `fortify`, rangs 1 et 2).

## Carte des fichiers

| Fichier | Rôle |
|---|---|
| `app/src/domain/build.ts` | types (Build, Talisman, données), points, Torse +, talents actifs, joyaux, cohérence, défense, résistances, candidats des sélecteurs, nettoyage, lecture du JSON, opérations sur les builds et talismans |
| `app/src/data/queries/builds.ts` | chargement des pièces, armes, joyaux, arbres et paliers ; recette d'une pièce ou d'une arme |
| `app/src/data/userDb.ts` | clés `build.saved` et `build.talismans` |
| `app/src/domain/buildToComparator.ts` | conversion en configuration du comparateur |
| `app/src/modules/builds/BuildsPage.tsx` | écran : en-tête, colonnes, nettoyage au chargement |
| `app/src/modules/builds/GearRow.tsx` | ligne d'un emplacement (sélecteur, rang, points, joyaux, « non forgée ») |
| `app/src/modules/builds/ResultPanel.tsx` | colonne de résultat et envoi au comparateur |
| `app/src/modules/builds/TalismanSection.tsx` | « Mes talismans » |
| `app/src/shell/history.ts`, `app/src/shell/Sidebar.tsx`, `app/src/App.tsx`, `app/src/styles.css` | route, entrée « Builds », branchements |
| `app/src/modules/collection/ArmorTab.tsx`, `CollectionPage.tsx` | bouton « Essayer dans un build » |
| `app/tests/unit/build.test.ts`, `buildQueries.test.ts`, `buildToComparator.test.ts`, `realDb.test.ts` | tests |
| `app/tests/e2e/builds.spec.ts` | bout en bout |

---

### Task 1 : Domaine pur `build.ts` (et recherche sur la limite de talents actifs)

**Files:**
- Create: `app/src/domain/build.ts`
- Test: `app/tests/unit/build.test.ts`
- Modify: `docs/superpowers/specs/2026-11-12-constructeur-build-design.md` (section « Écarts d'implémentation », résultat de la recherche)
- Outil jetable (non commité, `pipeline/sources/` est ignoré) : `pipeline/sources/mh4u/research/fetch.py` (existe depuis le sous-projet 5 ; à recréer tel quel s'il manque)

**Interfaces:**
- Consumes: `ArmorProfile` (`app/src/domain/collectionStats.ts`), `ProgressMap` (`app/src/domain/forgeTypes.ts`).
- Produces:

```ts
export const ARMOR_SLOTS: readonly ["Head", "Body", "Arms", "Waist", "Legs"];
export type ArmorSlotId = "Head" | "Body" | "Arms" | "Waist" | "Legs";
export type GearSlot = "weapon" | ArmorSlotId | "talisman";
export const GEAR_SLOTS: readonly GearSlot[]; // weapon, Head, Body, Arms, Waist, Legs, talisman
export const SLOT_LABELS: Record<GearSlot, string>;
export type HunterProfile = "Blade" | "Gunner";
export type Gender = "Male" | "Female";
export const HUNTER_LABELS: Record<HunterProfile, string>;
export const GENDER_LABELS: Record<Gender, string>;
export type BuildRank = "LR" | "HR" | "G";
export type RankFilter = BuildRank | "all";
export const RANK_LABELS: Record<BuildRank, string>; // Rang Bas, Rang Haut, Rang G
export const ELEMENTS: readonly ["fire", "water", "thunder", "ice", "dragon"];
export type ResElement = (typeof ELEMENTS)[number];
export const ELEMENT_LABELS: Record<ResElement, string>;
export const GUNNER_WEAPON_TYPES: readonly string[];
export const MAX_TALISMAN_POINTS = 20;
export const MAX_TALISMAN_SLOTS = 3;
export const MAX_ACTIVE_SKILLS: number | null; // résultat de la recherche (Step 1)
export interface SkillPoints { treeId: string; points: number }
export type Resistances = Record<ResElement, number | null>;
export interface BuildArmor { id: string; nameFr: string; slot: ArmorSlotId; rank: BuildRank | null; defense: number | null; maxDefense: number | null; res: Resistances; gender: string; hunterType: string; slots: number; jpOnly: boolean; skills: SkillPoints[] }
export interface BuildWeapon { id: string; nameFr: string; type: string; rank: BuildRank | null; slots: number; jpOnly: boolean }
export interface BuildDecoration { id: string; nameFr: string; slots: number; jpOnly: boolean; skills: SkillPoints[] }
export interface SkillThreshold { skillId: string; points: number; nameFr: string }
export interface SkillTree { id: string; nameFr: string; thresholds: SkillThreshold[] }
export interface BuildData { armor: ReadonlyMap<string, BuildArmor>; weapons: ReadonlyMap<string, BuildWeapon>; decorations: ReadonlyMap<string, BuildDecoration>; trees: ReadonlyMap<string, SkillTree>; torsoUpTreeId: string | null }
export interface Talisman { id: string; name: string; skill1: SkillPoints; skill2: SkillPoints | null; slots: number }
export interface Build { id: string; name: string; hunter: HunterProfile; gender: Gender; weaponId: string | null; armor: Record<ArmorSlotId, string | null>; talismanId: string | null; jewels: Record<GearSlot, string[]> }
export interface SavedBuilds { currentId: string | null; forgedOnly: boolean; builds: Build[] }
export const EMPTY_SAVED: SavedBuilds;
export interface ActiveSkill { treeId: string; treeName: string; skillId: string; nameFr: string; threshold: number; total: number; negative: boolean }
export interface NextThreshold { points: number; nameFr: string; missing: number }
export interface TreeLine { treeId: string; treeName: string; total: number; active: ActiveSkill | null; next: NextThreshold | null }
export interface BuildResult { trees: TreeLine[]; active: ActiveSkill[]; defense: { base: number | null; max: number | null }; res: Resistances; warnings: string[] }
export interface PickerFilter { hunter: HunterProfile; gender: Gender; rank: RankFilter; forgedOnly: boolean; showHidden: boolean }
export interface TalismanForm { name: string; tree1: string; points1: string; tree2: string; points2: string; slots: string }
export const EMPTY_TALISMAN_FORM: TalismanForm;
export const signed: (n: number) => string;
export const toPoints: (m: ReadonlyMap<string, number>) => SkillPoints[];
export function isArmorSlot(s: string): s is ArmorSlotId;
export function rankOfRarity(rarity: number | null): BuildRank | null;
export function emptyJewels(): Record<GearSlot, string[]>;
export function newBuild(name: string, hunter: HunterProfile, gender: Gender, id?: string): Build;
export function defaultBuildProfile(p: ArmorProfile): { hunter: HunterProfile; gender: Gender };
export function gearId(build: Build, slot: GearSlot): string | null;
export function slotCount(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): number;
export function usedSlots(ids: readonly string[], data: BuildData): number;
export function freeSlots(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): number;
export function fitJewels(ids: readonly string[], slots: number, data: BuildData): { kept: string[]; unknown: string[]; noRoom: string[] };
export function addJewel(build: Build, slot: GearSlot, decorationId: string, data: BuildData, talismans: readonly Talisman[]): Build | null;
export function removeJewel(build: Build, slot: GearSlot, index: number): Build;
export const jewelRemovedMessage: (name: string, slot: GearSlot) => string;
export function setGear(build: Build, slot: GearSlot, id: string | null, data: BuildData, talismans: readonly Talisman[]): { build: Build; removed: string[] };
export function jewelPoints(ids: readonly string[], data: BuildData): SkillPoints[];
export function isTorsoUp(build: Build, slot: GearSlot, data: BuildData): boolean;
export function elementPoints(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): Map<string, number>;
export function skillTotals(build: Build, data: BuildData, talismans: readonly Talisman[]): Map<string, number>;
export function activeSkill(tree: SkillTree, total: number): ActiveSkill | null;
export function nextThreshold(tree: SkillTree, total: number): NextThreshold | null;
export function treeLineText(l: TreeLine): string;
export function pieceFits(p: { hunterType: string; gender: string }, hunter: HunterProfile, gender: Gender): boolean;
export function weaponFits(w: BuildWeapon, hunter: HunterProfile): boolean;
export function coherenceWarnings(build: Build, data: BuildData): string[];
export function computeBuild(build: Build, data: BuildData, talismans: readonly Talisman[], maxActive?: number | null): BuildResult;
export function armorCandidates(data: BuildData, slot: ArmorSlotId, f: PickerFilter, progress: ProgressMap): BuildArmor[];
export function weaponCandidates(data: BuildData, f: PickerFilter, progress: ProgressMap): BuildWeapon[];
export function jewelCandidates(data: BuildData, free: number): BuildDecoration[];
export function pointsText(points: readonly SkillPoints[], trees: ReadonlyMap<string, SkillTree>): string;
export function sanitizeBuild(build: Build, data: BuildData, talismans: readonly Talisman[]): { build: Build; warnings: string[] };
export function sanitizeSaved(s: SavedBuilds, data: BuildData, talismans: readonly Talisman[]): { saved: SavedBuilds; warnings: string[] };
export function parseSavedBuilds(raw: string | null): { value: SavedBuilds; error: boolean };
export function parseTalismans(raw: string | null): { value: Talisman[]; error: boolean };
export function talismanLabel(t: Talisman, trees: ReadonlyMap<string, SkillTree>): string;
export function talismanToForm(t: Talisman): TalismanForm;
export function talismanFromForm(form: TalismanForm, id?: string): { ok: true; talisman: Talisman } | { ok: false; error: string };
export function upsertTalisman(list: readonly Talisman[], t: Talisman): Talisman[];
export function buildsUsingTalisman(s: SavedBuilds, id: string): number;
export function deleteTalisman(s: SavedBuilds, list: readonly Talisman[], id: string): { saved: SavedBuilds; talismans: Talisman[] };
export function currentBuild(s: SavedBuilds): Build | null;
export function nextBuildName(builds: readonly Build[]): string;
export function addBuild(s: SavedBuilds, b: Build): SavedBuilds;
export function replaceBuild(s: SavedBuilds, b: Build): SavedBuilds;
export function duplicateBuild(s: SavedBuilds, id: string, newId?: string): SavedBuilds;
export function renameBuild(s: SavedBuilds, id: string, name: string): SavedBuilds;
export function deleteBuild(s: SavedBuilds, id: string): SavedBuilds;
export function placeArmorInBuild(s: SavedBuilds, piece: { id: string; slot: ArmorSlotId; hunterType: string }, profile: { hunter: HunterProfile; gender: Gender }, newId?: string): SavedBuilds;
```

- [ ] **Step 1 : recherche — limite du nombre de talents actifs en MH4U**

La spec demande de vérifier et sourcer l'absence de limite. Méthode, dans cet ordre (aucune requête sans cache, au moins 1 s entre requêtes, aucune page anti-robot contournée) :

1. Cache Kiranico FR (aucune requête) : `grep -l -i "talents actifs\|active skills" pipeline/sources/mh4u/kiranico/*.html | head`. Une mention explicite d'une limite (ou de son absence) suffit comme source.
2. Sinon, trouver par recherche web deux pages qui traitent la question pour MH4U (par exemple le wiki Monster Hunter, une page de guide des talents MH4U, un fil de joueurs sur l'assemblage de builds), puis les lire **uniquement** avec l'outil de cache :

```bash
.venv/Scripts/python -I pipeline/sources/mh4u/research/fetch.py "<url 1>" "<url 2>"
```

Si `pipeline/sources/mh4u/research/fetch.py` manque, le créer avec ce contenu (identique au sous-projet 5) :

```python
"""Lecture polie d'une page web pour la recherche (usage personnel) : cache disque, 1 s d'attente avant chaque requête.
Usage : python -I pipeline/sources/mh4u/research/fetch.py <url> [<url>…]  → chemin du fichier en cache."""
import hashlib
import sys
import time
import urllib.request
from pathlib import Path

CACHE = Path(__file__).resolve().parent / "cache"
USER_AGENT = "MonsterHunterAppli-recherche/0.1 (usage personnel, requetes espacees et mises en cache)"


def fetch(url: str) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{hashlib.sha1(url.encode('utf-8')).hexdigest()}.html"
    if path.exists():
        return path
    time.sleep(1.0)
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    path.write_bytes(data)
    with (CACHE / "index.tsv").open("a", encoding="utf-8") as index:
        index.write(f"{path.name}\t{url}\n")
    return path


if __name__ == "__main__":
    for url in sys.argv[1:]:
        print(fetch(url))
```

Une page refusée (403, 429, vérification anti-robot) : ne pas insister, passer à la suivante.

3. Décision :
   - aucune limite (attendu) : `MAX_ACTIVE_SKILLS = null` dans le code du Step 3 et `expect(MAX_ACTIVE_SKILLS).toBeNull();` dans le test du Step 2 (tels qu'écrits ci-dessous) ;
   - limite de N talents : écrire `export const MAX_ACTIVE_SKILLS: number | null = N;` au Step 3 et remplacer l'assertion du test par `expect(MAX_ACTIVE_SKILLS).toBe(N);`. Les talents au-delà de la limite sont retirés dans l'ordre des arbres de la base (le dernier arbre d'abord) ; si la source donne un autre ordre, le noter dans les écarts.
4. Ajouter à la fin de la spec :

```markdown
## Écarts d'implémentation

- Limite de talents actifs (MH4U) : <« aucune limite » ou « N talents »>, d'après <URL ou référence précise>, consultée le <date>. <Si aucune source n'a pu être lue : « non sourcé : aucune limite appliquée ».>
```

(compléter les trois champs entre chevrons avec le résultat réel ; la Task 6 ajoute les autres écarts à cette section).

- [ ] **Step 2 : tests (calculés à la main)**

```ts
// app/tests/unit/build.test.ts
import { describe, expect, it } from "vitest";
import {
  activeSkill, addBuild, addJewel, armorCandidates, buildsUsingTalisman, coherenceWarnings, computeBuild, currentBuild,
  defaultBuildProfile, deleteBuild, deleteTalisman, duplicateBuild, elementPoints, EMPTY_SAVED, fitJewels, freeSlots,
  isTorsoUp, jewelCandidates, MAX_ACTIVE_SKILLS, newBuild, nextBuildName, nextThreshold, parseSavedBuilds, parseTalismans,
  pieceFits, placeArmorInBuild, rankOfRarity, removeJewel, renameBuild, sanitizeBuild, sanitizeSaved, setGear, skillTotals,
  slotCount, talismanFromForm, talismanLabel, talismanToForm, treeLineText, upsertTalisman, weaponCandidates,
  type ArmorSlotId, type Build, type BuildArmor, type BuildData, type BuildDecoration, type BuildWeapon, type GearSlot,
  type PickerFilter, type SkillPoints, type SkillTree, type Talisman,
} from "../../src/domain/build";

const TREES: SkillTree[] = [
  { id: "t:torso", nameFr: "Torse +", thresholds: [{ skillId: "s:torso", points: 1, nameFr: "Torse +" }] },
  { id: "t:atk", nameFr: "Attaque", thresholds: [
    { skillId: "s:atk-1", points: -10, nameFr: "Attaque -1" }, { skillId: "s:atk1", points: 10, nameFr: "Attaque +1" },
    { skillId: "s:atk2", points: 15, nameFr: "Attaque +2" }, { skillId: "s:atk3", points: 20, nameFr: "Attaque +3" },
  ] },
  { id: "t:def", nameFr: "Défense", thresholds: [
    { skillId: "s:def-2", points: -15, nameFr: "Défense -2" }, { skillId: "s:def-1", points: -10, nameFr: "Défense -1" },
    { skillId: "s:def1", points: 10, nameFr: "Défense +1" },
  ] },
  { id: "t:fire", nameFr: "Feu", thresholds: [{ skillId: "s:fire1", points: 10, nameFr: "Attaque Feu +1" }] },
];
const res = (fire: number | null, water: number | null, thunder: number | null, ice: number | null, dragon: number | null) =>
  ({ fire, water, thunder, ice, dragon });
const sp = (treeId: string, points: number): SkillPoints => ({ treeId, points });
const piece = (id: string, nameFr: string, slot: ArmorSlotId, o: Partial<BuildArmor> = {}): BuildArmor => ({
  id, nameFr, slot, rank: "HR", defense: 10, maxDefense: 20, res: res(0, 0, 0, 0, 0), gender: "Both", hunterType: "Blade",
  slots: 0, jpOnly: false, skills: [], ...o,
});
const ARMOR: BuildArmor[] = [
  piece("h1", "Casque A", "Head", { slots: 1, res: res(1, 0, -1, 0, 2), skills: [sp("t:atk", 3), sp("t:def", -2)] }),
  piece("h2", "Casque G", "Head", { rank: "G", slots: 3, skills: [sp("t:atk", 1)] }),
  piece("h3", "Casque JP", "Head", { hunterType: "Both", jpOnly: true }),
  piece("b1", "Plastron A", "Body", { defense: 12, maxDefense: 24, slots: 2, res: res(2, 1, -1, 0, 0), skills: [sp("t:atk", 4), sp("t:fire", 2)] }),
  piece("a1", "Brassards A", "Arms", { res: res(0, 0, 2, 1, -3), skills: [sp("t:atk", 2)] }),
  piece("w1", "Ceinture TU", "Waist", { defense: 8, maxDefense: 16, slots: 1, skills: [sp("t:torso", 1)] }),
  piece("l1", "Jambes TU", "Legs", { defense: 8, maxDefense: 16, skills: [sp("t:torso", 1)] }),
  piece("l2", "Jambes F", "Legs", { gender: "Female", hunterType: "Gunner", defense: null, maxDefense: null, res: res(null, null, null, null, null), skills: [sp("t:def", 3)] }),
];
const DATA: BuildData = {
  armor: new Map(ARMOR.map((a) => [a.id, a])),
  weapons: new Map<string, BuildWeapon>([
    ["wp1", { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "LR", slots: 2, jpOnly: false }],
    ["wp2", { id: "wp2", nameFr: "Arc", type: "bow", rank: "G", slots: 1, jpOnly: false }],
  ]),
  decorations: new Map<string, BuildDecoration>([
    ["d1", { id: "d1", nameFr: "Joyau Attaque 1", slots: 1, jpOnly: false, skills: [sp("t:atk", 1), sp("t:def", -1)] }],
    ["d2", { id: "d2", nameFr: "Joyau Attaque 2", slots: 2, jpOnly: false, skills: [sp("t:atk", 3), sp("t:def", -1)] }],
    ["d3", { id: "d3", nameFr: "Joyau Attaque 3", slots: 3, jpOnly: false, skills: [sp("t:atk", 5), sp("t:def", -1)] }],
    ["dj", { id: "dj", nameFr: "Joyau JP", slots: 1, jpOnly: true, skills: [sp("t:atk", 1)] }],
  ]),
  trees: new Map(TREES.map((t) => [t.id, t])),
  torsoUpTreeId: "t:torso",
};
const TAL: Talisman = { id: "tal", name: "", skill1: sp("t:atk", 4), skill2: sp("t:def", -3), slots: 1 };

function mk(
  armor: Partial<Record<ArmorSlotId, string>>,
  jewels: Partial<Record<GearSlot, string[]>> = {},
  extra: Partial<Pick<Build, "weaponId" | "talismanId" | "hunter" | "gender" | "id" | "name">> = {},
): Build {
  const b = newBuild("Test", "Blade", "Male", "b");
  return { ...b, ...extra, armor: { ...b.armor, ...armor }, jewels: { ...b.jewels, ...jewels } };
}
const totals = (b: Build, t: readonly Talisman[] = []) => Object.fromEntries(skillTotals(b, DATA, t));

describe("points de talent", () => {
  // Attaque : 3 + 1 (casque + joyau) + 4 + 2 (plastron + 2 joyaux) + 2 (bras) + 3 (arme) + 4 + 1 (talisman + joyau) = 20.
  // Défense : -2 - 1 - 2 - 1 - 3 - 1 = -10. Feu : 2.
  const sum = mk({ Head: "h1", Body: "b1", Arms: "a1" }, { weapon: ["d2"], Head: ["d1"], Body: ["d1", "d1"], talisman: ["d1"] },
    { weaponId: "wp1", talismanId: "tal" });

  it("somme des pièces, du talisman et des joyaux", () => {
    expect(totals(sum, [TAL])).toEqual({ "t:atk": 20, "t:def": -10, "t:fire": 2 });
    expect(Object.fromEntries(elementPoints(sum, "Body", DATA, [TAL]))).toEqual({ "t:atk": 6, "t:def": -2, "t:fire": 2 });
    expect(Object.fromEntries(elementPoints(sum, "talisman", DATA, [TAL]))).toEqual({ "t:atk": 5, "t:def": -4 });
  });

  it("résultat : talents actifs, points par arbre, défense et résistances", () => {
    const r = computeBuild(sum, DATA, [TAL]);
    expect(r.active.map((s) => [s.nameFr, s.negative])).toEqual([["Attaque +3", false], ["Défense -1", true]]);
    expect(r.active[0]).toEqual({ treeId: "t:atk", treeName: "Attaque", skillId: "s:atk3", nameFr: "Attaque +3", threshold: 20, total: 20, negative: false });
    expect(r.trees.map(treeLineText)).toEqual(["Attaque 20", "Feu 2/10 : encore 8", "Défense -10"]);
    expect(r.defense).toEqual({ base: 32, max: 64 });
    expect(r.res).toEqual({ fire: 3, water: 1, thunder: 0, ice: 1, dragon: -1 });
    expect(r.warnings).toEqual([]);
  });

  it("build vide", () => {
    expect(computeBuild(mk({}), DATA, [])).toEqual({
      trees: [], active: [], defense: { base: 0, max: 0 }, res: { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 }, warnings: [],
    });
  });
});

describe("Torse +", () => {
  it("une pièce recopie le torse, joyaux du torse compris ; ses propres joyaux comptent", () => {
    const b = mk({ Head: "h1", Body: "b1", Arms: "a1", Waist: "w1" }, { Body: ["d1", "d1"], Waist: ["d1"] });
    // Torse avec joyaux : Attaque 6, Défense -2, Feu 2. Attaque 3 + 6 + 2 + 6 (copie) + 1 (joyau de la taille) = 18.
    expect(totals(b)).toEqual({ "t:atk": 18, "t:def": -7, "t:fire": 4 });
    expect(computeBuild(b, DATA, []).active.map((s) => s.nameFr)).toEqual(["Attaque +2"]);
    expect(isTorsoUp(b, "Waist", DATA)).toBe(true);
    expect(isTorsoUp(b, "Body", DATA)).toBe(false);
    expect(isTorsoUp(b, "Head", DATA)).toBe(false);
  });
  it("deux pièces recopient chacune le torse une fois ; l'arbre Torse + n'est jamais compté", () => {
    const b = mk({ Head: "h1", Body: "b1", Arms: "a1", Waist: "w1", Legs: "l1" }, { Body: ["d1", "d1"], Waist: ["d1"] });
    expect(totals(b)).toEqual({ "t:atk": 24, "t:def": -9, "t:fire": 6 });
    expect(computeBuild(b, DATA, []).active.map((s) => s.nameFr)).toEqual(["Attaque +3"]);
  });
  it("sans torse, une pièce Torse + n'apporte rien", () => {
    expect(totals(mk({ Waist: "w1" }))).toEqual({});
  });
});

describe("paliers", () => {
  const atk = TREES[1];
  const def = TREES[2];
  it("seuils positifs et négatifs, palier le plus haut atteint", () => {
    expect(activeSkill(atk, 9)).toBeNull();
    expect(activeSkill(atk, 14)!.skillId).toBe("s:atk1");
    expect(activeSkill(atk, 15)!.skillId).toBe("s:atk2");
    expect(activeSkill(atk, 25)!.skillId).toBe("s:atk3");
    expect(activeSkill(atk, -9)).toBeNull();
    expect(activeSkill(atk, -10)).toMatchObject({ skillId: "s:atk-1", negative: true, threshold: -10, total: -10 });
    expect(activeSkill(def, -12)!.skillId).toBe("s:def-1");
    expect(activeSkill(def, -16)!.skillId).toBe("s:def-2");
  });
  it("distance au prochain palier (totaux positifs seulement)", () => {
    expect(nextThreshold(atk, 13)).toEqual({ points: 15, nameFr: "Attaque +2", missing: 2 });
    expect(nextThreshold(atk, 20)).toBeNull();
    expect(nextThreshold(atk, -3)).toBeNull();
    expect(treeLineText({ treeId: "t:atk", treeName: "Attaque", total: 13, active: activeSkill(atk, 13), next: nextThreshold(atk, 13) }))
      .toBe("Attaque 13/15 : encore 2");
  });
  it("limite de talents actifs", () => {
    expect(MAX_ACTIVE_SKILLS).toBeNull();
    const b = mk({ Head: "h1", Body: "b1", Arms: "a1" }, { weapon: ["d2"], Head: ["d1"], Body: ["d1", "d1"], talisman: ["d1"] },
      { weaponId: "wp1", talismanId: "tal" });
    const r = computeBuild(b, DATA, [TAL], 1);
    expect(r.active.map((s) => s.nameFr)).toEqual(["Attaque +3"]);
    expect(r.warnings).toEqual(["Limite de 1 talents actifs dépassée, sans effet en jeu : Défense -1."]);
  });
});

describe("joyaux", () => {
  const h2 = mk({ Head: "h2" });
  it("tailles 1, 2 et 3 ; refus faute de place", () => {
    expect(slotCount(h2, "Head", DATA, [])).toBe(3);
    const big = addJewel(h2, "Head", "d3", DATA, [])!;
    expect(big.jewels.Head).toEqual(["d3"]);
    expect(addJewel(big, "Head", "d1", DATA, [])).toBeNull();
    const mid = addJewel(h2, "Head", "d2", DATA, [])!;
    expect(freeSlots(mid, "Head", DATA, [])).toBe(1);
    const full = addJewel(mid, "Head", "d1", DATA, [])!;
    expect(full.jewels.Head).toEqual(["d2", "d1"]);
    expect(addJewel(full, "Head", "d1", DATA, [])).toBeNull();
    let small: Build = h2;
    for (let i = 0; i < 3; i++) small = addJewel(small, "Head", "d1", DATA, [])!;
    expect(small.jewels.Head).toEqual(["d1", "d1", "d1"]);
    expect(addJewel(small, "Head", "d1", DATA, [])).toBeNull();
  });
  it("arme, talisman, élément vide, joyau jp_only", () => {
    const sword = mk({}, {}, { weaponId: "wp1" });
    expect(addJewel(sword, "weapon", "d3", DATA, [])).toBeNull();
    expect(addJewel(sword, "weapon", "d2", DATA, [])!.jewels.weapon).toEqual(["d2"]);
    const charm = mk({}, {}, { talismanId: "tal" });
    expect(addJewel(charm, "talisman", "d1", DATA, [TAL])!.jewels.talisman).toEqual(["d1"]);
    expect(addJewel(charm, "talisman", "d2", DATA, [TAL])).toBeNull();
    expect(addJewel(mk({}), "Arms", "d1", DATA, [])).toBeNull();
    expect(addJewel(h2, "Head", "dj", DATA, [])).toBeNull();
    expect(jewelCandidates(DATA, 2).map((d) => d.id)).toEqual(["d1", "d2"]);
  });
  it("retirer, garder ceux qui tiennent quand la pièce change", () => {
    expect(removeJewel(mk({ Head: "h2" }, { Head: ["d1", "d2"] }), "Head", 0).jewels.Head).toEqual(["d2"]);
    const r = setGear(mk({ Head: "h2" }, { Head: ["d2", "d1"] }), "Head", "h1", DATA, []);
    expect(r.build.armor.Head).toBe("h1");
    expect(r.build.jewels.Head).toEqual(["d1"]);
    expect(r.removed).toEqual(["Joyau Attaque 2"]);
    expect(setGear(mk({ Head: "h2" }, { Head: ["d2", "d1"] }), "Head", null, DATA, []).removed).toEqual(["Joyau Attaque 2", "Joyau Attaque 1"]);
    expect(fitJewels(["d2", "zz", "d1", "d1"], 2, DATA)).toEqual({ kept: ["d2"], unknown: ["zz"], noRoom: ["d1", "d1"] });
  });
});

describe("cohérence et sélecteurs", () => {
  it("profil et sexe : signalés, le build reste calculé", () => {
    const b = mk({ Legs: "l2" }, {}, { weaponId: "wp2" });
    expect(coherenceWarnings(b, DATA)).toEqual([
      "« Arc » : arme d'Artilleur avec le profil Lame.",
      "« Jambes F » : pièce réservée aux Artilleurs.",
      "« Jambes F » : pièce réservée aux femmes.",
    ]);
    const r = computeBuild(b, DATA, []);
    expect(r.warnings).toHaveLength(3);
    expect(r.trees.map(treeLineText)).toEqual(["Défense 3/10 : encore 7"]);
    expect(r.defense).toEqual({ base: null, max: null });
    expect(r.res).toEqual({ fire: null, water: null, thunder: null, ice: null, dragon: null });
    expect(coherenceWarnings({ ...b, hunter: "Gunner", gender: "Female" }, DATA)).toEqual([]);
    expect(pieceFits({ hunterType: "Both", gender: "" }, "Gunner", "Male")).toBe(true);
  });
  it("candidats : profil, sexe, rang, forgées, contenu masqué", () => {
    const f: PickerFilter = { hunter: "Blade", gender: "Male", rank: "all", forgedOnly: false, showHidden: false };
    const ids = (list: { id: string }[]) => list.map((x) => x.id);
    expect(ids(armorCandidates(DATA, "Head", f, new Map()))).toEqual(["h1", "h2"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, rank: "G" }, new Map()))).toEqual(["h2"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, forgedOnly: true }, new Map([["h2", "forged" as const], ["h1", "goal" as const]])))).toEqual(["h2"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, showHidden: true }, new Map()))).toEqual(["h1", "h2", "h3"]);
    expect(ids(armorCandidates(DATA, "Head", { ...f, hunter: "Gunner" }, new Map()))).toEqual([]);
    expect(ids(armorCandidates(DATA, "Legs", f, new Map()))).toEqual(["l1"]);
    expect(ids(weaponCandidates(DATA, f, new Map()))).toEqual(["wp1"]);
    expect(ids(weaponCandidates(DATA, { ...f, hunter: "Gunner" }, new Map()))).toEqual(["wp2"]);
    expect(ids(weaponCandidates(DATA, { ...f, rank: "G" }, new Map()))).toEqual([]);
    expect([rankOfRarity(null), rankOfRarity(3), rankOfRarity(4), rankOfRarity(7), rankOfRarity(8)]).toEqual([null, "LR", "HR", "HR", "G"]);
  });
});

describe("nettoyage", () => {
  it("élément disparu, pièce au mauvais emplacement, talisman supprimé, joyaux inconnus ou sans place", () => {
    const b = mk({ Head: "h1", Arms: "h2" }, { Head: ["d2", "d1"], Body: ["zz"] }, { weaponId: "gone", talismanId: "deleted" });
    const r = sanitizeBuild(b, DATA, [TAL]);
    expect(r.warnings).toEqual([
      "Arme disparue de la base (gone) : emplacement vidé.",
      "Bras : pièce disparue de la base (h2), emplacement vidé.",
      "Talisman supprimé : emplacement vidé.",
      "Joyau « Joyau Attaque 2 » retiré (Tête) : plus de place.",
      "Joyau disparu de la base (zz) : retiré.",
    ]);
    expect(r.build).toEqual({ ...b, weaponId: null, talismanId: null, armor: { ...b.armor, Arms: null }, jewels: { ...b.jewels, Head: ["d1"], Body: [] } });
    const saved = addBuild(EMPTY_SAVED, b);
    const s = sanitizeSaved(saved, DATA, [TAL]);
    expect(s.warnings[0]).toBe("« Test » : Arme disparue de la base (gone) : emplacement vidé.");
    expect(s.saved.builds[0]).toEqual(r.build);
    const clean = addBuild(EMPTY_SAVED, mk({ Head: "h1" }, { Head: ["d1"] }));
    expect(sanitizeSaved(clean, DATA, []).saved).toBe(clean);
  });
});

describe("lecture du JSON enregistré", () => {
  const valid = mk({ Head: "h1" }, { Head: ["d1"] });
  it("builds", () => {
    expect(parseSavedBuilds(null)).toEqual({ value: EMPTY_SAVED, error: false });
    const saved = { ...addBuild(EMPTY_SAVED, valid), forgedOnly: true };
    expect(parseSavedBuilds(JSON.stringify(saved))).toEqual({ value: saved, error: false });
    const partial = { id: "x", name: "X", hunter: "Gunner", gender: "Female", weaponId: null, talismanId: null, armor: { Head: "h1" }, jewels: { Head: ["d1"] } };
    const p = parseSavedBuilds(JSON.stringify({ currentId: "x", builds: [partial] }));
    expect(p.error).toBe(false);
    expect(p.value).toEqual({
      currentId: "x", forgedOnly: false,
      builds: [{ ...partial, armor: { Head: "h1", Body: null, Arms: null, Waist: null, Legs: null }, jewels: { weapon: [], Head: ["d1"], Body: [], Arms: [], Waist: [], Legs: [], talisman: [] } }],
    });
    const raw = JSON.stringify({ currentId: "absent", forgedOnly: false, builds: [
      valid, { ...valid, id: "y", name: " " }, { ...valid, id: "z", hunter: "Both" }, 42, { ...valid }, { ...valid, id: "w", jewels: { Head: [1] } },
    ] });
    expect(parseSavedBuilds(raw)).toEqual({ value: { currentId: "b", forgedOnly: false, builds: [valid] }, error: true });
    expect(parseSavedBuilds("{oups")).toEqual({ value: EMPTY_SAVED, error: true });
    expect(parseSavedBuilds("[1]")).toEqual({ value: EMPTY_SAVED, error: true });
    expect(parseSavedBuilds('{"builds": 3}')).toEqual({ value: EMPTY_SAVED, error: true });
  });
  it("talismans", () => {
    expect(parseTalismans(null)).toEqual({ value: [], error: false });
    const other: Talisman = { id: "t2", name: "Mon talisman", skill1: sp("t:fire", 7), skill2: null, slots: 0 };
    expect(parseTalismans(JSON.stringify([TAL, other]))).toEqual({ value: [TAL, other], error: false });
    const noSecond = { id: "t3", name: "", skill1: sp("t:atk", 2), slots: 3 };
    expect(parseTalismans(JSON.stringify([noSecond]))).toEqual({ value: [{ ...noSecond, skill2: null }], error: false });
    const bad = [
      { ...TAL, id: "a", skill1: sp("t:atk", 0) }, { ...TAL, id: "b", slots: 4 }, { ...TAL, id: "c", skill2: sp("t:def", 21) },
      { ...TAL, id: "d", skill1: sp("t:atk", 2.5) }, { ...TAL, id: "" }, TAL, TAL,
    ];
    expect(parseTalismans(JSON.stringify(bad))).toEqual({ value: [TAL], error: true });
    expect(parseTalismans("{")).toEqual({ value: [], error: true });
  });
});

describe("talismans", () => {
  it("libellé", () => {
    expect(talismanLabel(TAL, DATA.trees)).toBe("Attaque +4, Défense -3, 1 emplacement");
    expect(talismanLabel({ ...TAL, name: " Chance ", slots: 2 }, DATA.trees)).toBe("Chance (Attaque +4, Défense -3, 2 emplacements)");
    expect(talismanLabel({ ...TAL, skill2: null, slots: 0 }, DATA.trees)).toBe("Attaque +4");
  });
  it("formulaire", () => {
    expect(talismanFromForm({ name: " Chance ", tree1: "t:atk", points1: "+5", tree2: "t:def", points2: "-3", slots: "2" }, "x")).toEqual({
      ok: true, talisman: { id: "x", name: "Chance", skill1: sp("t:atk", 5), skill2: sp("t:def", -3), slots: 2 },
    });
    expect(talismanFromForm({ name: "", tree1: "t:atk", points1: "5", tree2: "", points2: "abc", slots: "0" }, "y")).toEqual({
      ok: true, talisman: { id: "y", name: "", skill1: sp("t:atk", 5), skill2: null, slots: 0 },
    });
    const err = (patch: Partial<Parameters<typeof talismanFromForm>[0]>) =>
      talismanFromForm({ name: "", tree1: "t:atk", points1: "5", tree2: "", points2: "", slots: "0", ...patch });
    expect(err({ tree1: "" })).toEqual({ ok: false, error: "Choisir le talent principal." });
    expect(err({ points1: "0" })).toEqual({ ok: false, error: "Points du talent principal : entier non nul de -20 à 20." });
    expect(err({ points1: "abc" })).toEqual({ ok: false, error: "Points du talent principal : entier non nul de -20 à 20." });
    expect(err({ tree2: "t:atk", points2: "2" })).toEqual({ ok: false, error: "Les deux talents doivent être différents." });
    expect(err({ tree2: "t:def", points2: "" })).toEqual({ ok: false, error: "Points du second talent : entier non nul de -20 à 20." });
    expect(talismanToForm(TAL)).toEqual({ name: "", tree1: "t:atk", points1: "4", tree2: "t:def", points2: "-3", slots: "1" });
  });
  it("ajout, modification, suppression d'un talisman utilisé", () => {
    const other: Talisman = { ...TAL, id: "t2" };
    expect(upsertTalisman([TAL], other)).toEqual([TAL, other]);
    expect(upsertTalisman([TAL, other], { ...TAL, slots: 3 })).toEqual([{ ...TAL, slots: 3 }, other]);
    const used = mk({}, { talisman: ["d1"] }, { talismanId: "tal", id: "u" });
    const free = mk({}, {}, { id: "f" });
    const saved = addBuild(addBuild(EMPTY_SAVED, used), free);
    expect(buildsUsingTalisman(saved, "tal")).toBe(1);
    const r = deleteTalisman(saved, [TAL, other], "tal");
    expect(r.talismans).toEqual([other]);
    expect(r.saved.builds[0]).toEqual({ ...used, talismanId: null, jewels: { ...used.jewels, talisman: [] } });
    expect(r.saved.builds[1]).toBe(free);
  });
});

describe("builds enregistrés", () => {
  const a = mk({}, {}, { id: "A", name: "Build 1" });
  const b = mk({ Head: "h1" }, { Head: ["d1"] }, { id: "B", name: "Build 3" });
  const c = mk({}, {}, { id: "C", name: "C" });
  it("nom, ajout, duplication, renommage", () => {
    expect(nextBuildName([])).toBe("Build 1");
    expect(nextBuildName([a, b])).toBe("Build 2");
    const s = addBuild(addBuild(EMPTY_SAVED, a), b);
    expect(s.currentId).toBe("B");
    expect(currentBuild(s)).toBe(b);
    const d = duplicateBuild(s, "B", "B2");
    expect(d.builds.map((x) => x.name)).toEqual(["Build 1", "Build 3", "Build 3 (copie)"]);
    expect(d.currentId).toBe("B2");
    expect(d.builds[2].jewels.Head).toEqual(["d1"]);
    expect(d.builds[2].jewels.Head).not.toBe(b.jewels.Head);
    expect(renameBuild(s, "A", "  Nouveau nom ").builds[0].name).toBe("Nouveau nom");
    expect(renameBuild(s, "A", "   ")).toBe(s);
  });
  it("suppression : le build courant passe au voisin", () => {
    const s = { ...addBuild(addBuild(addBuild(EMPTY_SAVED, a), b), c), currentId: "B" };
    expect(deleteBuild(s, "B")).toMatchObject({ currentId: "C", builds: [a, c] });
    expect(deleteBuild({ ...s, currentId: "C" }, "C").currentId).toBe("B");
    expect(deleteBuild(s, "A").currentId).toBe("B");
    expect(deleteBuild(addBuild(EMPTY_SAVED, a), "A")).toEqual({ ...EMPTY_SAVED, builds: [] });
  });
  it("« Essayer dans un build » : build courant, sinon nouveau build au profil de la pièce", () => {
    const fresh = placeArmorInBuild(EMPTY_SAVED, { id: "l2", slot: "Legs", hunterType: "Gunner" }, { hunter: "Blade", gender: "Male" }, "n");
    expect(fresh.currentId).toBe("n");
    expect(fresh.builds[0]).toMatchObject({ id: "n", name: "Build 1", hunter: "Gunner", gender: "Male", armor: { Legs: "l2" } });
    const s = addBuild(EMPTY_SAVED, b);
    const placed = placeArmorInBuild(s, { id: "h2", slot: "Head", hunterType: "Blade" }, { hunter: "Blade", gender: "Male" });
    expect(placed.builds).toHaveLength(1);
    expect(placed.builds[0].armor.Head).toBe("h2");
    expect(placed.builds[0].jewels.Head).toEqual(["d1"]);
    expect(defaultBuildProfile({ hunter: "Both", gender: "Female" })).toEqual({ hunter: "Blade", gender: "Female" });
  });
});
```

Run (dans `app/`) : `npm test -- tests/unit/build.test.ts` → FAIL (module introuvable).

- [ ] **Step 3 : implémentation**

```ts
// app/src/domain/build.ts
import type { ArmorProfile } from "./collectionStats";
import type { ProgressMap } from "./forgeTypes";

export const ARMOR_SLOTS = ["Head", "Body", "Arms", "Waist", "Legs"] as const;
export type ArmorSlotId = (typeof ARMOR_SLOTS)[number];
export type GearSlot = "weapon" | ArmorSlotId | "talisman";
export const GEAR_SLOTS: readonly GearSlot[] = ["weapon", ...ARMOR_SLOTS, "talisman"];
export const SLOT_LABELS: Record<GearSlot, string> = {
  weapon: "Arme", Head: "Tête", Body: "Torse", Arms: "Bras", Waist: "Taille", Legs: "Jambes", talisman: "Talisman",
};
export type HunterProfile = "Blade" | "Gunner";
export type Gender = "Male" | "Female";
export const HUNTER_LABELS: Record<HunterProfile, string> = { Blade: "Lame", Gunner: "Artilleur" };
export const GENDER_LABELS: Record<Gender, string> = { Male: "Homme", Female: "Femme" };
export type BuildRank = "LR" | "HR" | "G";
export type RankFilter = BuildRank | "all";
export const RANK_LABELS: Record<BuildRank, string> = { LR: "Rang Bas", HR: "Rang Haut", G: "Rang G" };
export const ELEMENTS = ["fire", "water", "thunder", "ice", "dragon"] as const;
export type ResElement = (typeof ELEMENTS)[number];
export const ELEMENT_LABELS: Record<ResElement, string> = { fire: "Feu", water: "Eau", thunder: "Foudre", ice: "Glace", dragon: "Dragon" };
export const GUNNER_WEAPON_TYPES: readonly string[] = ["bow", "light_bowgun", "heavy_bowgun"];
export const MAX_TALISMAN_POINTS = 20;
export const MAX_TALISMAN_SLOTS = 3;
/** Nombre maximal de talents actifs en MH4U (null : aucune limite) ; source : spec, « Écarts d'implémentation ». */
export const MAX_ACTIVE_SKILLS: number | null = null;

export interface SkillPoints { treeId: string; points: number }
export type Resistances = Record<ResElement, number | null>;
export interface BuildArmor {
  id: string; nameFr: string; slot: ArmorSlotId; rank: BuildRank | null; defense: number | null; maxDefense: number | null;
  res: Resistances; gender: string; hunterType: string; slots: number; jpOnly: boolean; skills: SkillPoints[];
}
export interface BuildWeapon { id: string; nameFr: string; type: string; rank: BuildRank | null; slots: number; jpOnly: boolean }
export interface BuildDecoration { id: string; nameFr: string; slots: number; jpOnly: boolean; skills: SkillPoints[] }
export interface SkillThreshold { skillId: string; points: number; nameFr: string }
export interface SkillTree { id: string; nameFr: string; thresholds: SkillThreshold[] }
export interface BuildData {
  armor: ReadonlyMap<string, BuildArmor>;
  weapons: ReadonlyMap<string, BuildWeapon>;
  decorations: ReadonlyMap<string, BuildDecoration>;
  trees: ReadonlyMap<string, SkillTree>;
  torsoUpTreeId: string | null;
}
export interface Talisman { id: string; name: string; skill1: SkillPoints; skill2: SkillPoints | null; slots: number }
export interface Build {
  id: string; name: string; hunter: HunterProfile; gender: Gender; weaponId: string | null;
  armor: Record<ArmorSlotId, string | null>; talismanId: string | null; jewels: Record<GearSlot, string[]>;
}
export interface SavedBuilds { currentId: string | null; forgedOnly: boolean; builds: Build[] }
export const EMPTY_SAVED: SavedBuilds = { currentId: null, forgedOnly: false, builds: [] };

const makeId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `b${Date.now()}${Math.random()}`);
const byFr = (a: string, b: string) => a.localeCompare(b, "fr");
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
export const toPoints = (m: ReadonlyMap<string, number>): SkillPoints[] => [...m].map(([treeId, points]) => ({ treeId, points }));

export function isArmorSlot(s: string): s is ArmorSlotId {
  return (ARMOR_SLOTS as readonly string[]).includes(s);
}

/** Rang d'après la rareté (règle des sets d'armure : 1–3 Rang Bas, 4–7 Rang Haut, 8 et plus Rang G). */
export function rankOfRarity(rarity: number | null): BuildRank | null {
  if (rarity === null) return null;
  return rarity <= 3 ? "LR" : rarity <= 7 ? "HR" : "G";
}

export function emptyJewels(): Record<GearSlot, string[]> {
  return { weapon: [], Head: [], Body: [], Arms: [], Waist: [], Legs: [], talisman: [] };
}

export function newBuild(name: string, hunter: HunterProfile, gender: Gender, id: string = makeId()): Build {
  return {
    id, name, hunter, gender, weaponId: null, armor: { Head: null, Body: null, Arms: null, Waist: null, Legs: null },
    talismanId: null, jewels: emptyJewels(),
  };
}

export function defaultBuildProfile(p: ArmorProfile): { hunter: HunterProfile; gender: Gender } {
  return { hunter: p.hunter === "Gunner" ? "Gunner" : "Blade", gender: p.gender };
}

export function gearId(build: Build, slot: GearSlot): string | null {
  return slot === "weapon" ? build.weaponId : slot === "talisman" ? build.talismanId : build.armor[slot];
}

function withGear(build: Build, slot: GearSlot, id: string | null): Build {
  if (slot === "weapon") return { ...build, weaponId: id };
  if (slot === "talisman") return { ...build, talismanId: id };
  return { ...build, armor: { ...build.armor, [slot]: id } };
}

/** Emplacements de joyaux d'un élément (0 si vide ou introuvable). */
export function slotCount(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): number {
  const id = gearId(build, slot);
  if (id === null) return 0;
  if (slot === "weapon") return data.weapons.get(id)?.slots ?? 0;
  if (slot === "talisman") return talismans.find((t) => t.id === id)?.slots ?? 0;
  return data.armor.get(id)?.slots ?? 0;
}

export function usedSlots(ids: readonly string[], data: BuildData): number {
  return ids.reduce((n, id) => n + (data.decorations.get(id)?.slots ?? 0), 0);
}

export function freeSlots(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): number {
  return Math.max(0, slotCount(build, slot, data, talismans) - usedSlots(build.jewels[slot], data));
}

/** Joyaux gardés dans l'ordre tant qu'ils tiennent ; inconnus et sans place à part. */
export function fitJewels(ids: readonly string[], slots: number, data: BuildData): { kept: string[]; unknown: string[]; noRoom: string[] } {
  const kept: string[] = [];
  const unknown: string[] = [];
  const noRoom: string[] = [];
  let used = 0;
  for (const id of ids) {
    const d = data.decorations.get(id);
    if (!d) unknown.push(id);
    else if (used + d.slots <= slots) {
      kept.push(id);
      used += d.slots;
    } else noRoom.push(id);
  }
  return { kept, unknown, noRoom };
}

/** Un joyau de taille N consomme N emplacements du même élément ; null s'il ne tient pas (ou s'il est jp_only). */
export function addJewel(build: Build, slot: GearSlot, decorationId: string, data: BuildData, talismans: readonly Talisman[]): Build | null {
  const d = data.decorations.get(decorationId);
  if (!d || d.jpOnly || d.slots > freeSlots(build, slot, data, talismans)) return null;
  return { ...build, jewels: { ...build.jewels, [slot]: [...build.jewels[slot], decorationId] } };
}

export function removeJewel(build: Build, slot: GearSlot, index: number): Build {
  return { ...build, jewels: { ...build.jewels, [slot]: build.jewels[slot].filter((_, i) => i !== index) } };
}

export const jewelRemovedMessage = (name: string, slot: GearSlot) => `Joyau « ${name} » retiré (${SLOT_LABELS[slot]}) : plus de place.`;

/** Change l'élément d'un emplacement ; les joyaux qui ne tiennent plus sont retirés (noms renvoyés). */
export function setGear(build: Build, slot: GearSlot, id: string | null, data: BuildData, talismans: readonly Talisman[]): { build: Build; removed: string[] } {
  const next = withGear(build, slot, id);
  const fit = fitJewels(next.jewels[slot], slotCount(next, slot, data, talismans), data);
  const removed = [...fit.noRoom.map((j) => data.decorations.get(j)?.nameFr ?? j), ...fit.unknown];
  return { build: { ...next, jewels: { ...next.jewels, [slot]: fit.kept } }, removed };
}

function add(target: Map<string, number>, skills: readonly SkillPoints[]): void {
  for (const s of skills) target.set(s.treeId, (target.get(s.treeId) ?? 0) + s.points);
}

export function jewelPoints(ids: readonly string[], data: BuildData): SkillPoints[] {
  return ids.flatMap((id) => data.decorations.get(id)?.skills ?? []);
}

function ownSkills(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): readonly SkillPoints[] {
  const id = gearId(build, slot);
  if (id === null || slot === "weapon") return [];
  if (slot === "talisman") {
    const t = talismans.find((x) => x.id === id);
    return t ? (t.skill2 ? [t.skill1, t.skill2] : [t.skill1]) : [];
  }
  return data.armor.get(id)?.skills ?? [];
}

/** Pièce d'armure (hors torse) portant des points dans l'arbre Torse +. */
export function isTorsoUp(build: Build, slot: GearSlot, data: BuildData): boolean {
  if (slot === "weapon" || slot === "talisman" || slot === "Body" || data.torsoUpTreeId === null) return false;
  const id = build.armor[slot];
  const piece = id ? data.armor.get(id) : undefined;
  return piece !== undefined && piece.skills.some((s) => s.treeId === data.torsoUpTreeId);
}

/** Points d'un élément : ses propres points (hors Torse +) et ceux de ses joyaux. */
export function elementPoints(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): Map<string, number> {
  const m = new Map<string, number>();
  add(m, ownSkills(build, slot, data, talismans).filter((s) => s.treeId !== data.torsoUpTreeId));
  add(m, jewelPoints(build.jewels[slot], data));
  return m;
}

/** Totaux par arbre ; une pièce Torse + recopie le torse (joyaux du torse compris) au lieu de ses propres points. */
export function skillTotals(build: Build, data: BuildData, talismans: readonly Talisman[]): Map<string, number> {
  const totals = new Map<string, number>();
  const body = toPoints(elementPoints(build, "Body", data, talismans));
  for (const slot of GEAR_SLOTS) {
    if (isTorsoUp(build, slot, data)) {
      add(totals, body);
      add(totals, jewelPoints(build.jewels[slot], data));
    } else add(totals, toPoints(elementPoints(build, slot, data, talismans)));
  }
  for (const [k, v] of totals) if (v === 0) totals.delete(k);
  return totals;
}

export interface ActiveSkill { treeId: string; treeName: string; skillId: string; nameFr: string; threshold: number; total: number; negative: boolean }
export interface NextThreshold { points: number; nameFr: string; missing: number }
export interface TreeLine { treeId: string; treeName: string; total: number; active: ActiveSkill | null; next: NextThreshold | null }
export interface BuildResult {
  trees: TreeLine[];
  active: ActiveSkill[];
  defense: { base: number | null; max: number | null };
  res: Resistances;
  warnings: string[];
}

/** Palier le plus haut atteint (seuil positif : total ≥ seuil) ou le plus bas atteint (seuil négatif : total ≤ seuil). */
export function activeSkill(tree: SkillTree, total: number): ActiveSkill | null {
  let best: SkillThreshold | null = null;
  for (const t of tree.thresholds) {
    if (t.points === 0) continue;
    const reached = t.points > 0 ? total >= t.points : total <= t.points;
    if (reached && (best === null || Math.abs(t.points) > Math.abs(best.points))) best = t;
  }
  return best === null
    ? null
    : { treeId: tree.id, treeName: tree.nameFr, skillId: best.skillId, nameFr: best.nameFr, threshold: best.points, total, negative: best.points < 0 };
}

/** Prochain palier positif au-dessus du total (totaux positifs seulement). */
export function nextThreshold(tree: SkillTree, total: number): NextThreshold | null {
  if (total <= 0) return null;
  const up = tree.thresholds.filter((t) => t.points > total).sort((a, b) => a.points - b.points)[0];
  return up ? { points: up.points, nameFr: up.nameFr, missing: up.points - total } : null;
}

/** « Attaque 13/15 : encore 2 » ; sans palier suivant : « Attaque 25 ». */
export function treeLineText(l: TreeLine): string {
  return l.next ? `${l.treeName} ${l.total}/${l.next.points} : encore ${l.next.missing}` : `${l.treeName} ${l.total}`;
}

export function pieceFits(p: { hunterType: string; gender: string }, hunter: HunterProfile, gender: Gender): boolean {
  const hunterOk = p.hunterType === "Both" || p.hunterType === "" || p.hunterType === hunter;
  const genderOk = p.gender === "Both" || p.gender === "" || p.gender === gender;
  return hunterOk && genderOk;
}

export function weaponFits(w: BuildWeapon, hunter: HunterProfile): boolean {
  return GUNNER_WEAPON_TYPES.includes(w.type) === (hunter === "Gunner");
}

export function coherenceWarnings(build: Build, data: BuildData): string[] {
  const out: string[] = [];
  const w = build.weaponId ? data.weapons.get(build.weaponId) : undefined;
  if (w && !weaponFits(w, build.hunter)) {
    out.push(`« ${w.nameFr} » : arme ${build.hunter === "Blade" ? "d'Artilleur" : "de Lame"} avec le profil ${HUNTER_LABELS[build.hunter]}.`);
  }
  for (const s of ARMOR_SLOTS) {
    const id = build.armor[s];
    const p = id ? data.armor.get(id) : undefined;
    if (!p) continue;
    if (!pieceFits({ hunterType: p.hunterType, gender: "Both" }, build.hunter, build.gender)) {
      out.push(`« ${p.nameFr} » : pièce réservée aux ${p.hunterType === "Blade" ? "Lames" : "Artilleurs"}.`);
    }
    if (!pieceFits({ hunterType: "Both", gender: p.gender }, build.hunter, build.gender)) {
      out.push(`« ${p.nameFr} » : pièce réservée aux ${p.gender === "Female" ? "femmes" : "hommes"}.`);
    }
  }
  return out;
}

/** Valeur inconnue (NULL) d'une pièce portée → somme inconnue. */
function sumKnown(values: (number | null)[]): number | null {
  return values.some((v) => v === null) ? null : values.reduce<number>((a, v) => a + (v ?? 0), 0);
}

export function computeBuild(build: Build, data: BuildData, talismans: readonly Talisman[], maxActive: number | null = MAX_ACTIVE_SKILLS): BuildResult {
  const trees: TreeLine[] = [...skillTotals(build, data, talismans)]
    .map(([treeId, total]): TreeLine => {
      const tree = data.trees.get(treeId);
      return tree
        ? { treeId, treeName: tree.nameFr, total, active: activeSkill(tree, total), next: nextThreshold(tree, total) }
        : { treeId, treeName: treeId, total, active: null, next: null };
    })
    .sort((a, b) => b.total - a.total || byFr(a.treeName, b.treeName));
  let reached = trees.flatMap((t) => (t.active ? [t.active] : []));
  const warnings = coherenceWarnings(build, data);
  if (maxActive !== null && reached.length > maxActive) {
    const order = [...data.trees.keys()];
    const byTree = [...reached].sort((a, b) => order.indexOf(a.treeId) - order.indexOf(b.treeId));
    warnings.push(`Limite de ${maxActive} talents actifs dépassée, sans effet en jeu : ${byTree.slice(maxActive).map((s) => s.nameFr).join(", ")}.`);
    reached = byTree.slice(0, maxActive);
  }
  const active = [
    ...reached.filter((s) => !s.negative).sort((a, b) => byFr(a.nameFr, b.nameFr)),
    ...reached.filter((s) => s.negative).sort((a, b) => byFr(a.nameFr, b.nameFr)),
  ];
  const pieces = ARMOR_SLOTS.flatMap((s) => {
    const id = build.armor[s];
    const p = id ? data.armor.get(id) : undefined;
    return p ? [p] : [];
  });
  const res = Object.fromEntries(ELEMENTS.map((e) => [e, sumKnown(pieces.map((p) => p.res[e]))])) as Resistances;
  return {
    trees, active, res, warnings,
    defense: { base: sumKnown(pieces.map((p) => p.defense)), max: sumKnown(pieces.map((p) => p.maxDefense)) },
  };
}

export interface PickerFilter { hunter: HunterProfile; gender: Gender; rank: RankFilter; forgedOnly: boolean; showHidden: boolean }

const keep = (x: { id: string; rank: BuildRank | null; jpOnly: boolean }, f: PickerFilter, progress: ProgressMap) =>
  (f.showHidden || !x.jpOnly) && (f.rank === "all" || x.rank === f.rank) && (!f.forgedOnly || progress.get(x.id) === "forged");

/** Pièces proposées pour un emplacement : compatibles avec le profil et le sexe, filtres appliqués, triées par nom. */
export function armorCandidates(data: BuildData, slot: ArmorSlotId, f: PickerFilter, progress: ProgressMap): BuildArmor[] {
  return [...data.armor.values()]
    .filter((p) => p.slot === slot && pieceFits(p, f.hunter, f.gender) && keep(p, f, progress))
    .sort((a, b) => byFr(a.nameFr, b.nameFr));
}

export function weaponCandidates(data: BuildData, f: PickerFilter, progress: ProgressMap): BuildWeapon[] {
  return [...data.weapons.values()]
    .filter((w) => weaponFits(w, f.hunter) && keep(w, f, progress))
    .sort((a, b) => byFr(a.nameFr, b.nameFr));
}

/** Joyaux qui tiennent dans la place libre (jamais les joyaux jp_only). */
export function jewelCandidates(data: BuildData, free: number): BuildDecoration[] {
  return [...data.decorations.values()].filter((d) => !d.jpOnly && d.slots <= free).sort((a, b) => byFr(a.nameFr, b.nameFr));
}

export function pointsText(points: readonly SkillPoints[], trees: ReadonlyMap<string, SkillTree>): string {
  return points
    .filter((s) => s.points !== 0)
    .map((s) => `${trees.get(s.treeId)?.nameFr ?? s.treeId} ${signed(s.points)}`)
    .join(", ");
}

/** Vide les éléments disparus et retire les joyaux inconnus ou sans place ; un message par correction. */
export function sanitizeBuild(build: Build, data: BuildData, talismans: readonly Talisman[]): { build: Build; warnings: string[] } {
  const warnings: string[] = [];
  let b = build;
  if (b.weaponId !== null && !data.weapons.has(b.weaponId)) {
    warnings.push(`Arme disparue de la base (${b.weaponId}) : emplacement vidé.`);
    b = { ...b, weaponId: null };
  }
  for (const s of ARMOR_SLOTS) {
    const id = b.armor[s];
    if (id !== null && data.armor.get(id)?.slot !== s) {
      warnings.push(`${SLOT_LABELS[s]} : pièce disparue de la base (${id}), emplacement vidé.`);
      b = { ...b, armor: { ...b.armor, [s]: null } };
    }
  }
  const talismanId = b.talismanId;
  if (talismanId !== null && !talismans.some((t) => t.id === talismanId)) {
    warnings.push("Talisman supprimé : emplacement vidé.");
    b = { ...b, talismanId: null };
  }
  for (const s of GEAR_SLOTS) {
    const fit = fitJewels(b.jewels[s], slotCount(b, s, data, talismans), data);
    if (fit.unknown.length === 0 && fit.noRoom.length === 0) continue;
    for (const id of fit.noRoom) warnings.push(jewelRemovedMessage(data.decorations.get(id)?.nameFr ?? id, s));
    for (const id of fit.unknown) warnings.push(`Joyau disparu de la base (${id}) : retiré.`);
    b = { ...b, jewels: { ...b.jewels, [s]: fit.kept } };
  }
  return { build: b, warnings };
}

export function sanitizeSaved(s: SavedBuilds, data: BuildData, talismans: readonly Talisman[]): { saved: SavedBuilds; warnings: string[] } {
  const warnings: string[] = [];
  const builds = s.builds.map((b) => {
    const r = sanitizeBuild(b, data, talismans);
    warnings.push(...r.warnings.map((w) => `« ${b.name} » : ${w}`));
    return r.build;
  });
  return { saved: warnings.length ? { ...s, builds } : s, warnings };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

function readBuild(v: unknown): Build | null {
  if (!isObject(v)) return null;
  const { id, name, hunter, gender, weaponId, talismanId, armor, jewels } = v;
  if (typeof id !== "string" || id === "" || typeof name !== "string" || name.trim() === "") return null;
  if (hunter !== "Blade" && hunter !== "Gunner") return null;
  if (gender !== "Male" && gender !== "Female") return null;
  if (!isStrOrNull(weaponId) || !isStrOrNull(talismanId) || !isObject(armor) || !isObject(jewels)) return null;
  const pieces: Record<ArmorSlotId, string | null> = { Head: null, Body: null, Arms: null, Waist: null, Legs: null };
  for (const s of ARMOR_SLOTS) {
    const p = armor[s] ?? null;
    if (!isStrOrNull(p)) return null;
    pieces[s] = p;
  }
  const placed = emptyJewels();
  for (const s of GEAR_SLOTS) {
    const list = jewels[s] ?? [];
    if (!Array.isArray(list) || !list.every((j) => typeof j === "string")) return null;
    placed[s] = [...(list as string[])];
  }
  return { id, name, hunter: hunter as HunterProfile, gender: gender as Gender, weaponId, talismanId, armor: pieces, jewels: placed };
}

export function parseSavedBuilds(raw: string | null): { value: SavedBuilds; error: boolean } {
  if (raw === null) return { value: EMPTY_SAVED, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: EMPTY_SAVED, error: true };
  }
  if (!isObject(o) || !Array.isArray(o.builds)) return { value: EMPTY_SAVED, error: true };
  const list = o.builds as unknown[];
  const builds: Build[] = [];
  let error = false;
  for (const v of list) {
    const b = readBuild(v);
    if (b && !builds.some((x) => x.id === b.id)) builds.push(b);
    else error = true;
  }
  const forgedOnly = o.forgedOnly === true;
  if (o.forgedOnly !== undefined && typeof o.forgedOnly !== "boolean") error = true;
  const cid = o.currentId;
  if (cid !== undefined && !isStrOrNull(cid)) error = true;
  const currentId = typeof cid === "string" && builds.some((b) => b.id === cid) ? cid : (builds[0]?.id ?? null);
  return { value: { currentId, forgedOnly, builds }, error };
}

function readSkillPoints(v: unknown): SkillPoints | null {
  if (!isObject(v)) return null;
  const treeId = v.treeId;
  const points = v.points;
  if (typeof treeId !== "string" || treeId === "") return null;
  if (typeof points !== "number" || !Number.isInteger(points) || points === 0 || Math.abs(points) > MAX_TALISMAN_POINTS) return null;
  return { treeId, points };
}

function readTalisman(v: unknown): Talisman | null {
  if (!isObject(v)) return null;
  const { id, name, skill1, skill2, slots } = v;
  if (typeof id !== "string" || id === "" || typeof name !== "string") return null;
  const first = readSkillPoints(skill1);
  const hasSecond = skill2 !== null && skill2 !== undefined;
  const second = hasSecond ? readSkillPoints(skill2) : null;
  if (first === null || (hasSecond && second === null)) return null;
  if (typeof slots !== "number" || !Number.isInteger(slots) || slots < 0 || slots > MAX_TALISMAN_SLOTS) return null;
  return { id, name, skill1: first, skill2: second, slots };
}

export function parseTalismans(raw: string | null): { value: Talisman[]; error: boolean } {
  if (raw === null) return { value: [], error: false };
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return { value: [], error: true };
  }
  if (!Array.isArray(list)) return { value: [], error: true };
  const value: Talisman[] = [];
  for (const v of list) {
    const t = readTalisman(v);
    if (t && !value.some((x) => x.id === t.id)) value.push(t);
  }
  return { value, error: value.length !== list.length };
}

export function talismanLabel(t: Talisman, trees: ReadonlyMap<string, SkillTree>): string {
  const skills = pointsText(t.skill2 ? [t.skill1, t.skill2] : [t.skill1], trees);
  const slots = t.slots ? `, ${t.slots} emplacement${t.slots > 1 ? "s" : ""}` : "";
  const name = t.name.trim();
  return name ? `${name} (${skills}${slots})` : `${skills}${slots}`;
}

export interface TalismanForm { name: string; tree1: string; points1: string; tree2: string; points2: string; slots: string }
export const EMPTY_TALISMAN_FORM: TalismanForm = { name: "", tree1: "", points1: "", tree2: "", points2: "", slots: "0" };

export function talismanToForm(t: Talisman): TalismanForm {
  return {
    name: t.name, tree1: t.skill1.treeId, points1: String(t.skill1.points),
    tree2: t.skill2?.treeId ?? "", points2: t.skill2 ? String(t.skill2.points) : "", slots: String(t.slots),
  };
}

const INTEGER = /^[+-]?\d+$/;
function readFormPoints(raw: string): number | null {
  const s = raw.trim();
  if (!INTEGER.test(s)) return null;
  const n = Number(s);
  return n !== 0 && Math.abs(n) <= MAX_TALISMAN_POINTS ? n : null;
}

export function talismanFromForm(form: TalismanForm, id: string = makeId()): { ok: true; talisman: Talisman } | { ok: false; error: string } {
  const range = `entier non nul de -${MAX_TALISMAN_POINTS} à ${MAX_TALISMAN_POINTS}.`;
  if (!form.tree1) return { ok: false, error: "Choisir le talent principal." };
  const p1 = readFormPoints(form.points1);
  if (p1 === null) return { ok: false, error: `Points du talent principal : ${range}` };
  let skill2: SkillPoints | null = null;
  if (form.tree2) {
    if (form.tree2 === form.tree1) return { ok: false, error: "Les deux talents doivent être différents." };
    const p2 = readFormPoints(form.points2);
    if (p2 === null) return { ok: false, error: `Points du second talent : ${range}` };
    skill2 = { treeId: form.tree2, points: p2 };
  }
  const slots = Number(form.slots);
  if (!Number.isInteger(slots) || slots < 0 || slots > MAX_TALISMAN_SLOTS) {
    return { ok: false, error: `Emplacements : de 0 à ${MAX_TALISMAN_SLOTS}.` };
  }
  return { ok: true, talisman: { id, name: form.name.trim(), skill1: { treeId: form.tree1, points: p1 }, skill2, slots } };
}

export function upsertTalisman(list: readonly Talisman[], t: Talisman): Talisman[] {
  return list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t];
}

export function buildsUsingTalisman(s: SavedBuilds, id: string): number {
  return s.builds.filter((b) => b.talismanId === id).length;
}

/** Supprime un talisman ; les builds qui l'utilisaient passent à « aucun talisman » (joyaux du talisman retirés). */
export function deleteTalisman(s: SavedBuilds, list: readonly Talisman[], id: string): { saved: SavedBuilds; talismans: Talisman[] } {
  const builds = s.builds.map((b) => (b.talismanId === id ? { ...b, talismanId: null, jewels: { ...b.jewels, talisman: [] } } : b));
  return { saved: { ...s, builds }, talismans: list.filter((t) => t.id !== id) };
}

export function currentBuild(s: SavedBuilds): Build | null {
  return s.builds.find((b) => b.id === s.currentId) ?? null;
}

export function nextBuildName(builds: readonly Build[]): string {
  for (let n = 1; ; n++) {
    const name = `Build ${n}`;
    if (!builds.some((b) => b.name === name)) return name;
  }
}

export function addBuild(s: SavedBuilds, b: Build): SavedBuilds {
  return { ...s, builds: [...s.builds, b], currentId: b.id };
}

export function replaceBuild(s: SavedBuilds, b: Build): SavedBuilds {
  return { ...s, builds: s.builds.map((x) => (x.id === b.id ? b : x)) };
}

export function duplicateBuild(s: SavedBuilds, id: string, newId: string = makeId()): SavedBuilds {
  const i = s.builds.findIndex((b) => b.id === id);
  if (i < 0) return s;
  const src = s.builds[i];
  const jewels = emptyJewels();
  for (const g of GEAR_SLOTS) jewels[g] = [...src.jewels[g]];
  const copy: Build = { ...src, id: newId, name: `${src.name} (copie)`, armor: { ...src.armor }, jewels };
  return { ...s, builds: [...s.builds.slice(0, i + 1), copy, ...s.builds.slice(i + 1)], currentId: newId };
}

export function renameBuild(s: SavedBuilds, id: string, name: string): SavedBuilds {
  const clean = name.trim();
  if (!clean) return s;
  return { ...s, builds: s.builds.map((b) => (b.id === id ? { ...b, name: clean } : b)) };
}

export function deleteBuild(s: SavedBuilds, id: string): SavedBuilds {
  const i = s.builds.findIndex((b) => b.id === id);
  if (i < 0) return s;
  const builds = s.builds.filter((b) => b.id !== id);
  const currentId = s.currentId === id ? (builds[Math.min(i, builds.length - 1)]?.id ?? null) : s.currentId;
  return { ...s, builds, currentId };
}

/** « Essayer dans un build » : la pièce va dans le build courant, sinon dans un nouveau build (profil de la pièce si elle en a un). */
export function placeArmorInBuild(
  s: SavedBuilds,
  piece: { id: string; slot: ArmorSlotId; hunterType: string },
  profile: { hunter: HunterProfile; gender: Gender },
  newId: string = makeId(),
): SavedBuilds {
  const cur = currentBuild(s);
  if (cur) return replaceBuild(s, { ...cur, armor: { ...cur.armor, [piece.slot]: piece.id } });
  const hunter: HunterProfile = piece.hunterType === "Blade" || piece.hunterType === "Gunner" ? piece.hunterType : profile.hunter;
  const b = newBuild(nextBuildName(s.builds), hunter, profile.gender, newId);
  return addBuild(s, { ...b, armor: { ...b.armor, [piece.slot]: piece.id } });
}
```

- [ ] **Step 4 : vérifier et commiter**

Run (dans `app/`) : `npm test -- tests/unit/build.test.ts` → PASS ; `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/domain/build.ts app/tests/unit/build.test.ts docs/superpowers/specs/2026-11-12-constructeur-build-design.md
git commit -m "feat(app): domaine du constructeur de build (points, Torse +, talents actifs, joyaux, cohérence)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2 : Requêtes `builds.ts` et clés de réglages

**Files:**
- Create: `app/src/data/queries/builds.ts`
- Modify: `app/src/data/userDb.ts` (clés de réglages)
- Test: `app/tests/unit/buildQueries.test.ts`

**Interfaces:**
- Consumes: `BuildData`, `BuildArmor`, `BuildWeapon`, `BuildDecoration`, `SkillTree`, `SkillPoints`, `BuildRank`, `isArmorSlot`, `rankOfRarity` (Task 1) ; `Recipes`, `RecipeLine` (`app/src/domain/forgeTypes.ts`) ; `GameDb` (`app/src/data/gameDb.ts`).
- Produces:

```ts
export async function loadBuildData(db: Pick<GameDb, "select">): Promise<BuildData>;
export async function loadRecipe(db: Pick<GameDb, "select">, entityId: string): Promise<Recipes>;
// userDb.ts : GAME_SETTING_KEYS.savedBuilds = "build.saved", GAME_SETTING_KEYS.talismans = "build.talismans"
```

Règles : rang d'une pièce = rang de son set (`armor_sets.rank`), sinon d'après sa rareté (`rankOfRarity`) ; rang d'une arme d'après sa rareté. Valeurs NULL de défense et de résistances gardées à `null` (« inconnu », jamais 0). Arbre Torse + : celui dont `name_en = 'Torso Up'` (`mh4u:skilltree:1` dans la vraie base ; absent de la base de test, où `mh4u:skilltree:1` est « Attaque »). Paliers triés par points croissants.

- [ ] **Step 1 : test**

```ts
// app/tests/unit/buildQueries.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadBuildData, loadRecipe } from "../../src/data/queries/builds";
import { GAME_SETTING_KEYS } from "../../src/data/userDb";
import { addJewel, computeBuild, newBuild, type Talisman } from "../../src/domain/build";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("requêtes du constructeur de build", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("clés de réglages", () => {
    expect(GAME_SETTING_KEYS.savedBuilds).toBe("build.saved");
    expect(GAME_SETTING_KEYS.talismans).toBe("build.talismans");
  });

  it("pièces d'armure : talents, emplacements, défenses, résistances, profil, sexe, rang", async () => {
    const d = await loadBuildData(db);
    expect(d.armor.size).toBe(11);
    expect(d.armor.get("mh4u:armor:1914")).toEqual({
      id: "mh4u:armor:1914", nameFr: "Casque Rathalos", slot: "Head", rank: "HR", defense: 40, maxDefense: 80,
      res: { fire: 3, water: 1, thunder: 0, ice: 0, dragon: -2 }, gender: "Both", hunterType: "Both", slots: 1, jpOnly: false,
      skills: [{ treeId: "mh4u:skilltree:1", points: 2 }],
    });
    expect(d.armor.get("mh4u:armor:9109")).toEqual({
      id: "mh4u:armor:9109", nameFr: "Pièce test 9", slot: "Legs", rank: "HR", defense: null, maxDefense: null,
      res: { fire: null, water: null, thunder: null, ice: null, dragon: null }, gender: "Female", hunterType: "Gunner", slots: 0,
      jpOnly: false, skills: [],
    });
  });

  it("armes, joyaux, arbres et paliers ; pas d'arbre Torse + dans la base de test", async () => {
    const d = await loadBuildData(db);
    expect(d.weapons.size).toBe(7);
    expect(d.weapons.get("mh4u:weapon:6635")).toEqual({
      id: "mh4u:weapon:6635", nameFr: "Lame garde d'élite +", type: "charge_blade", rank: "LR", slots: 1, jpOnly: false,
    });
    expect(d.weapons.get("mh4u:weapon:9000")!.rank).toBeNull();
    expect(d.weapons.get("mh4u:weapon:7000")!.jpOnly).toBe(true);
    expect([...d.decorations.values()]).toEqual([
      { id: "mh4u:decoration:1572", nameFr: "Joyau attaque 1", slots: 1, jpOnly: false, skills: [{ treeId: "mh4u:skilltree:1", points: 1 }] },
    ]);
    expect([...d.trees.values()]).toEqual([
      { id: "mh4u:skilltree:1", nameFr: "Attaque", thresholds: [{ skillId: "mh4u:skill:1", points: 10, nameFr: "Attaque + (P)" }] },
    ]);
    expect(d.torsoUpTreeId).toBeNull();
  });

  it("recettes d'une pièce et d'une arme", async () => {
    expect(await loadRecipe(db, "mh4u:armor:1914")).toEqual({
      create: [{ itemId: "mh4u:item:1", itemName: "Éclat Rathalos", quantity: 3 }], upgrade: [],
    });
    expect(await loadRecipe(db, "mh4u:weapon:9003")).toEqual({
      create: [{ itemId: "mh4u:item:3", itemName: "Minerai de fer (K)", quantity: 10 }],
      upgrade: [{ itemId: "mh4u:item:1", itemName: "Éclat Rathalos", quantity: 1 }, { itemId: "mh4u:item:2", itemName: "Fouet Rathalos", quantity: 1 }],
    });
    expect(await loadRecipe(db, "mh4u:armor:inconnue")).toEqual({ create: [], upgrade: [] });
  });

  it("un build de la base de test active « Attaque + (P) »", async () => {
    const d = await loadBuildData(db);
    const tal: Talisman = { id: "t", name: "", skill1: { treeId: "mh4u:skilltree:1", points: 7 }, skill2: null, slots: 0 };
    const base = newBuild("Test", "Blade", "Male", "b");
    const b = addJewel({ ...base, talismanId: "t", armor: { ...base.armor, Head: "mh4u:armor:1914" } }, "Head", "mh4u:decoration:1572", d, [tal])!;
    const r = computeBuild(b, d, [tal]);
    // Casque 2 + joyau 1 + talisman 7 = 10 : palier « Attaque + (P) » atteint, pas de palier suivant.
    expect(r.trees.map((t) => [t.treeId, t.total, t.next])).toEqual([["mh4u:skilltree:1", 10, null]]);
    expect(r.active.map((s) => [s.skillId, s.nameFr])).toEqual([["mh4u:skill:1", "Attaque + (P)"]]);
    expect(r.defense).toEqual({ base: 40, max: 80 });
    expect(r.res).toEqual({ fire: 3, water: 1, thunder: 0, ice: 0, dragon: -2 });
  });
});
```

Run (dans `app/`) : `npm test -- tests/unit/buildQueries.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

Dans `app/src/data/userDb.ts`, ajouter à la fin de `GAME_SETTING_KEYS` (après `margin: "farm.margin",`) :

```ts
  savedBuilds: "build.saved",
  talismans: "build.talismans",
```

```ts
// app/src/data/queries/builds.ts
import {
  isArmorSlot, rankOfRarity,
  type BuildArmor, type BuildData, type BuildDecoration, type BuildRank, type BuildWeapon, type SkillPoints, type SkillTree,
} from "../../domain/build";
import type { RecipeLine, Recipes } from "../../domain/forgeTypes";
import type { GameDb } from "../gameDb";

type Db = Pick<GameDb, "select">;
type Raw = Record<string, unknown>;
const num = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
const RANKS: readonly string[] = ["LR", "HR", "G"];

function pointsBy(rows: Raw[], key: string): Map<string, SkillPoints[]> {
  const m = new Map<string, SkillPoints[]>();
  for (const r of rows) {
    const id = String(r[key]);
    const list = m.get(id) ?? [];
    list.push({ treeId: String(r.skill_tree_id), points: Number(r.points) });
    m.set(id, list);
  }
  return m;
}

/** Tout ce que l'assembleur de build lit dans la base de jeu, chargé en une fois. */
export async function loadBuildData(db: Db): Promise<BuildData> {
  const armorSkills = pointsBy(
    await db.select<Raw>("SELECT armor_id, skill_tree_id, points FROM armor_skills ORDER BY armor_id, skill_tree_id"), "armor_id");
  const armor = new Map<string, BuildArmor>();
  const armorRows = await db.select<Raw>(
    "SELECT a.id, a.name_fr, a.slot, a.rarity, a.defense, a.max_defense, a.fire_res, a.water_res, a.thunder_res, a.ice_res, " +
      "a.dragon_res, a.gender, a.hunter_type, a.slots, a.jp_only, s.rank AS set_rank " +
      "FROM armor a LEFT JOIN armor_sets s ON s.id = a.set_id ORDER BY a.rowid",
  );
  for (const r of armorRows) {
    const slot = String(r.slot);
    if (!isArmorSlot(slot)) continue;
    const id = String(r.id);
    const setRank = r.set_rank === null || r.set_rank === undefined ? null : String(r.set_rank);
    armor.set(id, {
      id, nameFr: String(r.name_fr), slot,
      rank: setRank !== null && RANKS.includes(setRank) ? (setRank as BuildRank) : rankOfRarity(num(r.rarity)),
      defense: num(r.defense), maxDefense: num(r.max_defense),
      res: { fire: num(r.fire_res), water: num(r.water_res), thunder: num(r.thunder_res), ice: num(r.ice_res), dragon: num(r.dragon_res) },
      gender: String(r.gender ?? ""), hunterType: String(r.hunter_type ?? ""), slots: Number(r.slots ?? 0),
      jpOnly: Number(r.jp_only) === 1, skills: armorSkills.get(id) ?? [],
    });
  }

  const weapons = new Map<string, BuildWeapon>();
  for (const r of await db.select<Raw>("SELECT id, name_fr, weapon_type, rarity, slots, jp_only FROM weapons ORDER BY rowid")) {
    const id = String(r.id);
    weapons.set(id, {
      id, nameFr: String(r.name_fr), type: String(r.weapon_type), rank: rankOfRarity(num(r.rarity)),
      slots: Number(r.slots ?? 0), jpOnly: Number(r.jp_only) === 1,
    });
  }

  const decoSkills = pointsBy(
    await db.select<Raw>("SELECT decoration_id, skill_tree_id, points FROM decoration_skills ORDER BY decoration_id, skill_tree_id"),
    "decoration_id");
  const decorations = new Map<string, BuildDecoration>();
  for (const r of await db.select<Raw>("SELECT id, name_fr, slots, jp_only FROM decorations ORDER BY rowid")) {
    const id = String(r.id);
    decorations.set(id, {
      id, nameFr: String(r.name_fr), slots: Number(r.slots), jpOnly: Number(r.jp_only) === 1, skills: decoSkills.get(id) ?? [],
    });
  }

  const trees = new Map<string, SkillTree>();
  let torsoUpTreeId: string | null = null;
  for (const r of await db.select<Raw>("SELECT id, name_fr, name_en FROM skill_trees ORDER BY rowid")) {
    const id = String(r.id);
    trees.set(id, { id, nameFr: String(r.name_fr), thresholds: [] });
    if (String(r.name_en) === "Torso Up") torsoUpTreeId = id;
  }
  for (const r of await db.select<Raw>("SELECT id, skill_tree_id, points, name_fr FROM skills ORDER BY rowid")) {
    trees.get(String(r.skill_tree_id))?.thresholds.push({ skillId: String(r.id), points: Number(r.points), nameFr: String(r.name_fr) });
  }
  for (const t of trees.values()) t.thresholds.sort((a, b) => a.points - b.points);

  return { armor, weapons, decorations, trees, torsoUpTreeId };
}

/** Recette d'une pièce d'armure ou d'une arme (fabrication, amélioration), matériaux triés par nom. */
export async function loadRecipe(db: Db, entityId: string): Promise<Recipes> {
  const rows = await db.select<Raw>(
    "SELECT r.kind, r.item_id, i.name_fr AS item_name, r.quantity FROM recipes r JOIN items i ON i.id = r.item_id WHERE r.entity_id = ?1",
    [entityId],
  );
  const out: Recipes = { create: [], upgrade: [] };
  for (const r of rows) {
    const line: RecipeLine = { itemId: String(r.item_id), itemName: String(r.item_name), quantity: Number(r.quantity) };
    (r.kind === "upgrade" ? out.upgrade : out.create).push(line);
  }
  const byName = (a: RecipeLine, b: RecipeLine) => a.itemName.localeCompare(b.itemName, "fr");
  out.create.sort(byName);
  out.upgrade.sort(byName);
  return out;
}
```

- [ ] **Step 3 : vérifier et commiter**

Run (dans `app/`) : `npm test -- tests/unit/buildQueries.test.ts` → PASS ; `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/data/queries/builds.ts app/src/data/userDb.ts app/tests/unit/buildQueries.test.ts
git commit -m "feat(app): requêtes du constructeur de build et réglages build.saved, build.talismans

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : Conversion pour le comparateur (`buildToComparator.ts`)

**Files:**
- Create: `app/src/domain/buildToComparator.ts`
- Test: `app/tests/unit/buildToComparator.test.ts`

**Interfaces:**
- Consumes: `ActiveSkill`, `BuildWeapon` (Task 1) ; `newConfig`, `MAX_CONFIGS`, `ComparatorState`, `DamageConfig` (`app/src/domain/comparatorState.ts`) ; `ModifierDef` (`app/src/domain/damageTypes.ts`) ; `MELEE_TYPES` (`app/src/data/queries/weapon.ts`) ; `loadBuildData` (Task 2) et `loadDamageRules` (`app/src/data/queries/damageRules.ts`) dans le test.
- Produces:

```ts
export interface ComparatorExport {
  config: DamageConfig;
  converted: { skill: string; modifier: string }[];
  ignored: string[];      // talents actifs sans modificateur : « ignorés par le comparateur »
  weaponIgnored: boolean; // arme à distance : le comparateur ne gère que le corps à corps
}
export function buildToComparator(name: string, weapon: BuildWeapon | null, active: readonly ActiveSkill[], modifiers: readonly ModifierDef[], id?: string): ComparatorExport;
export function appendToComparator(state: ComparatorState, config: DamageConfig): ComparatorState | null; // null : déjà MAX_CONFIGS configurations
```

Règles : pour chaque talent actif, modificateurs `kind === "skill"` dont `skillId` est le talent ; s'il y en a plusieurs (Ténacité : 1 ou 2 évanouissements), celui de rang le plus bas ; un seul modificateur par groupe de cumul, celui de rang le plus haut (règle du comparateur) ; ordre des identifiants : ordre des talents actifs. Arme gardée seulement si son type est de corps à corps. Tranchant et mécanique : `null` (choisis ensuite dans le comparateur). Aucun lien vivant : la configuration est une copie.

- [ ] **Step 1 : tests**

```ts
// app/tests/unit/buildToComparator.test.ts
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { openGameDb } from "../../src/data/gameDb";
import { loadBuildData } from "../../src/data/queries/builds";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { addJewel, computeBuild, newBuild, type ActiveSkill, type BuildWeapon } from "../../src/domain/build";
import { appendToComparator, buildToComparator } from "../../src/domain/buildToComparator";
import { DEFAULT_COMPARATOR, MAX_CONFIGS, newConfig, parseComparator } from "../../src/domain/comparatorState";
import type { ModifierDef, ModifierKind } from "../../src/domain/damageTypes";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const mod = (id: string, skillId: string | null, group: string, rank: number, kind: ModifierKind = "skill"): ModifierDef =>
  ({ id, kind, skillId, nameFr: id, group, rank, effects: {}, estimate: false });
const MODS: ModifierDef[] = [
  mod("m:atk1", "s:atk1", "attack_skill", 1), mod("m:atk2", "s:atk2", "attack_skill", 2),
  mod("m:fort1", "s:fort", "fortify", 1), mod("m:fort2", "s:fort", "fortify", 2),
  mod("m:eye3", "s:eye3", "expert", 3), mod("m:god", "s:god", "expert", 4),
  mod("m:item", "s:rec", "demondrug", 1, "item"),
];
const act = (skillId: string, nameFr: string, negative = false): ActiveSkill =>
  ({ treeId: "t", treeName: "T", skillId, nameFr, threshold: negative ? -10 : 10, total: negative ? -10 : 10, negative });
const SWORD: BuildWeapon = { id: "wp1", nameFr: "Épée", type: "great_sword", rank: "LR", slots: 2, jpOnly: false };
const BOW: BuildWeapon = { id: "wp2", nameFr: "Arc", type: "bow", rank: "G", slots: 1, jpOnly: false };

describe("envoi au comparateur", () => {
  it("talents convertis et talents ignorés", () => {
    const out = buildToComparator("Mon build", SWORD,
      [act("s:atk2", "Attaque +2"), act("s:fort", "Ténacité"), act("s:rec", "Restauration -", true)], MODS, "id1");
    expect(out.config).toEqual({ id: "id1", name: "Mon build", weaponId: "wp1", sharpness: null, optionId: null, modifierIds: ["m:atk2", "m:fort1"] });
    expect(out.converted).toEqual([{ skill: "Attaque +2", modifier: "m:atk2" }, { skill: "Ténacité", modifier: "m:fort1" }]);
    expect(out.ignored).toEqual(["Restauration -"]);
    expect(out.weaponIgnored).toBe(false);
  });
  it("un seul modificateur par groupe de cumul : le rang le plus haut", () => {
    expect(buildToComparator("B", SWORD, [act("s:eye3", "Œil critique +3"), act("s:god", "Vision critique")], MODS, "x").config.modifierIds)
      .toEqual(["m:god"]);
  });
  it("arme à distance ou absente", () => {
    const bow = buildToComparator("B", BOW, [], MODS, "x");
    expect(bow.config.weaponId).toBeNull();
    expect(bow.weaponIgnored).toBe(true);
    const none = buildToComparator("B", null, [], MODS, "x");
    expect(none.config.weaponId).toBeNull();
    expect(none.weaponIgnored).toBe(false);
  });
  it("ajout au comparateur dans son format réel ; refus quand il est plein", () => {
    const config = buildToComparator("Mon build", SWORD, [act("s:atk1", "Attaque +1")], MODS, "id1").config;
    const next = appendToComparator(DEFAULT_COMPARATOR, config)!;
    expect(next.configs).toHaveLength(2);
    expect(next.configs[1]).toBe(config);
    expect(parseComparator(JSON.stringify(next))).toEqual({ value: next, error: false });
    const full = { ...DEFAULT_COMPARATOR, configs: Array.from({ length: MAX_CONFIGS }, (_, i) => newConfig(`C${i}`, `c${i}`)) };
    expect(appendToComparator(full, config)).toBeNull();
  });
  it("base de test : « Attaque + (P) » devient « Attaque +1 » du comparateur", async () => {
    const db = await openGameDb(join(import.meta.dirname, "..", "fixtures", "test.game.db"), nodeFileOps,
      async (p) => openNodeDb(p, { readOnly: true }));
    try {
      const data = await loadBuildData(db);
      const rules = (await loadDamageRules(db))!;
      const tal = { id: "t", name: "", skill1: { treeId: "mh4u:skilltree:1", points: 7 }, skill2: null, slots: 0 };
      const base = newBuild("Test", "Blade", "Male", "b");
      const b = addJewel({ ...base, weaponId: "mh4u:weapon:6635", talismanId: "t", armor: { ...base.armor, Head: "mh4u:armor:1914" } },
        "Head", "mh4u:decoration:1572", data, [tal])!;
      const r = computeBuild(b, data, [tal]);
      const out = buildToComparator("Test", data.weapons.get("mh4u:weapon:6635")!, r.active, rules.modifiers);
      expect(out.config.weaponId).toBe("mh4u:weapon:6635");
      expect(out.config.modifierIds).toEqual(["mh4u:modifier:attack_up_s"]);
      expect(out.ignored).toEqual([]);
    } finally {
      await db.close();
    }
  });
});
```

Run (dans `app/`) : `npm test -- tests/unit/buildToComparator.test.ts` → FAIL.

- [ ] **Step 2 : implémentation**

```ts
// app/src/domain/buildToComparator.ts
import { MELEE_TYPES } from "../data/queries/weapon";
import type { ActiveSkill, BuildWeapon } from "./build";
import { MAX_CONFIGS, newConfig, type ComparatorState, type DamageConfig } from "./comparatorState";
import type { ModifierDef } from "./damageTypes";

export interface ComparatorExport {
  config: DamageConfig;
  converted: { skill: string; modifier: string }[];
  ignored: string[];
  weaponIgnored: boolean;
}

/** Configuration du comparateur pour un build : son arme (corps à corps) et les modificateurs de ses talents actifs. */
export function buildToComparator(
  name: string,
  weapon: BuildWeapon | null,
  active: readonly ActiveSkill[],
  modifiers: readonly ModifierDef[],
  id?: string,
): ComparatorExport {
  const byGroup = new Map<string, ModifierDef>();
  const converted: { skill: string; modifier: string }[] = [];
  const ignored: string[] = [];
  for (const s of active) {
    const m = modifiers.filter((x) => x.kind === "skill" && x.skillId === s.skillId).sort((a, b) => a.rank - b.rank)[0];
    if (!m) {
      ignored.push(s.nameFr);
      continue;
    }
    converted.push({ skill: s.nameFr, modifier: m.nameFr });
    const prev = byGroup.get(m.group);
    if (!prev || m.rank > prev.rank) byGroup.set(m.group, m);
  }
  const melee = weapon !== null && MELEE_TYPES.includes(weapon.type);
  const config: DamageConfig = {
    ...newConfig(name, id),
    weaponId: melee && weapon ? weapon.id : null,
    modifierIds: [...byGroup.values()].map((m) => m.id),
  };
  return { config, converted, ignored, weaponIgnored: weapon !== null && !melee };
}

/** Nouvelle configuration en fin de comparateur ; null si le comparateur est plein. */
export function appendToComparator(state: ComparatorState, config: DamageConfig): ComparatorState | null {
  return state.configs.length >= MAX_CONFIGS ? null : { ...state, configs: [...state.configs, config] };
}
```

(`byGroup` garde l'ordre d'insertion du premier talent de chaque groupe : « Œil critique +3 » puis « Vision critique » donnent `["m:god"]`.)

- [ ] **Step 3 : vérifier et commiter**

Run (dans `app/`) : `npm test -- tests/unit/buildToComparator.test.ts` → PASS ; `npm test`, `npm run typecheck` → PASS.

```bash
git add app/src/domain/buildToComparator.ts app/tests/unit/buildToComparator.test.ts
git commit -m "feat(app): conversion d'un build en configuration du comparateur

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : Écran « Builds » — en-tête, lignes d'emplacement, joyaux, colonne de résultat, envoi au comparateur

**Files:**
- Create: `app/src/modules/builds/GearRow.tsx`, `app/src/modules/builds/ResultPanel.tsx`, `app/src/modules/builds/BuildsPage.tsx`
- Modify: `app/src/shell/history.ts`, `app/src/shell/Sidebar.tsx`, `app/src/App.tsx`, `app/src/styles.css`

**Interfaces:**
- Consumes: tout le domaine de la Task 1 ; `loadBuildData`, `loadRecipe` (Task 2) ; `buildToComparator`, `appendToComparator`, `ComparatorExport` (Task 3) ; `loadDamageRules` ; `WEAPON_TYPE_LABELS` (`app/src/data/queries/weapon.ts`) ; `useGameJson`, `GAME_SETTING_KEYS` ; `ProgressMap`, `ProgressState`, `Recipes`.
- Produces:

```ts
// GearRow.tsx
export interface GearRowProps {
  slot: GearSlot; build: Build; data: BuildData; talismans: Talisman[]; progress: ProgressMap; showHidden: boolean; forgedOnly: boolean; db: GameDb;
  onGear: (slot: GearSlot, id: string | null) => void; onAddJewel: (slot: GearSlot, decorationId: string) => void;
  onRemoveJewel: (slot: GearSlot, index: number) => void; onProgress: (id: string, s: ProgressState | null) => void; onOpen: (id: string) => void;
}
export function GearRow(p: GearRowProps): JSX.Element;
// ResultPanel.tsx
export function ResultPanel(p: { result: BuildResult; notices: string[]; onClearNotices: () => void; exported: ComparatorExport | null; rulesMissing: boolean; onSend: () => void }): JSX.Element;
// BuildsPage.tsx
export interface BuildsPageProps {
  db: GameDb; showHidden: boolean; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  saved: SavedBuilds; onSaved: (s: SavedBuilds) => void; talismans: Talisman[];
  defaultProfile: { hunter: HunterProfile; gender: Gender }; onOpen: (id: string) => void; notify: (text: string) => void;
  onSendToComparator: (config: DamageConfig) => void;
}
export function BuildsPage(p: BuildsPageProps): JSX.Element;
// history.ts : Route | { view: "builds" }
// Sidebar : props onBuilds: () => void; buildsActive: boolean ; bouton data-testid="sidebar-builds"
```

Identifiants de test : `builds-page`, `builds-error`, `builds-empty`, `build-select`, `build-new`, `build-duplicate`, `build-rename`, `build-rename-input`, `build-rename-ok`, `build-delete`, `build-delete-confirm`, `build-delete-ok`, `build-delete-cancel`, `build-hunter`, `build-gender`, `build-forged-only` ; par emplacement `<slot>` ∈ `weapon`, `Head`, `Body`, `Arms`, `Waist`, `Legs`, `talisman` : `build-row-<slot>` (`data-id` = élément choisi ou vide), `build-pick-<slot>` (liste `#build-list-<slot>`), `build-rank-<slot>`, `build-clear-<slot>`, `build-points-<slot>`, `build-torso-<slot>`, `build-slots-<slot>`, `build-jewel-<slot>`, `build-jewel-remove-<slot>`, `build-jewel-add-<slot>`, `build-unforged-<slot>`, `build-recipe-<slot>`, `build-recipe-list-<slot>`, `build-goal-<slot>` ; `build-talisman` (sélecteur de la ligne talisman) ; colonne droite : `build-result`, `build-active`, `build-skill` (`data-id`, `data-negative`), `build-no-skill`, `build-trees`, `build-tree` (`data-id`), `build-defense`, `build-res-<élément>`, `build-warnings`, `build-warning`, `build-notices-clear`, `build-send`, `build-comparator-ignored`, `build-comparator-weapon`.

Comportements :
- Le build courant est toujours un build enregistré : chaque modification est enregistrée aussitôt dans `build.saved` (avec le choix du build courant et l'interrupteur « seulement mes pièces forgées »).
- Nouveau build : nommé « Build N », profil et sexe du profil de la collection (Lame si « Lame et Artilleur »).
- Sélecteur d'une ligne : champ de recherche par nom (liste de suggestions du navigateur), filtre de rang (Tous les rangs, Rang Bas, Rang Haut, Rang G) propre à la ligne, bouton « × » pour vider. Les pièces incompatibles avec le profil ou le sexe ne sont pas proposées ; « seulement mes pièces forgées » limite aux pièces et armes à l'état « forgée » ; le contenu `jp_only` suit « Afficher le contenu masqué ».
- Changer de build, en créer, en dupliquer ou en supprimer efface les messages de la colonne droite.
- Au chargement des données (et à chaque changement des builds ou talismans), les éléments disparus et les joyaux qui ne tiennent plus sont retirés de tous les builds, enregistrés, et chaque retrait devient un message dans les avertissements.

- [ ] **Step 1 : ligne d'emplacement**

```tsx
// app/src/modules/builds/GearRow.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadRecipe } from "../../data/queries/builds";
import { WEAPON_TYPE_LABELS } from "../../data/queries/weapon";
import {
  armorCandidates, elementPoints, freeSlots, gearId, isTorsoUp, jewelCandidates, pointsText, RANK_LABELS, slotCount, SLOT_LABELS,
  talismanLabel, toPoints, usedSlots, weaponCandidates,
  type Build, type BuildData, type BuildRank, type BuildWeapon, type GearSlot, type RankFilter, type Talisman,
} from "../../domain/build";
import type { ProgressMap, ProgressState, Recipes } from "../../domain/forgeTypes";

export interface GearRowProps {
  slot: GearSlot;
  build: Build;
  data: BuildData;
  talismans: Talisman[];
  progress: ProgressMap;
  showHidden: boolean;
  forgedOnly: boolean;
  db: GameDb;
  onGear: (slot: GearSlot, id: string | null) => void;
  onAddJewel: (slot: GearSlot, decorationId: string) => void;
  onRemoveJewel: (slot: GearSlot, index: number) => void;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
}

const weaponLabel = (w: BuildWeapon) => `${w.nameFr} · ${WEAPON_TYPE_LABELS[w.type] ?? w.type}`;

/** Champ de recherche par nom : un libellé exact de la liste choisit l'élément. */
function Picker({ slot, options, selected, onPick }: {
  slot: GearSlot; options: { id: string; label: string }[]; selected: string; onPick: (id: string) => void;
}) {
  const [text, setText] = useState(selected);
  useEffect(() => setText(selected), [selected]);
  const listId = `build-list-${slot}`;
  return (
    <>
      <input
        data-testid={`build-pick-${slot}`}
        list={listId}
        placeholder="Rechercher par nom…"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const o = options.find((x) => x.label === e.target.value);
          if (o) onPick(o.id);
        }}
      />
      <datalist id={listId}>
        {options.map((o) => <option key={o.id} value={o.label} />)}
      </datalist>
    </>
  );
}

function RecipeView({ slot, recipe, onOpen }: { slot: GearSlot; recipe: Recipes | null | "error"; onOpen: (id: string) => void }) {
  if (recipe === null) return <p className="meta">Chargement…</p>;
  if (recipe === "error") return <p className="warn">Recette indisponible.</p>;
  const lines = [
    ...recipe.create.map((l) => ({ kind: "Fabrication", l })),
    ...recipe.upgrade.map((l) => ({ kind: "Amélioration", l })),
  ];
  if (lines.length === 0) return <p className="meta" data-testid={`build-recipe-list-${slot}`}>Recette inconnue.</p>;
  return (
    <ul className="build-recipe" data-testid={`build-recipe-list-${slot}`}>
      {lines.map(({ kind, l }) => (
        <li key={`${kind}-${l.itemId}`}>
          <span className="detail">{kind} : </span>
          <button className="link" onClick={() => onOpen(l.itemId)}>{l.itemName}</button> ×{l.quantity}
        </li>
      ))}
    </ul>
  );
}

export function GearRow(p: GearRowProps) {
  const { slot, build, data } = p;
  const [rank, setRank] = useState<RankFilter>("all");
  // undefined : recette fermée ; null : chargement.
  const [recipe, setRecipe] = useState<Recipes | null | "error" | undefined>(undefined);
  const id = gearId(build, slot);
  useEffect(() => setRecipe(undefined), [id]);

  const options = useMemo(() => {
    const f = { hunter: build.hunter, gender: build.gender, rank, forgedOnly: p.forgedOnly, showHidden: p.showHidden };
    if (slot === "weapon") return weaponCandidates(data, f, p.progress).map((w) => ({ id: w.id, label: weaponLabel(w) }));
    if (slot === "talisman") return [];
    return armorCandidates(data, slot, f, p.progress).map((a) => ({ id: a.id, label: a.nameFr }));
  }, [data, slot, build.hunter, build.gender, rank, p.forgedOnly, p.showHidden, p.progress]);

  const weapon = slot === "weapon" && id !== null ? data.weapons.get(id) : undefined;
  const selected = id === null || slot === "talisman" ? "" : slot === "weapon" ? (weapon ? weaponLabel(weapon) : id) : (data.armor.get(id)?.nameFr ?? id);
  const state = id !== null ? (p.progress.get(id) ?? null) : null;
  const total = slotCount(build, slot, data, p.talismans);
  const used = usedSlots(build.jewels[slot], data);
  const free = freeSlots(build, slot, data, p.talismans);
  const torso = isTorsoUp(build, slot, data);
  const points = pointsText(toPoints(elementPoints(build, slot, data, p.talismans)), data.trees);

  const toggleRecipe = () => {
    if (recipe !== undefined) {
      setRecipe(undefined);
      return;
    }
    if (id === null) return;
    setRecipe(null);
    loadRecipe(p.db, id)
      .then(setRecipe)
      .catch((e) => {
        void error(`Builds : recette illisible (${id}) : ${String(e)}`).catch(() => {});
        setRecipe("error");
      });
  };

  return (
    <div className="build-row" data-testid={`build-row-${slot}`} data-id={id ?? ""}>
      <div className="build-row-head">
        <b>{SLOT_LABELS[slot]}</b>
        {slot === "talisman" ? (
          <select data-testid="build-talisman" value={id ?? ""} onChange={(e) => p.onGear(slot, e.target.value || null)}>
            <option value="">Aucun talisman</option>
            {p.talismans.map((t) => <option key={t.id} value={t.id}>{talismanLabel(t, data.trees)}</option>)}
          </select>
        ) : (
          <>
            <Picker slot={slot} options={options} selected={selected} onPick={(x) => p.onGear(slot, x)} />
            <select data-testid={`build-rank-${slot}`} aria-label="Rang" value={rank} onChange={(e) => setRank(e.target.value as RankFilter)}>
              <option value="all">Tous les rangs</option>
              {(Object.keys(RANK_LABELS) as BuildRank[]).map((r) => <option key={r} value={r}>{RANK_LABELS[r]}</option>)}
            </select>
          </>
        )}
        {id !== null ? <button data-testid={`build-clear-${slot}`} title="Retirer" onClick={() => p.onGear(slot, null)}>×</button> : null}
      </div>
      {id !== null ? (
        <div className="build-row-detail">
          {torso ? <span data-testid={`build-torso-${slot}`}>Torse + : recopie les points du torse.</span> : null}
          <span data-testid={`build-points-${slot}`}>{points || (torso ? "" : "aucun point de talent")}</span>
          {slot !== "talisman" && state !== "forged" ? (
            <>
              <span className="unforged" data-testid={`build-unforged-${slot}`}>non forgée</span>
              <button className="link" data-testid={`build-recipe-${slot}`} onClick={toggleRecipe}>recette</button>
              <button data-testid={`build-goal-${slot}`} aria-pressed={state === "goal"}
                onClick={() => p.onProgress(id, state === "goal" ? null : "goal")}>
                {state === "goal" ? "★ objectif" : "+ objectif"}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {recipe !== undefined ? <RecipeView slot={slot} recipe={recipe} onOpen={p.onOpen} /> : null}
      {total > 0 ? (
        <div className="build-jewels">
          <span data-testid={`build-slots-${slot}`} title={`${used} / ${total} emplacements utilisés`}>
            {"●".repeat(Math.min(used, total))}{"○".repeat(Math.max(0, total - used))}
          </span>
          {build.jewels[slot].map((j, i) => (
            <span key={`${j}-${i}`} className="chip static" data-testid={`build-jewel-${slot}`}>
              {data.decorations.get(j)?.nameFr ?? j}
              <button data-testid={`build-jewel-remove-${slot}`} aria-label="Retirer le joyau" onClick={() => p.onRemoveJewel(slot, i)}>×</button>
            </span>
          ))}
          {free > 0 ? (
            <select data-testid={`build-jewel-add-${slot}`} value="" onChange={(e) => {
              if (e.target.value) p.onAddJewel(slot, e.target.value);
            }}>
              <option value="">{`+ joyau (${free} libre${free > 1 ? "s" : ""})…`}</option>
              {jewelCandidates(data, free).map((d) => (
                <option key={d.id} value={d.id}>{`${d.nameFr} (${d.slots}) : ${pointsText(d.skills, data.trees)}`}</option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 2 : colonne de résultat**

```tsx
// app/src/modules/builds/ResultPanel.tsx
import { ELEMENT_LABELS, ELEMENTS, signed, treeLineText, type BuildResult } from "../../domain/build";
import type { ComparatorExport } from "../../domain/buildToComparator";

const show = (n: number | null) => (n === null ? "—" : String(n));

export function ResultPanel({ result, notices, onClearNotices, exported, rulesMissing, onSend }: {
  result: BuildResult;
  notices: string[];
  onClearNotices: () => void;
  exported: ComparatorExport | null;
  rulesMissing: boolean;
  onSend: () => void;
}) {
  const warnings = [...result.warnings, ...notices];
  return (
    <section className="build-result" data-testid="build-result">
      <h3>Talents actifs</h3>
      {result.active.length === 0 ? (
        <p className="empty" data-testid="build-no-skill">Aucun talent actif.</p>
      ) : (
        <ul data-testid="build-active">
          {result.active.map((s) => (
            <li key={s.skillId} data-testid="build-skill" data-id={s.skillId} data-negative={String(s.negative)} className={s.negative ? "negative" : ""}>
              {s.nameFr}
            </li>
          ))}
        </ul>
      )}
      <h3>Points par arbre</h3>
      {result.trees.length === 0 ? (
        <p className="empty">Aucun point de talent.</p>
      ) : (
        <ul data-testid="build-trees">
          {result.trees.map((t) => (
            <li key={t.treeId} data-testid="build-tree" data-id={t.treeId} className={t.total < 0 ? "negative" : ""}>{treeLineText(t)}</li>
          ))}
        </ul>
      )}
      <h3>Défense et résistances</h3>
      <p data-testid="build-defense">Défense {show(result.defense.base)} → {show(result.defense.max)}</p>
      <ul className="build-res">
        {ELEMENTS.map((e) => {
          const v = result.res[e];
          return <li key={e} data-testid={`build-res-${e}`}>{ELEMENT_LABELS[e]} {v === null ? "—" : signed(v)}</li>;
        })}
      </ul>
      {warnings.length ? (
        <div data-testid="build-warnings">
          <h3>Avertissements</h3>
          <ul>
            {warnings.map((w, i) => <li key={`${i}-${w}`} className="warn" data-testid="build-warning">{w}</li>)}
          </ul>
          {notices.length ? <button data-testid="build-notices-clear" onClick={onClearNotices}>Effacer les messages</button> : null}
        </div>
      ) : null}
      <div className="panel-actions">
        <button data-testid="build-send" disabled={rulesMissing || exported === null} onClick={onSend}>Envoyer au comparateur</button>
      </div>
      {rulesMissing ? <p className="meta">Règles de dégâts absentes de la base de jeu : envoi au comparateur impossible.</p> : null}
      {exported && exported.ignored.length ? (
        <p className="meta" data-testid="build-comparator-ignored">Ignorés par le comparateur : {exported.ignored.join(", ")}.</p>
      ) : null}
      {exported && exported.weaponIgnored ? (
        <p className="meta" data-testid="build-comparator-weapon">Arme à distance : le comparateur ne gère que le corps à corps, la configuration sera créée sans arme.</p>
      ) : null}
    </section>
  );
}
```

- [ ] **Step 3 : écran**

```tsx
// app/src/modules/builds/BuildsPage.tsx
import { useEffect, useMemo, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadBuildData } from "../../data/queries/builds";
import { loadDamageRules } from "../../data/queries/damageRules";
import {
  addBuild, addJewel, computeBuild, currentBuild, deleteBuild, duplicateBuild, GEAR_SLOTS, GENDER_LABELS, HUNTER_LABELS,
  jewelRemovedMessage, newBuild, nextBuildName, removeJewel, renameBuild, replaceBuild, sanitizeSaved, setGear,
  type Build, type BuildData, type Gender, type GearSlot, type HunterProfile, type SavedBuilds, type Talisman,
} from "../../domain/build";
import { buildToComparator } from "../../domain/buildToComparator";
import type { DamageConfig } from "../../domain/comparatorState";
import type { DamageRules } from "../../domain/damageTypes";
import type { ProgressMap, ProgressState } from "../../domain/forgeTypes";
import { GearRow } from "./GearRow";
import { ResultPanel } from "./ResultPanel";

export interface BuildsPageProps {
  db: GameDb;
  showHidden: boolean;
  progress: ProgressMap;
  onProgress: (id: string, s: ProgressState | null) => void;
  saved: SavedBuilds;
  onSaved: (s: SavedBuilds) => void;
  talismans: Talisman[];
  defaultProfile: { hunter: HunterProfile; gender: Gender };
  onOpen: (id: string) => void;
  notify: (text: string) => void;
  onSendToComparator: (config: DamageConfig) => void;
}

export function BuildsPage(p: BuildsPageProps) {
  const [data, setData] = useState<BuildData | null | undefined>(undefined);
  const [rules, setRules] = useState<DamageRules | null>(null);
  const [notices, setNotices] = useState<string[]>([]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadBuildData(p.db), loadDamageRules(p.db)])
      .then(([d, r]) => {
        if (cancelled) return;
        setData(d);
        setRules(r);
      })
      .catch((e) => {
        void error(`Builds : chargement impossible : ${String(e)}`).catch(() => {});
        if (!cancelled) setData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [p.db]);

  // Éléments disparus de la base et joyaux qui ne tiennent plus : retirés, enregistrés, signalés.
  useEffect(() => {
    if (!data) return;
    const r = sanitizeSaved(p.saved, data, p.talismans);
    if (r.warnings.length === 0) return;
    p.onSaved(r.saved);
    setNotices((n) => [...n, ...r.warnings]);
  }, [data, p.saved, p.talismans]); // eslint-disable-line react-hooks/exhaustive-deps

  const build = currentBuild(p.saved);
  const result = useMemo(() => (data && build ? computeBuild(build, data, p.talismans) : null), [data, build, p.talismans]);
  const exported = useMemo(() => {
    if (!data || !build || !result || !rules) return null;
    const weapon = build.weaponId ? (data.weapons.get(build.weaponId) ?? null) : null;
    return buildToComparator(build.name, weapon, result.active, rules.modifiers);
  }, [data, build, result, rules]);

  if (data === undefined) return <p>Chargement…</p>;
  if (data === null) return <p className="empty" data-testid="builds-error">Chargement des builds impossible.</p>;

  const switchTo = (next: SavedBuilds) => {
    setNotices([]);
    setRenaming(null);
    setConfirmDelete(false);
    p.onSaved(next);
  };
  const update = (b: Build) => p.onSaved(replaceBuild(p.saved, b));
  const create = () =>
    switchTo(addBuild(p.saved, newBuild(nextBuildName(p.saved.builds), p.defaultProfile.hunter, p.defaultProfile.gender)));
  const onGear = (slot: GearSlot, id: string | null) => {
    if (!build) return;
    const r = setGear(build, slot, id, data, p.talismans);
    update(r.build);
    if (r.removed.length) setNotices((n) => [...n, ...r.removed.map((name) => jewelRemovedMessage(name, slot))]);
  };
  const onAddJewel = (slot: GearSlot, decorationId: string) => {
    if (!build) return;
    const next = addJewel(build, slot, decorationId, data, p.talismans);
    if (next) update(next);
    else p.notify("Ce joyau ne tient pas : plus assez d'emplacements libres.");
  };

  return (
    <article className="builds-page" data-testid="builds-page">
      <h2>Builds</h2>
      <div className="filters-row">
        {p.saved.builds.length ? (
          <label>
            Build{" "}
            <select data-testid="build-select" value={p.saved.currentId ?? ""}
              onChange={(e) => switchTo({ ...p.saved, currentId: e.target.value })}>
              {p.saved.builds.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        ) : null}
        <button data-testid="build-new" onClick={create}>Nouveau</button>
        {build ? (
          <>
            <button data-testid="build-duplicate" onClick={() => switchTo(duplicateBuild(p.saved, build.id))}>Dupliquer</button>
            <button data-testid="build-rename" onClick={() => setRenaming(build.name)}>Renommer</button>
            <button data-testid="build-delete" onClick={() => setConfirmDelete(true)}>Supprimer</button>
            <label>
              Profil{" "}
              <select data-testid="build-hunter" value={build.hunter} onChange={(e) => update({ ...build, hunter: e.target.value as HunterProfile })}>
                {(Object.keys(HUNTER_LABELS) as HunterProfile[]).map((h) => <option key={h} value={h}>{HUNTER_LABELS[h]}</option>)}
              </select>
            </label>
            <label>
              Personnage{" "}
              <select data-testid="build-gender" value={build.gender} onChange={(e) => update({ ...build, gender: e.target.value as Gender })}>
                {(Object.keys(GENDER_LABELS) as Gender[]).map((g) => <option key={g} value={g}>{GENDER_LABELS[g]}</option>)}
              </select>
            </label>
          </>
        ) : null}
        <label>
          <input type="checkbox" data-testid="build-forged-only" checked={p.saved.forgedOnly}
            onChange={(e) => p.onSaved({ ...p.saved, forgedOnly: e.target.checked })} />{" "}
          Seulement mes pièces forgées
        </label>
      </div>
      {renaming !== null && build ? (
        <div className="filters-row">
          <input data-testid="build-rename-input" value={renaming} onChange={(e) => setRenaming(e.target.value)} />
          <button data-testid="build-rename-ok" disabled={!renaming.trim()} onClick={() => {
            p.onSaved(renameBuild(p.saved, build.id, renaming));
            setRenaming(null);
          }}>OK</button>
          <button onClick={() => setRenaming(null)}>Annuler</button>
        </div>
      ) : null}
      {confirmDelete && build ? (
        <div className="confirm" data-testid="build-delete-confirm">
          Supprimer le build « {build.name} » ? Cette action est définitive.{" "}
          <button data-testid="build-delete-ok" onClick={() => switchTo(deleteBuild(p.saved, build.id))}>Supprimer</button>{" "}
          <button data-testid="build-delete-cancel" onClick={() => setConfirmDelete(false)}>Annuler</button>
        </div>
      ) : null}
      {build === null ? (
        <p className="empty" data-testid="builds-empty">Aucun build : « Nouveau » pour en composer un.</p>
      ) : (
        <div className="build-columns">
          <section className="build-gear">
            {GEAR_SLOTS.map((slot) => (
              <GearRow key={`${build.id}-${slot}`} slot={slot} build={build} data={data} talismans={p.talismans} progress={p.progress}
                showHidden={p.showHidden} forgedOnly={p.saved.forgedOnly} db={p.db} onGear={onGear} onAddJewel={onAddJewel}
                onRemoveJewel={(s, i) => update(removeJewel(build, s, i))} onProgress={p.onProgress} onOpen={p.onOpen} />
            ))}
          </section>
          {result ? (
            <ResultPanel result={result} notices={notices} onClearNotices={() => setNotices([])} exported={exported}
              rulesMissing={rules === null} onSend={() => {
                if (exported) p.onSendToComparator(exported.config);
              }} />
          ) : null}
        </div>
      )}
    </article>
  );
}
```

- [ ] **Step 4 : branchements**

`app/src/shell/history.ts` : ajouter `| { view: "builds" }` au type `Route`, après `| { view: "progression" }`.

`app/src/shell/Sidebar.tsx` :
- remplacer la première ligne de la signature par
  `export function Sidebar({ active, onSelect, onAssumptions, onComparator, comparatorActive, onCollection, collectionActive, onFarm, farmActive, onProgression, progressionActive, onBuilds, buildsActive }: {`
- ajouter au type des props, après `progressionActive: boolean;` : `onBuilds: () => void;` et `buildsActive: boolean;`
- juste après le bouton `sidebar-progression` :

```tsx
      <button
        data-testid="sidebar-builds"
        className={buildsActive ? "active" : ""}
        title="Builds"
        onClick={onBuilds}
      >
        <span className="full">Builds</span>
        <span className="short">Build</span>
      </button>
```

`app/src/App.tsx` :
- remplacer `import { DEFAULT_COMPARATOR, parseComparator, parseNamedConfigs, type NamedConfig } from "./domain/comparatorState";` par
  `import { DEFAULT_COMPARATOR, MAX_CONFIGS, parseComparator, parseNamedConfigs, type DamageConfig, type NamedConfig } from "./domain/comparatorState";`
- après `import { DEFAULT_MARGIN, parseInventory, parseMargin, type Inventory } from "./domain/inventory";` :

```tsx
import { BuildsPage } from "./modules/builds/BuildsPage";
import { defaultBuildProfile, EMPTY_SAVED, parseSavedBuilds, parseTalismans, type Talisman } from "./domain/build";
import { appendToComparator } from "./domain/buildToComparator";
```

- après `const NO_INVENTORY: Inventory = {};` : `const NO_TALISMANS: Talisman[] = [];`
- après les deux lignes `const [progressionHub, setProgressionHub] = useGameJson(…);` :

```tsx
  const [savedBuilds, setSavedBuilds] = useGameJson(
    data.gameSettings, GAME_SETTING_KEYS.savedBuilds, parseSavedBuilds, EMPTY_SAVED, data.notify);
  const [talismans] = useGameJson(data.gameSettings, GAME_SETTING_KEYS.talismans, parseTalismans, NO_TALISMANS, data.notify);
```

- après `const openProgression = useCallback(…, []);` :

```tsx
  const openBuilds = useCallback(() => setHistory((h) => (current(h).view === "builds" ? h : push(h, { view: "builds" }))), []);
  const sendToComparator = useCallback((config: DamageConfig) => {
    const next = appendToComparator(comparator, config);
    if (!next) {
      data.notify(`Le comparateur a déjà ${MAX_CONFIGS} configurations : en retirer une avant d'envoyer le build.`);
      return;
    }
    setComparator(next);
    openComparator();
  }, [comparator, setComparator, openComparator, data.notify]);
```

- avant `else if (route.view === "list")` :

```tsx
  else if (route.view === "builds")
    content = <BuildsPage db={data.gameDb} showHidden={data.settings.showHidden} progress={progress} onProgress={setProgress}
      saved={savedBuilds} onSaved={setSavedBuilds} talismans={talismans} defaultProfile={defaultBuildProfile(armorProfile)}
      onOpen={openEntity} notify={data.notify} onSendToComparator={sendToComparator} />;
```

- dans `<Sidebar … />`, remplacer `onProgression={openProgression} progressionActive={route.view === "progression"} />` par
  `onProgression={openProgression} progressionActive={route.view === "progression"} onBuilds={openBuilds} buildsActive={route.view === "builds"} />`

Ajouter à la fin de `app/src/styles.css` :

```css
.builds-page .confirm, .talismans .confirm { background: var(--panel); border: 1px solid var(--accent); border-radius: 6px; padding: 8px 12px; margin: 8px 0; }
.build-columns { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 12px; margin: 10px 0; }
.build-row { background: var(--panel); border-radius: 6px; padding: 6px 10px; margin-bottom: 6px; font-size: 13px; }
.build-row-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.build-row-head b { width: 70px; }
.build-row-head input { flex: 1; min-width: 160px; }
.build-row input, .build-row select, .builds-page .filters-row input, .talisman-form input, .talisman-form select { background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 4px; padding: 3px 6px; font: inherit; }
.build-row-detail, .build-jewels { margin-top: 4px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.build-row .unforged { color: #ffb4a8; }
.build-jewels .chip button { background: none; border: 0; color: var(--muted); cursor: pointer; padding: 0 0 0 4px; }
.build-recipe { margin: 4px 0; padding-left: 20px; font-size: 12px; }
.build-result { background: var(--panel); border-radius: 6px; padding: 8px 12px; align-self: start; }
.build-result h3 { margin: 8px 0 4px; font-size: 14px; }
.build-result ul { margin: 2px 0; padding-left: 18px; }
.build-result .negative { color: #ff8a80; }
.build-result .warn { color: #ffb4a8; }
.build-result .meta { color: var(--muted); font-size: 12px; }
.build-res { display: flex; flex-wrap: wrap; gap: 4px 14px; list-style: none; padding-left: 0 !important; }
.talisman-form { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; background: var(--panel); border-radius: 6px; padding: 8px 12px; }
@media (max-width: 760px) { .build-columns { grid-template-columns: 1fr; } }
```

- [ ] **Step 5 : vérifier et commiter**

Run (dans `app/`) : `npm run typecheck`, `npm test` → PASS. Contrôle visuel facultatif : `npm run tauri dev`, entrée « Builds » (Nouveau, set Rathalos, talents actifs, joyau, « non forgée », envoi au comparateur).

```bash
git add app/src/modules/builds app/src/shell/history.ts app/src/shell/Sidebar.tsx app/src/App.tsx app/src/styles.css
git commit -m "feat(app): écran Builds (emplacements, joyaux, talents actifs, défense, envoi au comparateur)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : « Mes talismans » et « Essayer dans un build »

**Files:**
- Create: `app/src/modules/builds/TalismanSection.tsx`
- Modify: `app/src/modules/builds/BuildsPage.tsx`, `app/src/modules/collection/ArmorTab.tsx`, `app/src/modules/collection/CollectionPage.tsx`, `app/src/App.tsx`

**Interfaces:**
- Consumes: `talismanLabel`, `talismanToForm`, `talismanFromForm`, `EMPTY_TALISMAN_FORM`, `MAX_TALISMAN_SLOTS`, `upsertTalisman`, `buildsUsingTalisman`, `deleteTalisman`, `placeArmorInBuild`, `isArmorSlot`, `defaultBuildProfile` (Task 1) ; `BuildsPage` (Task 4) ; `ArmorPiece` (`app/src/domain/forgeTypes.ts`).
- Produces:

```ts
export function TalismanSection(p: {
  talismans: Talisman[]; trees: ReadonlyMap<string, SkillTree>; torsoUpTreeId: string | null; saved: SavedBuilds;
  onTalismans: (t: Talisman[]) => void; onSaved: (s: SavedBuilds) => void;
}): JSX.Element;
// BuildsPageProps.onTalismans: (t: Talisman[]) => void
// ArmorTab : prop onTryInBuild: (piece: ArmorPiece) => void ; bouton data-testid="armor-try-<id>" (title « Essayer dans un build »)
// CollectionPageProps.onTryInBuild: (piece: ArmorPiece) => void
```

Identifiants de test : `talismans`, `talisman-item` (`data-id`), `talisman-edit`, `talisman-delete`, `talisman-delete-confirm`, `talisman-delete-ok`, `talisman-add`, `talisman-form`, `talisman-name`, `talisman-tree1`, `talisman-points1`, `talisman-tree2`, `talisman-points2`, `talisman-slots`, `talisman-error`, `talisman-save`.

- [ ] **Step 1 : section « Mes talismans »**

```tsx
// app/src/modules/builds/TalismanSection.tsx
import { useState } from "react";
import {
  buildsUsingTalisman, deleteTalisman, EMPTY_TALISMAN_FORM, MAX_TALISMAN_SLOTS, talismanFromForm, talismanLabel, talismanToForm,
  upsertTalisman, type SavedBuilds, type SkillTree, type Talisman, type TalismanForm,
} from "../../domain/build";

export function TalismanSection({ talismans, trees, torsoUpTreeId, saved, onTalismans, onSaved }: {
  talismans: Talisman[];
  trees: ReadonlyMap<string, SkillTree>;
  torsoUpTreeId: string | null;
  saved: SavedBuilds;
  onTalismans: (t: Talisman[]) => void;
  onSaved: (s: SavedBuilds) => void;
}) {
  const [form, setForm] = useState<TalismanForm | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Talisman | null>(null);
  const choices = [...trees.values()].filter((t) => t.id !== torsoUpTreeId).sort((a, b) => a.nameFr.localeCompare(b.nameFr, "fr"));
  const usedBy = deleting ? buildsUsingTalisman(saved, deleting.id) : 0;

  const open = (t: Talisman | null) => {
    setForm(t ? talismanToForm(t) : EMPTY_TALISMAN_FORM);
    setEditing(t ? t.id : null);
    setFormError(null);
  };
  const patch = (change: Partial<TalismanForm>) => {
    if (form) setForm({ ...form, ...change });
  };
  const save = () => {
    if (!form) return;
    const r = talismanFromForm(form, editing ?? undefined);
    if (!r.ok) {
      setFormError(r.error);
      return;
    }
    onTalismans(upsertTalisman(talismans, r.talisman));
    setForm(null);
    setEditing(null);
  };
  const remove = (t: Talisman) => {
    const r = deleteTalisman(saved, talismans, t.id);
    onSaved(r.saved);
    onTalismans(r.talismans);
    setDeleting(null);
  };

  return (
    <section className="talismans" data-testid="talismans">
      <h3>Mes talismans</h3>
      {talismans.length === 0 ? (
        <p className="empty">Aucun talisman.</p>
      ) : (
        <ul>
          {talismans.map((t) => (
            <li key={t.id} data-testid="talisman-item" data-id={t.id}>
              {talismanLabel(t, trees)}{" "}
              <button data-testid="talisman-edit" onClick={() => open(t)}>Modifier</button>{" "}
              <button data-testid="talisman-delete" onClick={() => setDeleting(t)}>Supprimer</button>
            </li>
          ))}
        </ul>
      )}
      {deleting ? (
        <div className="confirm" data-testid="talisman-delete-confirm">
          Supprimer « {talismanLabel(deleting, trees)} » ?
          {usedBy > 0 ? ` Utilisé par ${usedBy} build${usedBy > 1 ? "s" : ""}, qui passer${usedBy > 1 ? "ont" : "a"} à « aucun talisman ».` : ""}{" "}
          <button data-testid="talisman-delete-ok" onClick={() => remove(deleting)}>Supprimer</button>{" "}
          <button onClick={() => setDeleting(null)}>Annuler</button>
        </div>
      ) : null}
      {form ? (
        <div className="talisman-form" data-testid="talisman-form">
          <label>
            Nom (facultatif){" "}
            <input data-testid="talisman-name" value={form.name} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <label>
            Talent principal{" "}
            <select data-testid="talisman-tree1" value={form.tree1} onChange={(e) => patch({ tree1: e.target.value })}>
              <option value="">—</option>
              {choices.map((t) => <option key={t.id} value={t.id}>{t.nameFr}</option>)}
            </select>
          </label>
          <input data-testid="talisman-points1" aria-label="Points du talent principal" inputMode="numeric" size={4}
            value={form.points1} onChange={(e) => patch({ points1: e.target.value })} />
          <label>
            Second talent{" "}
            <select data-testid="talisman-tree2" value={form.tree2} onChange={(e) => patch({ tree2: e.target.value })}>
              <option value="">Aucun</option>
              {choices.map((t) => <option key={t.id} value={t.id}>{t.nameFr}</option>)}
            </select>
          </label>
          <input data-testid="talisman-points2" aria-label="Points du second talent" inputMode="numeric" size={4} disabled={!form.tree2}
            value={form.points2} onChange={(e) => patch({ points2: e.target.value })} />
          <label>
            Emplacements{" "}
            <select data-testid="talisman-slots" value={form.slots} onChange={(e) => patch({ slots: e.target.value })}>
              {Array.from({ length: MAX_TALISMAN_SLOTS + 1 }, (_, n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
          </label>
          {formError ? <p className="warn" data-testid="talisman-error">{formError}</p> : null}
          <div className="panel-actions">
            <button data-testid="talisman-save" onClick={save}>Enregistrer</button>
            <button onClick={() => setForm(null)}>Annuler</button>
          </div>
        </div>
      ) : (
        <button data-testid="talisman-add" onClick={() => open(null)}>Ajouter un talisman</button>
      )}
    </section>
  );
}
```

- [ ] **Step 2 : branchement dans l'écran Builds**

`app/src/modules/builds/BuildsPage.tsx` :
- après `import { ResultPanel } from "./ResultPanel";` : `import { TalismanSection } from "./TalismanSection";`
- dans `BuildsPageProps`, après `talismans: Talisman[];` : `onTalismans: (t: Talisman[]) => void;`
- juste avant `    </article>` (fin du rendu) :

```tsx
      <TalismanSection talismans={p.talismans} trees={data.trees} torsoUpTreeId={data.torsoUpTreeId} saved={p.saved}
        onTalismans={p.onTalismans} onSaved={p.onSaved} />
```

- [ ] **Step 3 : « Essayer dans un build » dans la collection**

`app/src/modules/collection/ArmorTab.tsx` :
- remplacer la fonction `Piece` par :

```tsx
function Piece({ piece: p, state, onProgress, onTry }: {
  piece: ArmorPiece; state: ProgressState | null; onProgress: (id: string, s: ProgressState | null) => void; onTry: (p: ArmorPiece) => void;
}) {
  return (
    <span className={`armor-piece ${state ?? ""}`} data-testid="armor-piece" data-id={p.id}>
      {p.nameFr}
      <button data-testid={`armor-forged-${p.id}`} aria-pressed={state === "forged"} title="Forgée" onClick={() => onProgress(p.id, state === "forged" ? null : "forged")}>✓</button>
      <button data-testid={`armor-goal-${p.id}`} aria-pressed={state === "goal"} title="Objectif" onClick={() => onProgress(p.id, state === "goal" ? null : "goal")}>★</button>
      <button data-testid={`armor-try-${p.id}`} title="Essayer dans un build" onClick={() => onTry(p)}>⚒</button>
    </span>
  );
}
```

- remplacer les deux premières lignes de la signature de `ArmorTab` par :

```tsx
export function ArmorTab({ sets, orphans, progress, onProgress, profile, onProfile, showHidden, onTryInBuild }: {
  sets: ArmorSet[]; orphans: ArmorPiece[]; progress: ProgressMap; onProgress: (id: string, s: ProgressState | null) => void;
  profile: ArmorProfile; onProfile: (p: ArmorProfile) => void; showHidden: boolean; onTryInBuild: (piece: ArmorPiece) => void;
```

  (la ligne suivante `}) {` est inchangée)
- remplacer `<Piece key={p.id} piece={p} state={progress.get(p.id) ?? null} onProgress={onProgress} />` par
  `<Piece key={p.id} piece={p} state={progress.get(p.id) ?? null} onProgress={onProgress} onTry={onTryInBuild} />`

`app/src/modules/collection/CollectionPage.tsx` :
- dans `CollectionPageProps`, après `onOpenFarm: () => void;` : `onTryInBuild: (piece: ArmorPiece) => void;`
- dans le rendu de `ArmorTab`, remplacer `onProfile={p.onProfile} showHidden={p.showHidden} />` par
  `onProfile={p.onProfile} showHidden={p.showHidden} onTryInBuild={p.onTryInBuild} />`

`app/src/App.tsx` :
- remplacer `import { defaultBuildProfile, EMPTY_SAVED, parseSavedBuilds, parseTalismans, type Talisman } from "./domain/build";` par

```tsx
import { defaultBuildProfile, EMPTY_SAVED, isArmorSlot, parseSavedBuilds, parseTalismans, placeArmorInBuild, type Talisman } from "./domain/build";
import type { ArmorPiece } from "./domain/forgeTypes";
```

- remplacer `const [talismans] = useGameJson(` par `const [talismans, setTalismans] = useGameJson(`
- après le `useCallback` de `sendToComparator` :

```tsx
  const tryInBuild = useCallback((piece: ArmorPiece) => {
    if (!isArmorSlot(piece.slot)) return;
    setSavedBuilds(placeArmorInBuild(savedBuilds, { id: piece.id, slot: piece.slot, hunterType: piece.hunterType }, defaultBuildProfile(armorProfile)));
    openBuilds();
  }, [savedBuilds, setSavedBuilds, armorProfile, openBuilds]);
```

- dans le rendu de `BuildsPage`, remplacer `onOpen={openEntity} notify={data.notify} onSendToComparator={sendToComparator} />;` par
  `onOpen={openEntity} notify={data.notify} onSendToComparator={sendToComparator} onTalismans={setTalismans} />;`
- dans le rendu de `CollectionPage`, remplacer `profile={armorProfile} onProfile={setArmorProfile} onOpenFarm={openFarm} />;` par
  `profile={armorProfile} onProfile={setArmorProfile} onOpenFarm={openFarm} onTryInBuild={tryInBuild} />;`

- [ ] **Step 4 : vérifier et commiter**

Run (dans `app/`) : `npm run typecheck`, `npm test` → PASS. Contrôle visuel facultatif : `npm run tauri dev` (ajout d'un talisman, choix dans la ligne Talisman, suppression d'un talisman utilisé avec confirmation, bouton ⚒ d'une pièce dans Collection > Armures).

```bash
git add app/src/modules/builds app/src/modules/collection/ArmorTab.tsx app/src/modules/collection/CollectionPage.tsx app/src/App.tsx
git commit -m "feat(app): talismans du joueur et « Essayer dans un build » depuis la collection

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : Vraie base, bout en bout, documentation

**Files:**
- Modify: `app/tests/unit/realDb.test.ts`
- Create: `app/tests/e2e/builds.spec.ts`
- Modify: `README.md`, `docs/roadmap.md`, `docs/superpowers/specs/2026-11-12-constructeur-build-design.md` (section « Écarts d'implémentation », créée à la Task 1)

**Interfaces:**
- Consumes: tout ce qui précède ; `data/mh4u.game.db` (schéma 6, inchangé).

- [ ] **Step 1 : vraie base — build documenté par une source joueur**

Dans `app/tests/unit/realDb.test.ts`, ajouter les imports :

```ts
import { loadBuildData } from "../../src/data/queries/builds";
import { addJewel, computeBuild, newBuild } from "../../src/domain/build";
import { buildToComparator } from "../../src/domain/buildToComparator";
```

et, à la fin du `describe` :

```ts
  it("builds : set Rathalos (Rang Bas, Lame) d'après Kiranico ; Torse + et joyau ; conversion pour le comparateur", async () => {
    // Source joueur : Kiranico, liste des sets d'armure MH4U, bloc « Heaume Rathalos, Cotte Rathalos, Avant-bras Rathalos,
    // Tassette Rathalos, Grèves Rathalos » : « Attaque +15 Feu +7 Restaurer -10 ».
    // https://kiranico.com/fr/mh4u/armure/ensemble/tout
    const data = await loadBuildData(db);
    expect(data.torsoUpTreeId).toBe("mh4u:skilltree:1");
    expect(data.trees.get("mh4u:skilltree:1")!.nameFr).toBe("Torse +");
    const base = newBuild("Rathalos", "Blade", "Male", "r");
    const set = {
      ...base,
      armor: { Head: "mh4u:armor:2240", Body: "mh4u:armor:2241", Arms: "mh4u:armor:2242", Waist: "mh4u:armor:2243", Legs: "mh4u:armor:2244" },
    };
    const r = computeBuild(set, data, []);
    expect(Object.fromEntries(r.trees.map((t) => [t.treeName, t.total]))).toEqual({ Attaque: 15, Feu: 7, Restaurer: -10 });
    expect(r.active.map((s) => s.nameFr)).toEqual(["Attaque +2", "Restauration -"]);
    expect(r.trees.find((t) => t.treeName === "Attaque")!.next).toEqual({ points: 20, nameFr: "Attaque +3", missing: 5 });
    expect(r.defense).toEqual({ base: 115, max: 625 });
    expect(r.res).toEqual({ fire: 10, water: 0, thunder: -10, ice: 0, dragon: -15 });
    expect(r.warnings).toEqual([]);
    // Grèves en alliage (Torse +) à la place des Grèves Rathalos : elles recopient la Cotte Rathalos (Attaque 2, Feu 2, Restaurer -2).
    // Joyau Attaque 2 (Attaque +3, Défense -1) dans la Casca Daora (2 emplacements). Attaque 3+2+5+2+2+3 = 17.
    const variant = addJewel({ ...set, weaponId: "mh4u:weapon:6705", armor: { ...set.armor, Legs: "mh4u:armor:1953" } },
      "weapon", "mh4u:decoration:1632", data, [])!;
    const v = computeBuild(variant, data, []);
    expect(Object.fromEntries(v.trees.map((t) => [t.treeName, t.total]))).toEqual({ Attaque: 17, Feu: 8, Restaurer: -10, Défense: -1 });
    expect(v.active.map((s) => s.nameFr)).toEqual(["Attaque +2", "Restauration -"]);
    expect(v.defense).toEqual({ base: 100, max: 614 });
    const rules = (await loadDamageRules(db))!;
    const out = buildToComparator("Rathalos", data.weapons.get("mh4u:weapon:6705")!, v.active, rules.modifiers);
    expect(out.config.weaponId).toBe("mh4u:weapon:6705");
    expect(out.config.modifierIds).toEqual(["mh4u:modifier:attack_up_m"]);
    expect(out.ignored).toEqual(["Restauration -"]);
  });
```

Run (dans `app/`) : `npm test -- realDb` → PASS.

- [ ] **Step 2 : bout en bout**

```ts
// app/tests/e2e/builds.spec.ts
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { launchApp, makeTempDir, removeTempDirs } from "./harness";

test.afterEach(removeTempDirs);
const DATA = join(import.meta.dirname, "..", "..", "..", "data");
// Set Rathalos Rang Bas Lame : Attaque 15, Feu 7, Restaurer -10 (Kiranico).
const RATHALOS: [string, string, string][] = [
  ["Head", "Heaume Rathalos", "mh4u:armor:2240"],
  ["Body", "Cotte Rathalos", "mh4u:armor:2241"],
  ["Arms", "Avant-bras Rathalos", "mh4u:armor:2242"],
  ["Waist", "Tassette Rathalos", "mh4u:armor:2243"],
  ["Legs", "Grèves Rathalos", "mh4u:armor:2244"],
];

async function launch(userDir = makeTempDir("mhapp-user-")) {
  const app = await launchApp({ dataDir: DATA, userDir });
  await expect(app.page.locator(".home")).toBeVisible();
  return app;
}

async function openBuilds(page: Page) {
  await page.getByTestId("sidebar-builds").click();
  await expect(page.getByTestId("builds-page")).toBeVisible();
}

async function pick(page: Page, slot: string, label: string, id: string) {
  await page.getByTestId(`build-pick-${slot}`).fill(label);
  await expect(page.getByTestId(`build-row-${slot}`)).toHaveAttribute("data-id", id);
}

const skill = (page: Page, name: string) => page.getByTestId("build-skill").filter({ hasText: name });

test("builds : composer un build, ajouter un talisman, envoyer au comparateur ; retrouvé au redémarrage", async () => {
  const userDir = makeTempDir("mhapp-user-");
  let app = await launch(userDir);
  try {
    const page = app.page;
    await openBuilds(page);
    await expect(page.getByTestId("builds-empty")).toBeVisible();
    await page.getByTestId("build-new").click();
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Build 1");
    for (const [slot, name, id] of RATHALOS) await pick(page, slot, name, id);
    // Un talent s'active ; un talent négatif en rouge ; distance au palier suivant ; défense et résistances.
    await expect(skill(page, "Attaque +2")).toBeVisible();
    await expect(page.locator('[data-testid="build-skill"][data-negative="true"]')).toHaveText("Restauration -");
    await expect(page.locator('[data-testid="build-tree"][data-id="mh4u:skilltree:31"]')).toHaveText("Attaque 15/20 : encore 5");
    await expect(page.getByTestId("build-defense")).toHaveText("Défense 115 → 625");
    await expect(page.getByTestId("build-res-dragon")).toHaveText("Dragon -15");
    // Talisman Attaque +5 sans emplacement : 20 points, Attaque +3.
    await page.getByTestId("talisman-add").click();
    await page.getByTestId("talisman-name").fill("Talisman test");
    await page.getByTestId("talisman-tree1").selectOption({ label: "Attaque" });
    await page.getByTestId("talisman-points1").fill("5");
    await page.getByTestId("talisman-save").click();
    await expect(page.getByTestId("talisman-item")).toHaveCount(1);
    await page.getByTestId("build-talisman").selectOption({ label: "Talisman test (Attaque +5)" });
    await expect(skill(page, "Attaque +3")).toBeVisible();
    await expect(skill(page, "Attaque +2")).toHaveCount(0);
    // Pièce non forgée : « + objectif ».
    await expect(page.getByTestId("build-unforged-Head")).toBeVisible();
    await page.getByTestId("build-goal-Head").click();
    await expect(page.getByTestId("build-goal-Head")).toHaveAttribute("aria-pressed", "true");
    // Envoi au comparateur : nouvelle configuration avec l'arme et Attaque +3.
    await pick(page, "weapon", "Casca Daora · Volto-hache", "mh4u:weapon:6705");
    await expect(page.getByTestId("build-comparator-ignored")).toContainText("Restauration -");
    await page.getByTestId("build-send").click();
    await expect(page.getByTestId("comparator-page")).toBeVisible();
    await expect(page.getByTestId("config-column")).toHaveCount(2);
    const column = page.getByTestId("config-column").nth(1);
    await expect(column.getByTestId("config-name")).toHaveValue("Build 1");
    await expect(column.getByTestId("config-weapon")).toHaveValue("Casca Daora · Volto-hache");
    await expect(column.getByTestId("config-modifier-mh4u:modifier:attack_up_l")).toBeChecked();
  } finally {
    await app.close();
  }
  app = await launch(userDir);
  try {
    const page = app.page;
    await openBuilds(page);
    await expect(page.getByTestId("build-select").locator("option:checked")).toHaveText("Build 1");
    await expect(page.getByTestId("build-pick-Head")).toHaveValue("Heaume Rathalos");
    await expect(page.getByTestId("talisman-item")).toHaveCount(1);
    await expect(skill(page, "Attaque +3")).toBeVisible();
    await expect(page.getByTestId("build-goal-Head")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("sidebar-comparator").click();
    await expect(page.getByTestId("config-column")).toHaveCount(2);
  } finally {
    await app.close();
  }
});

test("builds : « Essayer dans un build » depuis la collection, « seulement mes pièces forgées », cohérence du profil", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await page.getByTestId("sidebar-collection").click();
    await expect(page.getByTestId("collection-total")).toBeVisible();
    await page.getByTestId("collection-tab-armor").click();
    await page.getByTestId("armor-forged-mh4u:armor:2240").click();
    await expect(page.getByTestId("armor-forged-mh4u:armor:2240")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("armor-try-mh4u:armor:2241").click();
    await expect(page.getByTestId("builds-page")).toBeVisible();
    await expect(page.getByTestId("build-pick-Body")).toHaveValue("Cotte Rathalos");
    const heads = page.locator("#build-list-Head option");
    await expect.poll(() => heads.count()).toBeGreaterThan(1);
    await page.getByTestId("build-forged-only").check();
    await expect(heads).toHaveCount(1);
    await expect(heads.first()).toHaveAttribute("value", "Heaume Rathalos");
    await pick(page, "Head", "Heaume Rathalos", "mh4u:armor:2240");
    await expect(page.getByTestId("build-unforged-Head")).toHaveCount(0);
    await expect(page.getByTestId("build-unforged-Body")).toBeVisible();
    await page.getByTestId("build-recipe-Body").click();
    await expect(page.getByTestId("build-recipe-list-Body").getByRole("button").first()).toBeVisible();
    await page.getByTestId("build-hunter").selectOption("Gunner");
    await expect(heads).toHaveCount(0);
    await expect(page.getByTestId("build-warning").filter({ hasText: "« Cotte Rathalos » : pièce réservée aux Lames." })).toHaveCount(1);
  } finally {
    await app.close();
  }
});

test("builds : joyau retiré quand la pièce change ; dupliquer, renommer, supprimer", async () => {
  const app = await launch();
  try {
    const page = app.page;
    await openBuilds(page);
    await page.getByTestId("build-new").click();
    await pick(page, "Arms", "Avant-bras Rathalos", "mh4u:armor:2242");
    await page.getByTestId("build-jewel-add-Arms").selectOption("mh4u:decoration:1631");
    await expect(page.getByTestId("build-jewel-Arms")).toHaveCount(1);
    await expect(page.getByTestId("build-jewel-add-Arms")).toHaveCount(0);
    await pick(page, "Arms", "Avant-bras Kut-Ku", "mh4u:armor:2142");
    await expect(page.getByTestId("build-jewel-Arms")).toHaveCount(0);
    await expect(page.getByTestId("build-warning").filter({ hasText: "Joyau « Joyau Attaque 1 » retiré (Bras) : plus de place." })).toHaveCount(1);
    const checked = page.getByTestId("build-select").locator("option:checked");
    await page.getByTestId("build-duplicate").click();
    await expect(checked).toHaveText("Build 1 (copie)");
    await page.getByTestId("build-rename").click();
    await page.getByTestId("build-rename-input").fill("Mon build");
    await page.getByTestId("build-rename-ok").click();
    await expect(checked).toHaveText("Mon build");
    await expect(page.getByTestId("build-pick-Arms")).toHaveValue("Avant-bras Kut-Ku");
    await page.getByTestId("build-delete").click();
    await expect(page.getByTestId("build-delete-confirm")).toContainText("Mon build");
    await page.getByTestId("build-delete-ok").click();
    await expect(page.getByTestId("build-select").locator("option")).toHaveCount(1);
    await expect(checked).toHaveText("Build 1");
  } finally {
    await app.close();
  }
});
```

Run (dans `app/`) : `npm run test:e2e` → PASS (toutes les specs).

- [ ] **Step 3 : documentation**

- `README.md`, nouvelle section après « ## Progression » (avant « ## Tests ») :

```markdown
## Builds

Accès : entrée « Builds » de la barre latérale, ou bouton ⚒ « Essayer dans un build » d'une pièce dans Collection > Armures (la pièce va dans le build courant, sinon dans un nouveau build).

L'en-tête choisit le build enregistré (Nouveau, Dupliquer, Renommer, Supprimer avec confirmation), le profil Lame / Artilleur, le personnage (homme / femme) et l'interrupteur « Seulement mes pièces forgées ». À gauche, une ligne par emplacement (arme, tête, torse, bras, taille, jambes, talisman) : recherche par nom, filtre de rang (Rang Bas, Rang Haut, Rang G), points de talent de l'élément, emplacements (● occupé, ○ libre) et joyaux qui tiennent dans la place restante ; une pièce ou une arme non forgée affiche « non forgée », sa recette et « + objectif » (état « objectif » de la collection). Les pièces incompatibles avec le profil ou le personnage ne sont pas proposées ; une incohérence (pièce déjà choisie, profil changé) est signalée, le build reste calculé.

À droite : talents actifs (positifs puis négatifs, en rouge), points par arbre avec la distance au prochain palier (« Attaque 13/15 : encore 2 »), défense « base → max », les 5 résistances, les avertissements (incohérence, élément disparu de la base, joyau retiré) et « Envoyer au comparateur », qui crée une nouvelle configuration avec l'arme (corps à corps) et les modificateurs des talents actifs ; les talents sans modificateur sont listés « ignorés par le comparateur ». Une pièce « Torse + » recopie les points du torse, joyaux du torse compris.

« Mes talismans » : talent principal et points, second talent facultatif (points positifs ou négatifs), 0 à 3 emplacements, nom facultatif. Supprimer un talisman utilisé demande confirmation et retire le talisman des builds concernés.

Builds et talismans sont enregistrés par jeu dans `user.db` (réglages `build.saved` et `build.talismans`) ; aucune donnée n'est écrite dans la base de jeu.
```

- `docs/roadmap.md`, ligne du sous-projet 6 : remplacer `| En cours (spec 2026-11-12) |` par `| ✅ Terminé (spec et plan 2026-11-12) |`.
- Spec, à la suite de la section « Écarts d'implémentation » créée à la Task 1 (après la ligne sur la limite de talents actifs) :

```markdown
- « Fiche d'armure » : l'appli n'a pas de fiche d'armure ; le bouton « Essayer dans un build » (⚒) est sur chaque pièce de Collection > Armures. La pièce va dans le build courant ; s'il n'y en a pas, un nouveau build est créé avec le profil de la pièce.
- Recette d'une pièce non forgée : affichée sous la ligne (matériaux de fabrication et d'amélioration, liens vers les fiches des objets), faute de fiche d'armure ; même présentation pour l'arme.
- « Non forgée », recette et « + objectif » valent aussi pour l'arme ; « Seulement mes pièces forgées » filtre aussi les armes et est enregistré avec les builds (`build.saved`).
- Torse + : arbre repéré par son nom anglais « Torso Up » (`mh4u:skilltree:1` dans la vraie base) ; il n'est ni compté ni affiché comme talent. Les joyaux posés sur une pièce Torse + comptent normalement.
- Rang d'une pièce : rang de son set, sinon d'après sa rareté (1–3 Rang Bas, 4–7 Rang Haut, 8 et plus Rang G) ; rang d'une arme d'après sa rareté. Un élément de rareté inconnue n'apparaît qu'avec « Tous les rangs ».
- Profil : l'arme est aussi contrôlée (arc et fusarbalètes = Artilleur, autres armes = Lame).
- Défense et résistances : une valeur inconnue (NULL) d'une pièce portée donne « — » ; la défense éventuelle de l'arme n'est pas comptée.
- Distance au prochain palier : seulement pour les totaux positifs.
- Talismans : points de -20 à +20, non nuls, pour les deux talents.
- Comparateur : pour un talent lié à plusieurs modificateurs (Ténacité), celui de rang le plus bas ; un seul modificateur par groupe de cumul (rang le plus haut) ; une arme à distance n'est pas envoyée ; comparateur plein (4 configurations) : message, rien n'est envoyé.
- Messages des éléments retirés (pièce changée, élément disparu) : affichés dans les avertissements jusqu'à « Effacer les messages » ou un changement de build.
```

- [ ] **Step 4 : vérification complète et commit**

Run : dans `app/` : `npm test`, `npm run typecheck`, `npm run test:e2e` → tout passe ; à la racine : `.venv/Scripts/python -m pytest -q` → PASS (pipeline inchangé) ; `git status --short` ne montre ni `data/`, ni `pipeline/sources/`, ni `.superpowers/`.

```bash
git add app/tests/unit/realDb.test.ts app/tests/e2e/builds.spec.ts README.md docs/roadmap.md docs/superpowers/specs/2026-11-12-constructeur-build-design.md
git commit -m "test: builds sur la vraie base et de bout en bout ; documentation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Couverture de la spec (auto-relecture)

| Spec | Tâche |
|---|---|
| 1. Composition (arme, 5 pièces, talisman, joyaux par élément) | 1, 4 |
| 1. Points de talent (pièces, talisman, joyaux) | 1 (tests « somme »), 2 (base de test), 6 (vraie base) |
| 1. Torse + (pas de points propres, copie du torse joyaux compris, une copie par pièce) | 1 (une et deux pièces), 6 (Grèves en alliage) |
| 1. Talents actifs : seuils positifs et négatifs, palier le plus haut ; limite sourcée | 1 (Step 1 recherche, tests « paliers ») |
| 1. Joyaux : taille N, somme ≤ emplacements, `jp_only` non proposés | 1, 4 |
| 1. Cohérence profil / sexe signalée, build calculé | 1, 4, 6 (e2e) |
| 1. Défense base → max, 5 résistances | 1, 4, 6 |
| 2. Accès : barre latérale, « Essayer dans un build » | 4, 5, 6 (e2e) |
| 2. En-tête : choix du build, Nouveau, Dupliquer, Renommer, Supprimer (confirmation), profil, sexe, « seulement mes pièces forgées » | 4, 6 (e2e) |
| 2. Colonne gauche : recherche, filtre de rang, pièces incompatibles masquées, points, emplacements, joyaux qui tiennent | 1 (candidats), 4 |
| 2. « non forgée », lien vers la recette, « + objectif » | 2 (`loadRecipe`), 4, 6 (e2e) |
| 2. Colonne droite : talents (négatifs en rouge), « Attaque 13/15 : encore 2 », défense, résistances, avertissements, « Envoyer au comparateur » | 1 (`treeLineText`), 4, 6 |
| 2. « Mes talismans » : ajouter, modifier, supprimer ; sélecteur du build | 1, 5, 6 (e2e) |
| 3. Lien comparateur : nouvelle configuration, `source_kind = 'skill'` / `source_id`, talents ignorés listés, pas de lien vivant | 3, 4, 6 |
| 4. Architecture (fichiers, réglages `build.saved` et `build.talismans`, aucune modification du pipeline) | 1 à 5 |
| 5. Builds ou talismans illisibles : liste vide et notification (`useGameJson`) | 1 (`parseSavedBuilds`, `parseTalismans`), 4 |
| 5. Élément disparu : emplacement vidé, avertissement | 1 (`sanitizeBuild`), 4 |
| 5. Joyau qui ne tient plus : retiré, message | 1 (`setGear`), 4, 6 (e2e) |
| 5. Suppression d'un talisman utilisé : confirmation avec le nombre de builds, « aucun talisman » | 1 (`deleteTalisman`), 5 |
| 6. Tests domaine, comparateur, vraie base, bout en bout (talent qui s'active, talisman, forgées, comparateur, redémarrage) | 1, 3, 6 |
