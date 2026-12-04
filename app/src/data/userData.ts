export interface UserDataFile {
  app: "wyvern-codex";
  format: 1;
  exported_at: string;
  settings: { key: string; value: string }[];
  progress: { entity_id: string; state: string; updated_at: string }[];
}

export function serializeUserData(settings: UserDataFile["settings"], progress: UserDataFile["progress"], now: Date): string {
  const file: UserDataFile = { app: "wyvern-codex", format: 1, exported_at: now.toISOString(), settings, progress };
  return JSON.stringify(file, null, 2);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function rows<K extends string>(v: unknown, keys: readonly K[]): Record<K, string>[] | null {
  if (!Array.isArray(v)) return null;
  const out: Record<K, string>[] = [];
  for (const row of v) {
    if (!isRecord(row) || keys.some((k) => typeof row[k] !== "string")) return null;
    out.push(Object.fromEntries(keys.map((k) => [k, row[k] as string])) as Record<K, string>);
  }
  return out;
}

export function parseUserData(text: string): UserDataFile | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.app !== "wyvern-codex" || raw.format !== 1) return null;
  const settings = rows(raw.settings, ["key", "value"] as const);
  const progress = rows(raw.progress, ["entity_id", "state", "updated_at"] as const);
  if (!settings || !progress) return null;
  return {
    app: "wyvern-codex",
    format: 1,
    exported_at: typeof raw.exported_at === "string" ? raw.exported_at : "",
    settings,
    progress,
  };
}

/** « wyvern-codex-sauvegarde-AAAA-MM-JJ.json », date locale. */
export function backupFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `wyvern-codex-sauvegarde-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}
