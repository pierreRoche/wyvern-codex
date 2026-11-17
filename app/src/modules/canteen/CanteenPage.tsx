import { Fragment, useMemo, useState } from "react";
import type { GameDb } from "../../data/gameDb";
import type { FoodIngredient } from "../../data/queries/canteen";
import type { ProgressMap } from "../../domain/forgeTypes";
import {
  bonusText, categories, chanceLabel, chooseIngredient, combosForSkill, composeMeal, cookings, createCanteen, dailySkillName,
  ingredientsOf, labelInfo, levelCondition, searchSkills, splitCombos, TIPSY_EN, unlockedCount,
  type Canteen, type Levels, type RuleMeta, type SkillCombo,
} from "../../domain/canteen";
import { useCanteenData } from "./useCanteenData";
import { ingredientName, labelText, skillName, mealSkillNote, skillNameById, viaLabel } from "./names";

type CanteenTab = "search" | "compose" | "ingredients";
const TABS: { id: CanteenTab; label: string }[] = [
  { id: "search", label: "Chercher un talent" },
  { id: "compose", label: "Composer un repas" },
  { id: "ingredients", label: "Ingrédients" },
];
const pct = (p: number | null) => (p === null ? "?" : `${Math.round(p * 100)} %`);

export interface CanteenPageProps {
  db: GameDb;
  progress: ProgressMap;
  onOpen: (id: string) => void;
}

/** Ingrédients d'une catégorie : ✓ débloqué, ✗ à débloquer avec lien vers la quête. */
function IngredientChips({ canteen, category, onOpen }: { canteen: Canteen; category: string; onOpen: (id: string) => void }) {
  return (
    <>
      {ingredientsOf(canteen, category).map((i) => {
        const ok = canteen.unlocked.has(i.id);
        return (
          <span key={i.id} className={`canteen-chip ${ok ? "ok" : "ko"}`} data-testid="canteen-chip" data-id={i.id} data-unlocked={String(ok)}>
            {ok ? "✓" : "✗"} {ingredientName(i)} (niv. {i.level})
            {!ok && i.unlockQuestId !== null ? (
              <>
                {" "}— <button className="link" onClick={() => onOpen(i.unlockQuestId!)}>{i.unlockQuestNameFr ?? i.unlockQuestId}</button>
              </>
            ) : null}
          </span>
        );
      })}
    </>
  );
}

function ComboItem({ canteen, entry, onOpen }: { canteen: Canteen; entry: SkillCombo; onOpen: (id: string) => void }) {
  const { combo } = entry;
  const cats = combo.category1 === combo.category2 ? [combo.category1] : [combo.category1, combo.category2];
  const others = combo.skills
    .map((sid, slot) => ({ sid, slot }))
    .filter((x): x is { sid: string; slot: number } => x.sid !== null && x.slot !== entry.slot)
    .map((x) => skillNameById(canteen, x.sid));
  return (
    <li data-testid="canteen-combo" data-id={combo.id} data-via={entry.via}>
      <strong>
        {cats.map((cat) => labelText(canteen, "category", cat)).join(" + ")}
        {combo.category1 === combo.category2 ? " (×2)" : ""}
      </strong>{" "}
      · {labelText(canteen, "cooking", combo.cooking)} · {labelText(canteen, "bonus", combo.bonus)}
      <span className="detail">
        {" "}· {viaLabel(canteen, entry)}{entry.via === "daily" ? "" : ` · ${chanceLabel(canteen, entry.chance)}`}
      </span>
      {others.length > 0 ? <div className="detail">Autres talents du repas : {others.join(", ")}</div> : null}
      {cats.map((cat) => (
        <div key={cat} className="canteen-row">
          {labelText(canteen, "category", cat)} : <IngredientChips canteen={canteen} category={cat} onOpen={onOpen} />
        </div>
      ))}
    </li>
  );
}

