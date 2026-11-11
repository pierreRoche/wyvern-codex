export type HitType = "cut" | "impact";
export const DAMAGE_ELEMENTS = ["fire", "water", "thunder", "ice", "dragon"] as const;
export type DamageElement = (typeof DAMAGE_ELEMENTS)[number];
export interface DamageConstants { displayMultiplier: Record<string, number>; sharpnessRaw: number[]; sharpnessElement: number[]; critMultiplier: number; negativeCritMultiplier: number; elementDivisor: number; weaknessExploit: { threshold: number; affinity?: number; hitzone_add?: number }; elementMultCap?: number }
export interface ComboHit { mv: number; type: HitType }
export interface Combo { id: string; weaponType: string; nameFr: string; hits: ComboHit[]; elementMult: number; isReference: boolean; estimate: boolean }
export interface Effects { attack_add?: number; attack_mult?: number; affinity_add?: number; element_add?: number; element_mult?: number; element_types?: string[]; sharpness_plus?: number; awaken?: boolean; weakness_exploit?: boolean; combo?: string; fixed_damage_table?: Record<string, number>; fixed_share?: number }
export type ModifierKind = "skill" | "item" | "food" | "felyne" | "other";
export interface ModifierDef { id: string; kind: ModifierKind; skillId: string | null; nameFr: string; group: string; rank: number; effects: Effects; estimate: boolean }
export interface WeaponOption { id: string; nameFr: string; weaponTypes: string[]; condition: { phial?: string; shelling_type?: string }; effects: Effects; estimate: boolean }
export interface DamageRules { constants: DamageConstants; constantsEstimate: boolean; combos: Combo[]; modifiers: ModifierDef[]; options: WeaponOption[] }
export interface WeaponElement { type: string; value: number; awaken: boolean }
export interface WeaponStats { id: string; nameFr: string; type: string; displayAttack: number; affinity: number; elements: WeaponElement[]; sharpness: { base: number[]; plus1: number[] } | null; phial: string | null; shellingType: string | null }
export type PartKey = "cut" | "impact" | DamageElement;
export interface PartHitzones { part: string; values: Record<PartKey, number | null> }
export interface DamageInput { sharpness: number | null; optionId: string | null; modifierIds: string[] }
export interface PartDamage { part: string; raw: number; element: number; fixed: number; total: number; affinity: number }
export interface DamageTotals { raw: number; element: number; fixed: number; total: number }
export interface RejectedModifier { modifier: ModifierDef; reason: string }
export type DamageResult =
  | { ok: true; combo: Combo; option: WeaponOption | null; attack: number; affinity: number; elements: { type: string; value: number }[]; sharpness: number | null; maxSharpness: number | null; parts: PartDamage[]; average: DamageTotals; applied: ModifierDef[]; rejected: RejectedModifier[]; warnings: string[]; estimate: boolean }
  | { ok: false; error: string };
