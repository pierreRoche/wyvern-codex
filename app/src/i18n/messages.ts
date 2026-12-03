import { en } from "./en";
import { fr, type Messages } from "./fr";
import type { Lang } from "./lang";

/** Dictionnaires par langue ; sans React ni JSX, donc importable depuis le Web Worker. */
export const MESSAGES: Record<Lang, Messages> = { fr, en };
