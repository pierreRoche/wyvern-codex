import { buildsEn } from "./areas/builds";
import { canteenEn } from "./areas/canteen";
import { comparatorEn } from "./areas/comparator";
import { commonEn } from "./areas/common";
import { farmEn } from "./areas/farm";
import { encyclopediaEn } from "./areas/encyclopedia";
import { gearEn } from "./areas/gear";
import { progressionEn } from "./areas/progression";
import { settingsEn } from "./areas/settings";
import { termsEn } from "./areas/terms";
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
    skilltree: { full: "Skill trees", short: "Tree" },
  },
  sidebar: {
    categories: "Categories",
    comparator: { full: "Comparator", short: "Comp.", title: "Damage comparator" },
    collection: { full: "Collection", short: "Coll.", title: "Collection" },
    farm: { full: "Farm", short: "Farm", title: "Farm" },
    progression: { full: "Progress", short: "Prog.", title: "Progress" },
    builds: { full: "Builds", short: "Build", title: "Builds" },
    canteen: { full: "Canteen", short: "Cant.", title: "Canteen" },
  },
  search: {
    dialog: "Search",
    placeholder: "Search for a monster, an item, a quest…",
    empty: "No results",
  },
  settings: settingsEn,
  terms: termsEn,
  common: commonEn,
  encyclopedia: encyclopediaEn,
  gear: gearEn,
  comparator: comparatorEn,
  farm: farmEn,
  progression: progressionEn,
  builds: buildsEn,
  canteen: canteenEn,
};
