import { createContext, useContext, useMemo, type ReactNode } from "react";
import { en } from "./en";
import { fr, type Messages } from "./fr";
import type { Lang } from "./lang";

export type { Lang } from "./lang";
export type { Messages } from "./fr";

export const MESSAGES: Record<Lang, Messages> = { fr, en };

interface I18n {
  lang: Lang;
  t: Messages;
  setLang: (lang: Lang) => void;
}

const I18nContext = createContext<I18n>({ lang: "fr", t: fr, setLang: () => {} });

export function LangProvider({ lang, setLang, children }: { lang: Lang; setLang: (lang: Lang) => void; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: MESSAGES[lang], setLang }), [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
