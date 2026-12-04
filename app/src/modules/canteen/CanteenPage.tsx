import { Fragment, useEffect, useMemo, useState } from "react";
import type { GameDb } from "../../data/gameDb";
import type { FelyneSkill, FoodIngredient } from "../../data/queries/canteen";
import type { ProgressMap } from "../../domain/forgeTypes";
import {
  bonusText, categories, chanceLabel, chooseIngredient, combosForSkill, composeMeal, cookings, createCanteen, dailySkillName,
  ingredientsOf, labelInfo, levelCondition, searchSkills, splitCombos, TIPSY_EN, unlockedCount,
  type Canteen, type Levels, type RuleMeta, type SkillCombo,
} from "../../domain/canteen";
import { useI18n } from "../../i18n";
import type { Lang } from "../../i18n/lang";
import { formatPct } from "../../domain/format";
import { useCanteenData } from "./useCanteenData";
import { ingredientName, labelText, skillName, mealSkillNote, skillNameById, viaLabel } from "./names";

type CanteenTab = "search" | "compose" | "ingredients";
const TAB_IDS: CanteenTab[] = ["search", "compose", "ingredients"];
const pct = (p: number | null, lang: Lang) => (p === null ? "?" : formatPct(Math.round(p * 100), lang));

export interface CanteenPageProps {
  db: GameDb;
  progress: ProgressMap;
  onOpen: (id: string) => void;
  /** Onglet initial (celui de l'entrée d'historique). */
  tab?: string;
  onTab?: (tab: string) => void;
}

