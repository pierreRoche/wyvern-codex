/** Termes du jeu partagés par plusieurs écrans. */
/** Identifiants de type d'arme et de pièce d'armure : une clé manquante dans une langue ne compile pas ; l'index texte reste permis. */
type WeaponTypeId = "great_sword" | "long_sword" | "sword_and_shield" | "dual_blades" | "hammer" | "hunting_horn" | "lance"
  | "gunlance" | "switch_axe" | "charge_blade" | "insect_glaive" | "bow" | "light_bowgun" | "heavy_bowgun";
type ArmorPartId = "Head" | "Body" | "Arms" | "Waist" | "Legs";
type Labels<K extends string> = Record<K, string> & Record<string, string>;

const weaponTypesFr: Labels<WeaponTypeId> = {
    great_sword: "Grande épée", long_sword: "Épée longue", sword_and_shield: "Épée et bouclier", dual_blades: "Lames doubles",
    hammer: "Marteau", hunting_horn: "Corne de chasse", lance: "Lance", gunlance: "Lancecanon", switch_axe: "Morpho-hache",
    charge_blade: "Volto-hache", insect_glaive: "Insectoglaive",
    bow: "Arc", light_bowgun: "Fusarbalète léger", heavy_bowgun: "Fusarbalète lourd",
};
const armorPartsFr: Labels<ArmorPartId> = { Head: "Tête", Body: "Torse", Arms: "Bras", Waist: "Taille", Legs: "Jambes" };

export const termsFr = {
  ranks: { LR: "Inf.", HR: "Sup.", G: "G" } as Record<"LR" | "HR" | "G", string>,
  rankNames: { LR: "Rang inférieur", HR: "Rang supérieur", G: "Rang G" } as Record<"LR" | "HR" | "G", string>,
  hubs: { guild: "Guilde", caravan: "Caravane", event: "Événement" } as Record<"guild" | "caravan" | "event", string>,
  weaponTypes: weaponTypesFr,
  elements: { fire: "Feu", water: "Eau", thunder: "Foudre", ice: "Glace", dragon: "Dragon" } as Record<"fire" | "water" | "thunder" | "ice" | "dragon", string>,
  statuses: { poison: "Poison", paralysis: "Paralysie", sleep: "Sommeil", blast: "Explosif" } as Record<"poison" | "paralysis" | "sleep" | "blast", string>,
  damageTypes: { cut: "Tranchant", impact: "Contondant", shot: "Tir" } as Record<"cut" | "impact" | "shot", string>,
  /** Valeurs stockées dans la base : « Blade » / « Gunner ». */
  hunterTypes: { Blade: "Lame", Gunner: "Artilleur" } as Record<"Blade" | "Gunner", string>,
  /** Valeurs stockées dans la base : « Male » / « Female ». */
  genders: { Male: "Homme", Female: "Femme" } as Record<"Male" | "Female", string>,
  armorParts: armorPartsFr,
};

export const termsEn: typeof termsFr = {
  ranks: { LR: "LR", HR: "HR", G: "G" },
  rankNames: { LR: "Low Rank", HR: "High Rank", G: "G Rank" },
  hubs: { guild: "Guild", caravan: "Caravan", event: "Event" },
  weaponTypes: {
    great_sword: "Great Sword", long_sword: "Long Sword", sword_and_shield: "Sword and Shield", dual_blades: "Dual Blades",
    hammer: "Hammer", hunting_horn: "Hunting Horn", lance: "Lance", gunlance: "Gunlance", switch_axe: "Switch Axe",
    charge_blade: "Charge Blade", insect_glaive: "Insect Glaive",
    bow: "Bow", light_bowgun: "Light Bowgun", heavy_bowgun: "Heavy Bowgun",
  },
  elements: { fire: "Fire", water: "Water", thunder: "Thunder", ice: "Ice", dragon: "Dragon" },
  statuses: { poison: "Poison", paralysis: "Paralysis", sleep: "Sleep", blast: "Blast" },
  damageTypes: { cut: "Cut", impact: "Impact", shot: "Shot" },
  hunterTypes: { Blade: "Blademaster", Gunner: "Gunner" },
  genders: { Male: "Male", Female: "Female" },
  armorParts: { Head: "Head", Body: "Body", Arms: "Arms", Waist: "Waist", Legs: "Legs" },
};
