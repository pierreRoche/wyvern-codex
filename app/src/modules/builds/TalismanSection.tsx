import { useState } from "react";
import {
  buildsUsingTalisman, deleteTalisman, EMPTY_TALISMAN_FORM, MAX_TALISMAN_POINTS, MAX_TALISMAN_SLOTS, talismanFromForm, talismanLabel,
  talismanToForm, upsertTalisman, type SavedBuilds, type SkillTree, type Talisman, type TalismanForm,
} from "../../domain/build";

export function TalismanSection({ talismans, trees, torsoUpTreeId, saved, onTalismans, onSaved }: {
  talismans: Talisman[];
  trees: ReadonlyMap<string, SkillTree>;
  torsoUpTreeId: string | null;
  saved: SavedBuilds;
  onTalismans: (t: Talisman[]) => void;
  onSaved: (s: SavedBuilds) => void;
}) {
  const [form, setForm] = useState<TalismanForm | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Talisman | null>(null);
  const choices = [...trees.values()].filter((t) => t.id !== torsoUpTreeId).sort((a, b) => a.nameFr.localeCompare(b.nameFr, "fr"));
  const usedBy = deleting ? buildsUsingTalisman(saved, deleting.id) : 0;

  const open = (t: Talisman | null) => {
    setForm(t ? talismanToForm(t) : EMPTY_TALISMAN_FORM);
    setEditing(t ? t.id : null);
    setFormError(null);
  };
  const patch = (change: Partial<TalismanForm>) => {
    if (form) setForm({ ...form, ...change });
  };
  const save = () => {
    if (!form) return;
    const r = talismanFromForm(form, editing ?? undefined);
    if (!r.ok) {
      setFormError(r.error);
      return;
    }
    onTalismans(upsertTalisman(talismans, r.talisman));
    setForm(null);
    setEditing(null);
  };
  const remove = (t: Talisman) => {
    const r = deleteTalisman(saved, talismans, t.id);
    onSaved(r.saved);
    onTalismans(r.talismans);
    setDeleting(null);
  };

  return (
    <section className="talismans" data-testid="talismans">
      <h3>Mes talismans</h3>
      {talismans.length === 0 ? (
        <p className="empty">Aucun talisman.</p>
      ) : (
        <ul>
          {talismans.map((t) => (
            <li key={t.id} data-testid="talisman-item" data-id={t.id}>
              {talismanLabel(t, trees)}{" "}
              <button data-testid="talisman-edit" onClick={() => open(t)}>Modifier</button>{" "}
              <button data-testid="talisman-delete" onClick={() => setDeleting(t)}>Supprimer</button>
            </li>
          ))}
        </ul>
      )}
      {deleting ? (
        <div className="confirm" data-testid="talisman-delete-confirm">
          Supprimer « {talismanLabel(deleting, trees)} » ?
          {usedBy > 0 ? ` Utilisé par ${usedBy} build${usedBy > 1 ? "s" : ""}, qui passer${usedBy > 1 ? "ont" : "a"} à « aucun talisman » (les joyaux posés dans ce talisman sont retirés).` : ""}{" "}
          <button data-testid="talisman-delete-ok" onClick={() => remove(deleting)}>Supprimer</button>{" "}
          <button onClick={() => setDeleting(null)}>Annuler</button>
        </div>
      ) : null}
      {form ? (
        <div className="talisman-form" data-testid="talisman-form">
          <label>
            Nom (facultatif){" "}
            <input data-testid="talisman-name" value={form.name} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <label>
            Talent principal{" "}
            <select data-testid="talisman-tree1" value={form.tree1} onChange={(e) => patch({ tree1: e.target.value })}>
              <option value="">—</option>
              {choices.map((t) => <option key={t.id} value={t.id}>{t.nameFr}</option>)}
            </select>
          </label>
          <input data-testid="talisman-points1" aria-label="Points du talent principal" placeholder={`1 à ${MAX_TALISMAN_POINTS}`}
            title={`Entier de 1 à ${MAX_TALISMAN_POINTS}`} inputMode="numeric" size={4}
            value={form.points1} onChange={(e) => patch({ points1: e.target.value })} />
          <label>
            Second talent{" "}
            <select data-testid="talisman-tree2" value={form.tree2} onChange={(e) => patch({ tree2: e.target.value })}>
              <option value="">Aucun</option>
              {choices.map((t) => <option key={t.id} value={t.id}>{t.nameFr}</option>)}
            </select>
          </label>
          <input data-testid="talisman-points2" aria-label="Points du second talent" placeholder={`-${MAX_TALISMAN_POINTS} à ${MAX_TALISMAN_POINTS}`}
            title={`Entier non nul de -${MAX_TALISMAN_POINTS} à ${MAX_TALISMAN_POINTS} (négatif possible)`} inputMode="numeric" size={4}
            disabled={!form.tree2} value={form.points2} onChange={(e) => patch({ points2: e.target.value })} />
          <label>
            Emplacements{" "}
            <select data-testid="talisman-slots" value={form.slots} onChange={(e) => patch({ slots: e.target.value })}>
              {Array.from({ length: MAX_TALISMAN_SLOTS + 1 }, (_, n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
          </label>
          {formError ? <p className="warn" data-testid="talisman-error">{formError}</p> : null}
          <div className="panel-actions">
            <button data-testid="talisman-save" onClick={save}>Enregistrer</button>
            <button onClick={() => setForm(null)}>Annuler</button>
          </div>
        </div>
      ) : (
        <button data-testid="talisman-add" onClick={() => open(null)}>Ajouter un talisman</button>
      )}
    </section>
  );
}
