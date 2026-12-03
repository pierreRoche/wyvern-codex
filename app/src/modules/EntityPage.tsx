import { useEffect, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import { kindOfId, loadEntity, type EntityView } from "../data/entities";
import type { GameDb } from "../data/gameDb";
import { useI18n } from "../i18n";
import { pickName } from "../i18n/lang";

export function EntityPage({ db, id, onOpen }: { db: GameDb; id: string; onOpen: (id: string) => void }) {
  const { lang, t } = useI18n();
  const [view, setView] = useState<EntityView | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setView(undefined);
    loadEntity(db, id, t)
      .then((v) => {
        if (!cancelled) setView(v);
      })
      .catch((e) => {
        void error(`Fiche impossible (${id}) : ${String(e)}`).catch(() => {});
        if (!cancelled) setView(null);
      });
    return () => {
      cancelled = true;
    };
  }, [db, id, t]);

  if (view === undefined) return <p>{t.common.loading}</p>;
  if (view === null) return <p>{t.common.notFound}</p>;

  const { main, other } = pickName(lang, view.nameFr, view.nameEn);
  return (
    <article className="entity-page">
      <h2 data-testid="entity-name">{main}</h2>
      {other ? <p className="subtitle">{other}</p> : null}
      <table className="fields">
        <tbody>
          {view.fields.map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {view.sections.map((s) => (
        <section key={s.key} data-testid={`section-${s.title}`}>
          <h3>{t.common.entity.sections[s.key]}</h3>
          {s.rows.length === 0 ? (
            <p className="empty">{t.common.none}</p>
          ) : (
            <ul>
              {s.rows.map((r, i) => (
                <li key={`${r.id ?? "x"}-${i}`}>
                  {r.id !== null && kindOfId(r.id) !== null ? (
                    <button data-testid="entity-link" onClick={() => onOpen(r.id as string)}>
                      {r.label}
                    </button>
                  ) : (
                    <span>{r.label}</span>
                  )}
                  {r.detail ? <span className="detail"> — {r.detail}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </article>
  );
}