function SearchTab({ canteen, onOpen }: { canteen: Canteen; onOpen: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [skillId, setSkillId] = useState<string | null>(null);
  const matches = searchSkills(canteen, query).slice(0, 20);
  const skill = skillId !== null ? canteen.skills.get(skillId) ?? null : null;
  const { direct, daily } = splitCombos(skill !== null ? combosForSkill(canteen, skill.id) : []);
  return (
    <section data-testid="canteen-search">
      <div className="filters-row">
        <label>
          Talent{" "}
          <input data-testid="canteen-skill-search" value={query} placeholder="Nom du talent" onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {query.trim() !== "" ? (
        matches.length === 0 ? (
          <p className="empty">Aucun talent trouvé.</p>
        ) : (
          <ul>
            {matches.map((s) => (
              <li key={s.id}>
                <button className="link" data-testid="canteen-skill-option" data-id={s.id}
                  onClick={() => {
                    setSkillId(s.id);
                    setQuery("");
                  }}>
                  {skillName(s)}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {skill !== null ? (
        <div data-testid="canteen-skill-detail" data-id={skill.id}>
          <h3>{skillName(skill)}</h3>
          <p className="detail">{skill.descriptionFr ?? skill.descriptionEn ?? ""}</p>
          {direct.length === 0 ? (
            <p className="empty" data-testid="canteen-no-combo">
              {daily.length === 0
                ? "Aucune combinaison connue ne donne ce talent."
                : "Aucune combinaison directe pour ce talent : il ne s'obtient que via le talent du jour (voir ci-dessous)."}
            </p>
          ) : null}
          {direct.length > 0 ? (
            <ul>{direct.map((e) => <ComboItem key={`${e.combo.id}|${e.via}|${e.fromSkillId ?? ""}`} canteen={canteen} entry={e} onOpen={onOpen} />)}</ul>
          ) : null}
          {daily.length > 0 ? (
            <details data-testid="canteen-daily-combos" open={direct.length === 0}>
              <summary>
                Possible via le talent du jour ({daily.length} combinaison{daily.length > 1 ? "s" : ""}) — tirage aléatoire
              </summary>
              <p className="detail">
                Tirage aléatoire : « {dailySkillName(canteen)} » ne donne ce talent que si le tirage du jour tombe dessus.
              </p>
              <ul>{daily.map((e) => <ComboItem key={`${e.combo.id}|daily`} canteen={canteen} entry={e} onOpen={onOpen} />)}</ul>
            </details>
          ) : null}
        </div>
      ) : query.trim() === "" ? (
        <p className="empty">Tape le nom d'un talent (par exemple « dépeceur »).</p>
      ) : null}
    </section>
  );
}

function IngredientSelect({ canteen, category, value, testId, onChange }: {
  canteen: Canteen; category: string; value: FoodIngredient | null; testId: string; onChange: (id: string) => void;
}) {
  return (
    <select data-testid={testId} value={value?.id ?? ""} onChange={(e) => onChange(e.target.value)}>
      {ingredientsOf(canteen, category).map((i) => (
        <option key={i.id} value={i.id}>{`${canteen.unlocked.has(i.id) ? "✓" : "✗"} ${ingredientName(i)} (niv. ${i.level})`}</option>
      ))}
    </select>
  );
}

function ComposeTab({ canteen }: { canteen: Canteen }) {
  const cats = categories(canteen);
  const cooks = cookings(canteen);
  const [cat1, setCat1] = useState(cats[0] ?? "");
  const [cat2, setCat2] = useState(cats[0] ?? "");
  const [cooking, setCooking] = useState(cooks[0] ?? "");
  const [ing1, setIng1] = useState<string | null>(null);
  const [ing2, setIng2] = useState<string | null>(null);
  const i1 = chooseIngredient(canteen, cat1, ing1);
  const i2 = chooseIngredient(canteen, cat2, ing2);
  const levels: Levels | null = i1 !== null && i2 !== null ? [i1.level, i2.level] : null;
  const meal = composeMeal(canteen, cat1, cat2, cooking, levels);
  // Changer de catégorie réinitialise l'ingrédient choisi (le meilleur débloqué de la nouvelle catégorie).
  const categorySelect = (testId: string, value: string, set: (v: string) => void, resetIngredient: () => void) => (
    <select data-testid={testId} value={value} onChange={(e) => { set(e.target.value); resetIngredient(); }}>
      {cats.map((c) => <option key={c} value={c}>{labelText(canteen, "category", c)}</option>)}
    </select>
  );
  return (
    <section data-testid="canteen-compose">
      <div className="filters-row">
        <label>Catégorie 1 {categorySelect("canteen-cat1", cat1, setCat1, () => setIng1(null))}</label>
        <label>Ingrédient <IngredientSelect canteen={canteen} category={cat1} value={i1} testId="canteen-ing1" onChange={setIng1} /></label>
        <label>Catégorie 2 {categorySelect("canteen-cat2", cat2, setCat2, () => setIng2(null))}</label>
        <label>Ingrédient <IngredientSelect canteen={canteen} category={cat2} value={i2} testId="canteen-ing2" onChange={setIng2} /></label>
        <label>
          Cuisson{" "}
          <select data-testid="canteen-cooking" value={cooking} onChange={(e) => setCooking(e.target.value)}>
            {cooks.map((k) => <option key={k} value={k}>{labelText(canteen, "cooking", k)}</option>)}
          </select>
        </label>
      </div>
      {meal.combo === null ? (
        <p className="empty" data-testid="canteen-meal-none">Aucune combinaison pour ce choix.</p>
      ) : (
        <div data-testid="canteen-meal" data-id={meal.combo.id}>
          <p data-testid="canteen-meal-bonus">Bonus : {bonusText(canteen, meal)}</p>
          {meal.skills.length === 0 ? <p className="empty">Aucun talent.</p> : (
            <ul>
              {meal.skills.map((s) => (
                <li key={s.slot} data-testid="canteen-meal-skill" data-id={s.skill.id}>
                  {skillName(s.skill)}
                  <span className="detail">
                    {" "}— {chanceLabel(canteen, s.chance)}{mealSkillNote(canteen, s) !== "" ? ` · ${mealSkillNote(canteen, s)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="detail">Taille du bonus, chances et améliorations dépendent du niveau des ingrédients choisis (✗ : pas encore débloqué).</p>
    </section>
  );
}

function IngredientsTab({ canteen, onOpen }: { canteen: Canteen; onOpen: (id: string) => void }) {
  const count = unlockedCount(canteen);
  return (
    <section data-testid="canteen-ingredients">
      <p className="meta" data-testid="canteen-ingredients-count">{count.unlocked} / {count.total} débloqués</p>
      {categories(canteen).map((cat) => (
        <div key={cat}>
          <h4>{labelText(canteen, "category", cat)}</h4>
          <ul>
            {ingredientsOf(canteen, cat).map((i) => {
              const ok = canteen.unlocked.has(i.id);
              return (
                <li key={i.id} data-testid="canteen-ingredient" data-id={i.id} data-unlocked={String(ok)} className={ok ? "ok" : "ko"}>
                  {ok ? "✓" : "✗"} {ingredientName(i)}
                  <span className="detail"> · niveau {i.level} · {ok ? "débloqué" : "à débloquer"}</span>
                  {i.unlockQuestId !== null ? (
                    <>
                      {" "}·{" "}
                      <button className="link" data-testid="canteen-ingredient-quest" onClick={() => onOpen(i.unlockQuestId!)}>
                        {i.unlockQuestNameFr ?? i.unlockQuestId}
                      </button>
                    </>
                  ) : (
                    <span className="detail"> · disponible d'emblée</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

function RulesSection({ canteen }: { canteen: Canteen }) {
  const { chance, bonusSize, upgrades, daily, tipsy, notes } = canteen.rules;
  const meta = (m: RuleMeta) => {
    const parts = [m.verified ? "" : "non vérifié", m.source ? `source : ${m.source}` : ""].filter((s) => s !== "");
    return parts.length > 0 ? <span className="detail"> ({parts.join(" · ")})</span> : null;
  };
  // Règle absente de la base : inconnue, jamais de chiffre inventé.
  const unknown = <span className="detail">inconnu (règle non trouvée, non vérifié)</span>;
  const tipsyInfo = labelInfo(canteen, "bonus", TIPSY_EN);
  return (
    <section data-testid="canteen-rules">
      <h3>Règles de la cantine</h3>
      <dl>
        <dt>{dailySkillName(canteen)}</dt>
        <dd data-testid="canteen-rule-daily">{daily ? <>{daily.textFr}{meta(daily)}</> : unknown}</dd>
        <dt>{tipsyInfo.unverified ? `${tipsyInfo.name} (non vérifié)` : tipsyInfo.name}</dt>
        <dd data-testid="canteen-rule-tipsy">{tipsy ? <>{tipsy.textFr}{meta(tipsy)}</> : unknown}</dd>
        <dt>Chance des talents</dt>
        <dd>
          {chance ? (
            <>
              {chance.thresholds
                .map((t) => `${levelCondition(chance.basis, t.min)} : ${t.bySlot.map((p, i) => `talent ${i + 1} ${pct(p)}`).join(", ")}`)
                .join(" ; ")}
              {meta(chance)}
            </>
          ) : unknown}
        </dd>
        <dt>Taille du bonus</dt>
        <dd>
          {bonusSize ? (
            <>
              {bonusSize.thresholds.map((t) => `${levelCondition(bonusSize.basis, t.min)} : ${t.sizeFr}`).join(" ; ")}
              {meta(bonusSize)}
            </>
          ) : unknown}
        </dd>
        <dt>Talents améliorés</dt>
        <dd>
          {upgrades ? (
            <>
              {upgrades.upgrades.map((u) => `${skillNameById(canteen, u.from)} → ${skillNameById(canteen, u.to)} (${levelCondition(upgrades.basis, u.min)})`).join(" ; ")}
              {meta(upgrades)}
            </>
          ) : unknown}
        </dd>
        {notes.map((n) => (
          <Fragment key={n.key}>
            <dt>{n.titleFr}</dt>
            <dd>{n.textFr}{meta(n)}</dd>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}

export function CanteenPage({ db, progress, onOpen }: CanteenPageProps) {
  const load = useCanteenData(db);
  const canteen = useMemo(() => (load.status === "ready" ? createCanteen(load.data, progress) : null), [load, progress]);
  const [tab, setTab] = useState<CanteenTab>("search");

  if (load.status === "loading") return <p>Chargement…</p>;
  if (load.status === "outdated") {
    return (
      <p className="empty" data-testid="canteen-outdated">
        Base de jeu à mettre à jour : elle ne contient pas la cantine. Reconstruire la base avec
        « .venv/Scripts/python -m pipeline build mh4u --offline ».
      </p>
    );
  }
  if (load.status === "error" || canteen === null) {
    return <p className="empty" data-testid="canteen-error">Chargement de la cantine impossible.</p>;
  }
  return (
    <article className="canteen-page" data-testid="canteen-page">
      <h2>Cantine</h2>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} data-testid={`canteen-tab-${t.id}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "search" ? <SearchTab canteen={canteen} onOpen={onOpen} /> : null}
      {tab === "compose" ? <ComposeTab canteen={canteen} /> : null}
      {tab === "ingredients" ? <IngredientsTab canteen={canteen} onOpen={onOpen} /> : null}
      <RulesSection canteen={canteen} />
    </article>
  );
}
