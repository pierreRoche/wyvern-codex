import { describe, expect, it, vi } from "vitest";
import { exportFlow, importFlow, resetFlow, type DataFlowDeps } from "../../src/modules/settings/dataFlows";
import { serializeUserData } from "../../src/data/userData";
import { RestoreFailedError, type UserDb } from "../../src/data/userDb";
import type { UserDataFiles } from "../../src/data/userDataFiles";
import { settingsFr } from "../../src/i18n/areas/settings";

const d = settingsFr.data;
const FILE = serializeUserData([{ key: "mh4u:farm.margin", value: "safe" }], [], new Date(2026, 11, 4));

function setup(over: { files?: Partial<UserDataFiles>; db?: Partial<UserDb>; confirm?: boolean } = {}) {
  const calls: string[] = [];
  const userDb = {
    dumpAll: vi.fn(async () => ({ settings: [], progress: [] })),
    replaceAll: vi.fn(async () => { calls.push("replaceAll"); }),
    resetGame: vi.fn(async () => { calls.push("resetGame"); }),
    ...over.db,
  } as unknown as UserDb;
  const files: UserDataFiles = {
    exportFile: vi.fn(async () => true),
    importFile: vi.fn(async () => FILE),
    backupBeforeImport: vi.fn(async () => { calls.push("backup"); return "user.db.avant-import-1"; }),
    ...over.files,
  };
  const notify = vi.fn();
  const deps: DataFlowDeps = {
    userDb, files, texts: d, notify,
    log: async () => {},
    confirm: () => { calls.push("confirm"); return over.confirm ?? true; },
    reload: () => { calls.push("reload"); },
  };
  return { deps, calls, notify, userDb, files };
}

describe("import", () => {
  it("lit, confirme, sauvegarde, remplace puis recharge", async () => {
    const { deps, calls, notify } = setup();
    await importFlow(deps);
    expect(calls).toEqual(["confirm", "backup", "replaceAll", "reload"]);
    expect(notify).not.toHaveBeenCalled();
  });

  it("ne fait rien si l'utilisateur annule la fenêtre ou la confirmation", async () => {
    const a = setup({ files: { importFile: async () => null } });
    await importFlow(a.deps);
    expect(a.calls).toEqual([]);
    const b = setup({ confirm: false });
    await importFlow(b.deps);
    expect(b.calls).toEqual(["confirm"]);
  });

  it("fichier invalide : message, rien de remplacé", async () => {
    const { deps, calls, notify } = setup({ files: { importFile: async () => "pas du json" } });
    await importFlow(deps);
    expect(notify).toHaveBeenCalledWith(d.invalidFile);
    expect(calls).toEqual([]);
  });

  it("sauvegarde impossible : rien n'est remplacé", async () => {
    const { deps, calls, notify } = setup({ files: { backupBeforeImport: async () => { throw new Error("disque plein"); } } });
    await importFlow(deps);
    expect(calls).toEqual(["confirm"]);
    expect(notify).toHaveBeenCalledWith(d.importFailed);
  });

  it("remplacement échoué, données restaurées", async () => {
    const { deps, calls, notify } = setup({ db: { replaceAll: async () => { throw new Error("sql"); } } });
    await importFlow(deps);
    expect(notify).toHaveBeenCalledWith(d.importFailedRestored);
    expect(calls).not.toContain("reload");
  });

  it("remplacement et restauration échoués : indique la sauvegarde", async () => {
    const { deps, calls, notify } = setup({ db: { replaceAll: async () => { throw new RestoreFailedError(new Error("a"), new Error("b")); } } });
    await importFlow(deps);
    expect(notify).toHaveBeenCalledWith(d.importRestoreFailed("user.db.avant-import-1"));
    expect(calls).not.toContain("reload");
  });
});

describe("export et réinitialisation", () => {
  it("exporte puis prévient, et reste muet si l'utilisateur annule", async () => {
    const a = setup();
    await exportFlow(a.deps);
    expect(a.notify).toHaveBeenCalledWith(d.exported);
    const b = setup({ files: { exportFile: async () => false } });
    await exportFlow(b.deps);
    expect(b.notify).not.toHaveBeenCalled();
  });

  it("réinitialise le jeu après confirmation puis recharge", async () => {
    const a = setup();
    await resetFlow(a.deps, "mh4u");
    expect(a.calls).toEqual(["confirm", "resetGame", "reload"]);
    const b = setup({ confirm: false });
    await resetFlow(b.deps, "mh4u");
    expect(b.calls).toEqual(["confirm"]);
  });
});
