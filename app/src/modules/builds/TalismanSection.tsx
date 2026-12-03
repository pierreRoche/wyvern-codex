import { useEffect, useState } from "react";
import {
  buildsUsingTalisman, deleteTalisman, EMPTY_TALISMAN_FORM, MAX_TALISMAN_POINTS, MAX_TALISMAN_SLOTS, talismanFromForm, talismanLabel,
  talismanToForm, upsertTalisman, type SavedBuilds, type SkillTree, type Talisman, type TalismanForm,
} from "../../domain/build";
import { useI18n } from "../../i18n";

export function TalismanSection({ talismans, trees, torsoUpTreeId, saved, onTalismans, onSaved }: {
  talismans: Talisman[];
  trees: ReadonlyMap<string, SkillTree>;
  torsoUpTreeId: string | null;
  saved: SavedBuilds;
  onTalismans: (t: Talisman[]) => void;
  onSaved: (s: SavedBuilds) => void;
}) {
  const { t, lang } = useI18n();
  const [form, setForm] = useState<TalismanForm | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Talisman | null>(null);
  // Le message d'erreur est déjà traduit : on l'efface au changement de langue plutôt que de le laisser dans l'ancienne.
  useEffect(() => setFormError(null), [lang]);
  const choices = [...trees.values()].filter((x) => x.id !== torsoUpTreeId).sort((a, b) => a.nameFr.localeCompare(b.nameFr, lang));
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
    const r = talismanFromForm(form, t, editing ?? undefined);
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
      <h3>{t.builds.talismans.title}</h3>
      {talismans.length === 0 ? (
        <p className="empty">{t.builds.talismans.none}</p>
      ) : (
        <ul>
          {talismans.map((tal) => (
            <li key={tal.id} data-testid="talisman-item" data-id={tal.id}>
              {talismanLabel(tal, trees, t)}{" "}
              <button data-testid="talisman-edit" onClick={() => open(tal)}>{t.builds.talismans.edit}</button>{" "}
              <button data-testid="talisman-delete" onClick={() => setDeleting(tal)}>{t.common.delete}</button>
            </li>
          ))}
        </ul>
      )}
      {deleting ? (
        <div className="confirm" data-testid="talisman-delete-confirm">
          {t.builds.talismans.deleteConfirm(talismanLabel(deleting, trees, t))}
          {usedBy > 0 ? t.builds.talismans.usedBy(usedBy) : ""}{" "}
          <button data-testid="talisman-delete-ok" onClick={() => remove(deleting)}>{t.common.delete}</button>{" "}
          <button onClick={() => setDeleting(null)}>{t.common.cancel}</button>
        </div>
      ) : null}
      {form ? (
        <div className="talisman-form" data-testid="talisman-form">
          <label>
            {t.builds.talismans.name}{" "}
            <input data-testid="talisman-name" value={form.name} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <label>
            {t.builds.talismans.mainSkill}{" "}
            <select data-testid="talisman-tree1" value={form.tree1} onChange={(e) => patch({ tree1: e.target.value })}>
              <option value="">—</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.nameFr}</option>)}
            </select>
          </label>
          <input data-testid="talisman-points1" aria-label={t.builds.talismans.mainPointsLabel} placeholder={t.builds.talismans.mainPlaceholder(MAX_TALISMAN_POINTS)}
            title={t.builds.talismans.mainTitle(MAX_TALISMAN_POINTS)} inputMode="numeric" size={4}
            value={form.points1} onChange={(e) => patch({ points1: e.target.value })} />
          <label>
            {t.builds.talismans.secondSkill}{" "}
            <select data-testid="talisman-tree2" value={form.tree2} onChange={(e) => patch({ tree2: e.target.value })}>
              <option value="">{t.builds.talismans.secondNone}</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.nameFr}</option>)}
            </select>
          </label>
          <input data-testid="talisman-points2" aria-label={t.builds.talismans.secondPointsLabel} placeholder={t.builds.talismans.secondPlaceholder(MAX_TALISMAN_POINTS)}
            title={t.builds.talismans.secondTitle(MAX_TALISMAN_POINTS)} inputMode="numeric" size={4}
            disabled={!form.tree2} value={form.points2} onChange={(e) => patch({ points2: e.target.value })} />
          <label>
            {t.builds.talismans.slots}{" "}
            <select data-testid="talisman-slots" value={form.slots} onChange={(e) => patch({ slots: e.target.value })}>
              {Array.from({ length: MAX_TALISMAN_SLOTS + 1 }, (_, n) => <option key={n} value={String(n)}>{n}</option>)}
            </select>
          </label>
          {formError ? <p className="warn" data-testid="talisman-error">{formError}</p> : null}
          <div className="panel-actions">
            <button data-testid="talisman-save" onClick={save}>{t.common.save}</button>
            <button onClick={() => setForm(null)}>{t.common.cancel}</button>
          </div>
        </div>
      ) : (
        <button data-testid="talisman-add" onClick={() => open(null)}>{t.builds.talismans.add}</button>
      )}
    </section>
  );
}
