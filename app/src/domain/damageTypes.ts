export type HitType = "cut" | "impact";
export const DAMAGE_ELEMENTS = ["fire", "water", "thunder", "ice", "dragon"] as const;
export type DamageElement = (typeof DAMAGE_ELEMENTS)[number];
export interface DamageConstants { displayMultiplier: Record<string, number>; sharpnessRaw: number[]; sharpnessElement: number[]; critMultiplier: number; negativeCritMultiplier: number; elementDivisor: number; weaknessExploit: { threshold: number; affinity?: number; hitzone_add?: number }; elementMultCap?: number }
export interface ComboHit { mv: number; type: HitType }
export interface Combo { id: string; weaponType: string; nameFr: string; hits: ComboHit[]; elementMult: number; isReference: boolean; estimate: boolean }
/** Coup exact d'une arme de corps à corps (motion_values, kind « move ») : ses impacts s'additionnent. */
export interface Move extends Combo { modeFr: string; sortOrder: number; nameToConfirm: boolean }
/** Une quête où apparaît le monstre, avec ses multiplicateurs (null = inconnu). */
export interface QuestDefense { questId: string; nameFr: string; hub: string; stars: number; rank: string; unstable: boolean; defense: number | null; hp: number | null; attack: number | null; estimate: boolean; source: string | null }
export interface Effects { attack_add?: number; attack_mult?: number; affinity_add?: number; element_add?: number; element_mult?: number; element_types?: string[]; sharpness_plus?: number; awaken?: boolean; weakness_exploit?: boolean; combo?: string; fixed_damage_table?: Record<string, number>; fixed_share?: number; shot_mult?: number; shot_mult_by_class?: Partial<Record<WeaponClass, number>>; shot_groups?: string[]; fixed_mult?: number }
export type ModifierKind = "skill" | "item" | "food" | "felyne" | "other";
/** Portée d'un modificateur : corps à corps, tir ou les deux (absent = les deux). */
export type ModifierScope = "melee" | "ranged" | "both";
export interface ModifierDef { id: string; kind: ModifierKind; skillId: string | null; nameFr: string; group: string; rank: number; effects: Effects; estimate: boolean; scope?: ModifierScope }
export interface WeaponOption { id: string; nameFr: string; weaponTypes: string[]; condition: { phial?: string; shelling_type?: string }; effects: Effects; estimate: boolean }
export interface DamageRules { constants: DamageConstants; constantsEstimate: boolean; combos: Combo[]; modifiers: ModifierDef[]; options: WeaponOption[]; ranged?: RangedRules | null }
export interface WeaponElement { type: string; value: number; awaken: boolean }
export interface WeaponStats { id: string; nameFr: string; type: string; displayAttack: number; affinity: number; elements: WeaponElement[]; sharpness: { base: number[]; plus1: number[] } | null; phial: string | null; shellingType: string | null }
export type PartKey = "cut" | "impact" | "shot" | DamageElement;
export interface PartHitzones { part: string; values: Record<PartKey, number | null> }
/** moveId : coup choisi (absent ou null = combinaison de référence). */
export interface DamageInput { sharpness: number | null; optionId: string | null; modifierIds: string[]; moveId?: string | null }
export interface PartDamage { part: string; raw: number; element: number; fixed: number; total: number; affinity: number }
export interface DamageTotals { raw: number; element: number; fixed: number; total: number }
export interface RejectedModifier { modifier: ModifierDef; reason: string }
export type DamageResult =
  | { ok: true; kind: "melee"; combo: Combo; move: Move | null; defense: number; option: WeaponOption | null; attack: number; affinity: number; elements: { type: string; value: number }[]; sharpness: number | null; maxSharpness: number | null; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };

// Tir : arcs et fusarbalètes.
export type WeaponClass = "bow" | "bowgun";
/** fixed : élément par impact ; attack : attaque réelle × valeur ; weapon (arc) : élément de l'arc × valeur. */
export type ShotElementMode = "fixed" | "attack" | "weapon";
export interface ShotElement { type: DamageElement | null; mode: ShotElementMode; value: number }
export interface ShotHit { count: number; mv: number; element: ShotElement | null; fixed: number }
export interface Distance { inside: number; outside: number }
export interface RangedShot { id: string; weaponClass: WeaponClass; ghs: string; nameFr: string; group: string; hits: ShotHit[]; criticalDistance: boolean | Distance; estimate: boolean }
export interface CoatingEffects { raw_mult?: number; element_mult?: number }
export interface RangedCoating { id: string; ghs: string; nameFr: string; effects: CoatingEffects; estimate: boolean }
export interface RangedConstants { criticalDistance: Distance; bowCharge: { raw: number[]; element: number[] }; rawCorrection: Record<string, number>; starNote: Record<WeaponClass, string> }
export interface RangedRules { constants: RangedConstants; constantsEstimate: boolean; rawCorrectionEstimate: boolean; shots: RangedShot[]; coatings: RangedCoating[] }
/** Munition (fusarbalète : position dans la liste GHS) ou niveau de charge (arc : position = niveau). */
export interface WeaponShot { position: number; shotId: string; capacity: number | null; starred: boolean }
export interface RangedLoadout { shots: WeaponShot[]; coatingIds: string[] }
export interface RangedInput { shotId: string | null; charge: number | null; coatingId: string | null; hits: number | null; outOfRange: boolean; modifierIds: string[] }
export type RangedResult =
  | { ok: true; kind: "ranged"; shot: RangedShot; weaponShot: WeaponShot; coating: RangedCoating | null; impacts: number; defense: number; attack: number; affinity: number; elements: { type: string; value: number }[]; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };
export type ComparatorResult = DamageResult | RangedResult;