/** Ingrédients d'une catégorie : ✓ débloqué, ✗ à débloquer avec lien vers la quête. */
function IngredientChips({ canteen, category, onOpen }: { canteen: Canteen; category: string; onOpen: (id: string) => void }) {
  const { lang, t } = useI18n();
  return (
    <>
      {ingredientsOf(canteen, category).map((i) => {
        const ok = canteen.unlocked.has(i.id);
        return (
          <span key={i.id} className={`canteen-chip ${ok ? "ok" : "ko"}`} data-testid="canteen-chip" data-id={i.id} data-unlocked={String(ok)}>
            {ok ? "✓" : "✗"} {ingredientName(i, lang, t)} ({t.canteen.levelShort(i.level)})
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
  const { t } = useI18n();
  const { combo } = entry;
  const cats = combo.category1 === combo.category2 ? [combo.category1] : [combo.category1, combo.category2];
  const others = combo.skills
    .map((sid, slot) => ({ sid, slot }))
    .filter((x): x is { sid: string; slot: number } => x.sid !== null && x.slot !== entry.slot)
    .map((x) => skillNameById(canteen, x.sid, t));
  return (
    <li data-testid="canteen-combo" data-id={combo.id} data-via={entry.via}>
      <strong>
        {cats.map((cat) => labelText(canteen, "category", cat, t)).join(" + ")}
        {combo.category1 === combo.category2 ? " (×2)" : ""}
      </strong>{" "}
      · {labelText(canteen, "cooking", combo.cooking, t)} · {labelText(canteen, "bonus", combo.bonus, t)}
      <span className="detail">
        {" "}· {viaLabel(canteen, entry, t)}{entry.via === "daily" ? "" : ` · ${chanceLabel(canteen, entry.chance, t)}`}
      </span>
      {others.length > 0 ? <div className="detail">{t.canteen.search.otherSkills} : {others.join(", ")}</div> : null}
      {cats.map((cat) => (
        <div key={cat} className="canteen-row">
          {labelText(canteen, "category", cat, t)} : <IngredientChips canteen={canteen} category={cat} onOpen={onOpen} />
        </div>
      ))}
    </li>
  );
}

function SearchTab({ canteen, onOpen }: { canteen: Canteen; onOpen: (id: string) => void }) {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState("");
  const [skillId, setSkillId] = useState<string | null>(null);
  const matches = searchSkills(canteen, query).slice(0, 20);
  const skillDescription = (s: FelyneSkill) => (lang === "en" ? s.descriptionEn ?? s.descriptionFr : s.descriptionFr ?? s.descriptionEn) ?? "";
  const skill = skillId !== null ? canteen.skills.get(skillId) ?? null : null;
  const { direct, daily } = splitCombos(skill !== null ? combosForSkill(canteen, skill.id) : []);
  return (
    <section data-testid="canteen-search">
      <div className="filters-row">
        <label>
          {t.canteen.search.skill}{" "}
          <input data-testid="canteen-skill-search" value={query} placeholder={t.canteen.search.placeholder} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>
      {query.trim() !== "" ? (
        matches.length === 0 ? (
          <p className="empty">{t.canteen.search.none}</p>
        ) : (
          <ul>
            {matches.map((s) => (
              <li key={s.id}>
                <button className="link" data-testid="canteen-skill-option" data-id={s.id}
                  onClick={() => {
                    setSkillId(s.id);
                    setQuery("");
                  }}>
                  {skillName(s, lang, t)}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
      {skill !== null ? (
        <div data-testid="canteen-skill-detail" data-id={skill.id}>
          <h3>{skillName(skill, lang, t)}</h3>
          <p className="detail">{skillDescription(skill)}</p>
          {direct.length === 0 ? (
            <p className="empty" data-testid="canteen-no-combo">
              {daily.length === 0 ? t.canteen.search.noCombo : t.canteen.search.onlyDaily}
            </p>
          ) : null}
          {direct.length > 0 ? (
            <ul>{direct.map((e) => <ComboItem key={`${e.combo.id}|${e.via}|${e.fromSkillId ?? ""}`} canteen={canteen} entry={e} onOpen={onOpen} />)}</ul>
          ) : null}
          {daily.length > 0 ? (
            <details data-testid="canteen-daily-combos" open={direct.length === 0}>
              <summary>
                {t.canteen.search.dailySummary(daily.length)}
              </summary>
              <p className="detail">
                {t.canteen.search.dailyNote(dailySkillName(canteen, t))}
              </p>
              <ul>{daily.map((e) => <ComboItem key={`${e.combo.id}|daily`} canteen={canteen} entry={e} onOpen={onOpen} />)}</ul>
            </details>
          ) : null}
        </div>
      ) : query.trim() === "" ? (
        <p className="empty">{t.canteen.search.hint}</p>
      ) : null}
    </section>
  );
}

function IngredientSelect({ canteen, category, value, testId, onChange }: {
  canteen: Canteen; category: string; value: FoodIngredient | null; testId: string; onChange: (id: string) => void;
}) {
  const { lang, t } = useI18n();
  return (
    <select data-testid={testId} value={value?.id ?? ""} onChange={(e) => onChange(e.target.value)}>
      {ingredientsOf(canteen, category).map((i) => (
        <option key={i.id} value={i.id}>{`${canteen.unlocked.has(i.id) ? "✓" : "✗"} ${ingredientName(i, lang, t)} (${t.canteen.levelShort(i.level)})`}</option>
      ))}
    </select>
  );
}

function ComposeTab({ canteen }: { canteen: Canteen }) {
  const { lang, t } = useI18n();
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
      {cats.map((c) => <option key={c} value={c}>{labelText(canteen, "category", c, t)}</option>)}
    </select>
  );
  return (
    <section data-testid="canteen-compose">
      <div className="filters-row">
        <label>{t.canteen.compose.category1} {categorySelect("canteen-cat1", cat1, setCat1, () => setIng1(null))}</label>
        <label>{t.canteen.compose.ingredient} <IngredientSelect canteen={canteen} category={cat1} value={i1} testId="canteen-ing1" onChange={setIng1} /></label>
        <label>{t.canteen.compose.category2} {categorySelect("canteen-cat2", cat2, setCat2, () => setIng2(null))}</label>
        <label>{t.canteen.compose.ingredient} <IngredientSelect canteen={canteen} category={cat2} value={i2} testId="canteen-ing2" onChange={setIng2} /></label>
        <label>
          {t.canteen.compose.cooking}{" "}
          <select data-testid="canteen-cooking" value={cooking} onChange={(e) => setCooking(e.target.value)}>
            {cooks.map((k) => <option key={k} value={k}>{labelText(canteen, "cooking", k, t)}</option>)}
          </select>
        </label>
      </div>
      {meal.combo === null ? (
        <p className="empty" data-testid="canteen-meal-none">{t.canteen.compose.none}</p>
      ) : (
        <div data-testid="canteen-meal" data-id={meal.combo.id}>
          <p data-testid="canteen-meal-bonus">{t.canteen.compose.bonus} : {bonusText(canteen, meal, t)}</p>
          {meal.skills.length === 0 ? <p className="empty">{t.canteen.compose.noSkills}</p> : (
            <ul>
              {meal.skills.map((s) => (
                <li key={s.slot} data-testid="canteen-meal-skill" data-id={s.skill.id}>
                  {skillName(s.skill, lang, t)}
                  <span className="detail">
                    {" "}— {chanceLabel(canteen, s.chance, t)}{mealSkillNote(canteen, s, t) !== "" ? ` · ${mealSkillNote(canteen, s, t)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="detail">{t.canteen.compose.hint}</p>
    </section>
  );
}

function IngredientsTab({ canteen, onOpen }: { canteen: Canteen; onOpen: (id: string) => void }) {
  const { lang, t } = useI18n();
  const count = unlockedCount(canteen);
  return (
    <section data-testid="canteen-ingredients">
      <p className="meta" data-testid="canteen-ingredients-count">{t.canteen.ingredients.count(count.unlocked, count.total)}</p>
      {categories(canteen).map((cat) => (
        <div key={cat}>
          <h4>{labelText(canteen, "category", cat, t)}</h4>
          <ul>
            {ingredientsOf(canteen, cat).map((i) => {
              const ok = canteen.unlocked.has(i.id);
              return (
                <li key={i.id} data-testid="canteen-ingredient" data-id={i.id} data-unlocked={String(ok)} className={ok ? "ok" : "ko"}>
                  {ok ? "✓" : "✗"} {ingredientName(i, lang, t)}
                  <span className="detail"> · {t.canteen.ingredients.level(i.level)} · {ok ? t.canteen.ingredients.unlocked : t.canteen.ingredients.locked}</span>
                  {i.unlockQuestId !== null ? (
                    <>
                      {" "}·{" "}
                      <button className="link" data-testid="canteen-ingredient-quest" onClick={() => onOpen(i.unlockQuestId!)}>
                        {i.unlockQuestNameFr ?? i.unlockQuestId}
                      </button>
                    </>
                  ) : (
                    <span className="detail"> · {t.canteen.ingredients.available}</span>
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
  const { lang, t } = useI18n();
  const { chance, bonusSize, upgrades, daily, tipsy, notes } = canteen.rules;
  const meta = (m: RuleMeta) => {
    const parts = [m.verified ? "" : t.canteen.unverified, m.source ? t.canteen.source(m.source) : ""].filter((s) => s !== "");
    return parts.length > 0 ? <span className="detail"> ({parts.join(" · ")})</span> : null;
  };
  // Règle absente de la base : inconnue, jamais de chiffre inventé.
  const unknown = <span className="detail">{t.canteen.rules.unknown}</span>;
  const tipsyInfo = labelInfo(canteen, "bonus", TIPSY_EN);
  return (
    <section data-testid="canteen-rules">
      <h3>{t.canteen.rules.title}</h3>
      <dl>
        <dt>{dailySkillName(canteen, t)}</dt>
        <dd data-testid="canteen-rule-daily">{daily ? <>{daily.textFr}{meta(daily)}</> : unknown}</dd>
        <dt>{tipsyInfo.unverified ? `${tipsyInfo.name}${t.canteen.unverifiedSuffix}` : tipsyInfo.name}</dt>
        <dd data-testid="canteen-rule-tipsy">{tipsy ? <>{tipsy.textFr}{meta(tipsy)}</> : unknown}</dd>
        <dt>{t.canteen.rules.chance}</dt>
        <dd>
          {chance ? (
            <>
              {chance.thresholds
                .map((th) => `${levelCondition(chance.basis, th.min, t)} : ${th.bySlot.map((p, i) => t.canteen.rules.skillChance(i + 1, pct(p, lang))).join(", ")}`)
                .join(" ; ")}
              {meta(chance)}
            </>
          ) : unknown}
        </dd>
        <dt>{t.canteen.rules.bonusSize}</dt>
        <dd>
          {bonusSize ? (
            <>
              {bonusSize.thresholds.map((th) => `${levelCondition(bonusSize.basis, th.min, t)} : ${th.sizeFr}`).join(" ; ")}
              {meta(bonusSize)}
            </>
          ) : unknown}
        </dd>
        <dt>{t.canteen.rules.upgrades}</dt>
        <dd>
          {upgrades ? (
            <>
              {upgrades.upgrades.map((u) => `${skillNameById(canteen, u.from, t)} → ${skillNameById(canteen, u.to, t)} (${levelCondition(upgrades.basis, u.min, t)})`).join(" ; ")}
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

export function CanteenPage({ db, progress, onOpen, tab: initialTab, onTab }: CanteenPageProps) {
  const { lang, t } = useI18n();
  const load = useCanteenData(db);
  const canteen = useMemo(() => (load.status === "ready" ? createCanteen(load.data, progress, lang) : null), [load, progress, lang]);
  const [tab, setTab] = useState<CanteenTab>(TAB_IDS.find((id) => id === initialTab) ?? "search");
  useEffect(() => { onTab?.(tab); }, [onTab, tab]);
  const chooseTab = (id: CanteenTab) => {
    setTab(id);
    onTab?.(id);
  };

  if (load.status === "loading") return <p>{t.common.loading}</p>;
  if (load.status === "outdated") {
    return (
      <p className="empty" data-testid="canteen-outdated">
        {t.canteen.outdated}
      </p>
    );
  }
  if (load.status === "error" || canteen === null) {
    return <p className="empty" data-testid="canteen-error">{t.canteen.loadError}</p>;
  }
  return (
    <article className="canteen-page" data-testid="canteen-page">
      <h2>{t.canteen.title}</h2>
      <div className="tabs" role="tablist">
        {TAB_IDS.map((id) => (
          <button key={id} role="tab" aria-selected={tab === id} data-testid={`canteen-tab-${id}`} onClick={() => chooseTab(id)}>
            {t.canteen.tabs[id]}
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
