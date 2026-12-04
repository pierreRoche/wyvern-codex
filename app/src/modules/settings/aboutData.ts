import type { Lang } from "../../i18n/lang";

/** Nombre de pages Kiranico en cache d'après `meta.source_versions` (JSON), ou null si absent ou illisible. */
export function cachedPages(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const v = (JSON.parse(raw) as Record<string, unknown>).kiranico_cached_pages;
    return v === undefined || v === null ? null : String(v);
  } catch {
    return null;
  }
}

/** Date de construction de la base (`meta.built_at`) dans la langue de l'appli, ou null si absente ou invalide. */
export function formatBuiltAt(builtAt: string | undefined, lang: Lang): string | null {
  if (!builtAt || Number.isNaN(Date.parse(builtAt))) return null;
  return new Date(builtAt).toLocaleString(lang === "fr" ? "fr-FR" : "en-US");
}
