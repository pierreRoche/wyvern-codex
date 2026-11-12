export type ProgressState = "forged" | "goal" | "done";
export type ProgressMap = ReadonlyMap<string, ProgressState>;
export interface RecipeLine { itemId: string; itemName: string; quantity: number }
export interface Recipes { create: RecipeLine[]; upgrade: RecipeLine[] }
export interface ForgeWeapon { id: string; nameFr: string; type: string; parentId: string | null; rarity: number | null; attack: number; jpOnly: boolean; creationCost: number | null; upgradeCost: number | null }
export type ArmorSlot = "Head" | "Body" | "Arms" | "Waist" | "Legs";
export interface ArmorPiece { id: string; nameFr: string; slot: string; hunterType: string; gender: string; rarity: number | null; jpOnly: boolean; setId: string | null; creationCost: number | null }
export interface ArmorSet { id: string; nameFr: string; rank: "LR" | "HR" | "G"; hunterType: string; rarity: number | null; pieces: ArmorPiece[] }
export interface PathStep { entityId: string; kind: "create" | "upgrade"; items: RecipeLine[]; zenny: number | null }
export interface ForgePath { goalId: string; startFrom: string | null; steps: PathStep[]; complete: boolean }
