import { buildsFr } from "./areas/builds";
import { canteenFr } from "./areas/canteen";
import { comparatorFr } from "./areas/comparator";
import { commonFr } from "./areas/common";
import { farmFr } from "./areas/farm";
import { encyclopediaFr } from "./areas/encyclopedia";
import { gearFr } from "./areas/gear";
import { progressionFr } from "./areas/progression";
import { settingsFr } from "./areas/settings";
import { termsFr } from "./areas/terms";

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
    skilltree: { full: "Arbres de talent", short: "Arbr." },
  },
  sidebar: {
    categories: "Catégories",
    comparator: { full: "Comparateur", short: "Comp.", title: "Comparateur de dégâts" },
    collection: { full: "Collection", short: "Coll.", title: "Collection" },
    farm: { full: "Farm", short: "Farm", title: "Farm" },
    progression: { full: "Progression", short: "Prog.", title: "Progression" },
    builds: { full: "Builds", short: "Build", title: "Builds" },
    canteen: { full: "Cantine", short: "Cant.", title: "Cantine" },
  },
  search: {
    dialog: "Recherche",
    placeholder: "Rechercher un monstre, un objet, une quête…",
    empty: "Aucun résultat",
  },
  settings: settingsFr,
  terms: termsFr,
  common: commonFr,
  encyclopedia: encyclopediaFr,
  gear: gearFr,
  comparator: comparatorFr,
  farm: farmFr,
  progression: progressionFr,
  builds: buildsFr,
  canteen: canteenFr,
};

export type Messages = typeof fr;
