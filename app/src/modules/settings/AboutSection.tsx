import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import type { GameDb } from "../../data/gameDb";
import { loadMeta } from "../../data/queries/meta";
import { useI18n } from "../../i18n";

/** Nombre de pages Kiranico en cache d'après `meta.source_versions` (JSON), ou null si absent. */
function cachedPages(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const v = (JSON.parse(raw) as Record<string, unknown>).kiranico_cached_pages;
    return v === undefined || v === null ? null : String(v);
  } catch {
    return null;
  }
}

export function AboutSection({ db }: { db: GameDb | null }) {
  const { lang, t } = useI18n();
  const a = t.settings.about;
  const [version, setVersion] = useState("");
  const [meta, setMeta] = useState<Map<string, string> | null>(null);

  useEffect(() => {
    let live = true;
    getVersion().then((v) => { if (live) setVersion(v); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    setMeta(null);
    if (db) loadMeta(db).then((m) => { if (live) setMeta(m); }).catch(() => {});
    return () => { live = false; };
  }, [db]);

  const builtAt = meta?.get("built_at");
  const builtText = builtAt && !Number.isNaN(Date.parse(builtAt))
    ? new Date(builtAt).toLocaleString(lang === "fr" ? "fr-FR" : "en-US")
    : a.unknown;
  const pages = cachedPages(meta?.get("source_versions")) ?? a.unknown;

  return (
    <div className="about">
      <p><strong>Wyvern Codex</strong> — {a.version} <span data-testid="about-version">{version}</span></p>
      <p>{a.unofficial}</p>
      <p>{a.license}</p>
      <h4>{a.sources}</h4>
      <ul className="selectable">
        <li>{a.sourceGhs}</li>
        <li>{a.sourceKiranico}</li>
      </ul>
      {db ? (
        <>
          <h4>{a.database}</h4>
          <dl className="selectable" data-testid="about-database">
            <dt>{a.game}</dt><dd>{db.game.toUpperCase()}</dd>
            <dt>{a.schema}</dt><dd>{db.schemaVersion}</dd>
            <dt>{a.builtAt}</dt><dd>{builtText}</dd>
            <dt>{a.kiranicoPages}</dt><dd>{pages}</dd>
          </dl>
        </>
      ) : null}
    </div>
  );
}
