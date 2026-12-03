import { useI18n } from "../i18n";
import { LANGS } from "../i18n/lang";

export function LangSwitch() {
  const { lang, t, setLang } = useI18n();
  return (
    <div className="lang-switch" data-testid="lang-switch" role="group" aria-label={t.lang.label}>
      {LANGS.map((l) => (
        <button key={l} data-testid={`lang-${l}`} aria-pressed={l === lang} className={l === lang ? "active" : ""}
          title={t.lang[l]} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
