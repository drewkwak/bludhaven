// The benefits checkup: one question at a time above a live list of programs that re-sorts with
// every answer. The question shown is the one that settles the most "maybe" programs (engine.ts).
// Answers live only in this component's state: nothing is stored, sent or put in the URL.
import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { answered, answerYesNo, readAge, readAmount, type YesNoFact } from "../../lib/benefits/answer";
import { nextQuestion, screen, type Screened } from "../../lib/benefits/engine";
import type { Fact, Household, Housing, Person, RentKind } from "../../lib/benefits/facts";
import { APPLY } from "../../lib/benefits/links";
import { PROGRAMS, type ProgramId, type Why } from "../../lib/benefits/rules";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const NAME: Record<ProgramId, () => string> = {
  snap: m.benefits_p_snap,
  cashAssistance: m.benefits_p_cashAssistance,
  heap: m.benefits_p_heap,
  wic: m.benefits_p_wic,
  summerEbt: m.benefits_p_summerEbt,
  medicaid: m.benefits_p_medicaid,
  childHealthPlus: m.benefits_p_childHealthPlus,
  essentialPlan: m.benefits_p_essentialPlan,
  eitc: m.benefits_p_eitc,
  childTaxCredit: m.benefits_p_childTaxCredit,
  careTaxCredit: m.benefits_p_careTaxCredit,
  freeTaxPrep: m.benefits_p_freeTaxPrep,
  threeK: m.benefits_p_threeK,
  preK: m.benefits_p_preK,
  childCareVoucher: m.benefits_p_childCareVoucher,
  fairFares: m.benefits_p_fairFares,
  mtaReducedFare: m.benefits_p_mtaReducedFare,
  lifeline: m.benefits_p_lifeline,
  scrie: m.benefits_p_scrie,
  drie: m.benefits_p_drie,
  idnyc: m.benefits_p_idnyc,
};

const FACT: Record<Fact, () => string> = {
  household: m.benefits_f_household,
  ages: m.benefits_f_ages,
  income: m.benefits_f_income,
  earned: m.benefits_f_earned,
  housing: m.benefits_f_housing,
  rentKind: m.benefits_f_rentKind,
  onLease: m.benefits_f_onLease,
  careCost: m.benefits_f_careCost,
  pregnant: m.benefits_f_pregnant,
  disability: m.benefits_f_disability,
  medicaid: m.benefits_f_medicaid,
  married: m.benefits_f_married,
  unemployed: m.benefits_f_unemployed,
};

const ASK: Record<Fact, () => string> = {
  household: m.benefits_q_household,
  ages: m.benefits_q_ages,
  income: m.benefits_q_income,
  earned: m.benefits_q_earned,
  housing: m.benefits_q_housing,
  rentKind: m.benefits_q_rentKind,
  onLease: m.benefits_q_onLease,
  careCost: m.benefits_q_careCost,
  pregnant: m.benefits_q_pregnant,
  disability: m.benefits_q_disability,
  medicaid: m.benefits_q_medicaid,
  married: m.benefits_q_married,
  unemployed: m.benefits_q_unemployed,
};

const HOUSING: [Housing, () => string][] = [
  ["rent", m.benefits_h_rent],
  ["nycha", m.benefits_h_nycha],
  ["own", m.benefits_h_own],
  ["shelter", m.benefits_h_shelter],
  ["withOthers", m.benefits_h_withOthers],
];

const RENT_KIND: [RentKind, () => string][] = [
  ["stabilized", m.benefits_rk_stabilized],
  ["controlled", m.benefits_rk_controlled],
  ["mitchellLama", m.benefits_rk_mitchellLama],
  ["market", m.benefits_rk_market],
];

const REL_ADD: [Person["rel"], () => string][] = [
  ["spouse", m.benefits_rel_spouse],
  ["child", m.benefits_rel_child],
  ["other", m.benefits_rel_other],
];

const money = (n: number) =>
  new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function whyText(w: Why): string {
  switch (w.k) {
    case "under":
    case "over": {
      const p = { amount: money(w.amount), limit: money(w.limit), size: String(w.size) };
      if (w.of === "kids") return w.k === "under" ? m.benefits_why_under_kids(p) : m.benefits_why_over_kids(p);
      if (w.k === "under") return w.per === "month" ? m.benefits_why_under_month(p) : m.benefits_why_under_year(p);
      return w.per === "month" ? m.benefits_why_over_month(p) : m.benefits_why_over_year(p);
    }
    case "gets":
      return {
        cashAssistance: m.benefits_why_gets_cash,
        ssi: m.benefits_why_gets_ssi,
        medicaid: m.benefits_why_gets_medicaid,
        nycha: m.benefits_why_gets_nycha,
      }[w.what]();
    case "age":
      if (w.min !== undefined && w.max !== undefined && w.min > 0)
        return m.benefits_why_age_range({ min: String(w.min), max: String(w.max) });
      if (w.max !== undefined) return m.benefits_why_age_max({ max: String(w.max) });
      return m.benefits_why_age_min({ min: String(w.min ?? 0) });
    case "pregnant":
      return m.benefits_why_pregnant();
    case "regulated":
      return m.benefits_why_regulated();
    case "notRegulated":
      return m.benefits_why_not_regulated();
    case "noone":
      return {
        child: m.benefits_why_noone_child,
        adult: m.benefits_why_noone_adult,
        senior: m.benefits_why_noone_senior,
        earner: m.benefits_why_noone_earner,
        pregnantOrChild: m.benefits_why_noone_pregnant_child,
        disabled: m.benefits_why_noone_disabled,
      }[w.who]();
  }
}

/** One line under a program's name: the deciding reason, or what would settle a maybe. */
function reason(r: Screened): string {
  if (r.chance === "maybe" && r.needs.length)
    return m.benefits_settle({ facts: r.needs.map((f) => FACT[f]().toLowerCase()).join(", ") });
  return r.why.map(whyText).join(" · ");
}

/** What the household has said about a fact, for the "What we know" rows. */
function known(h: Household, f: Fact): string | undefined {
  switch (f) {
    case "household": {
      if (!h.people.length) return undefined;
      const n = h.people.length === 1 ? m.benefits_one_person() : m.benefits_people({ n: String(h.people.length) });
      const ages = h.people.map((p) => p.age).filter((a) => a !== undefined);
      return ages.length ? `${n} · ${m.benefits_ages_list({ ages: ages.join(", ") })}` : n;
    }
    case "income":
      return h.totalMonthly === undefined ? undefined : `${money(h.totalMonthly)} ${m.benefits_per_month()}`;
    case "earned":
      return h.totalIsEarned === undefined ? undefined : h.totalIsEarned ? m.benefits_yes() : m.benefits_no();
    case "housing":
      return HOUSING.find(([k]) => k === h.housing)?.[1]();
    case "rentKind":
      return RENT_KIND.find(([k]) => k === h.rentKind)?.[1]();
    case "careCost":
      return h.careCost === undefined ? undefined : h.careCost ? money(h.careCost) : m.benefits_none();
    case "pregnant":
    case "disability":
    case "medicaid": {
      const key = f === "disability" ? "disabled" : f;
      if (!h.people.some((p) => p[key] !== undefined)) return undefined;
      return h.people.some((p) => p[key]) ? m.benefits_yes() : m.benefits_no();
    }
    default:
      return undefined;
  }
}

/** Rows in "What we know": the facts most rules read, in the order people think of them. */
const KNOWN_ROWS: Fact[] = [
  "household",
  "income",
  "earned",
  "housing",
  "rentKind",
  "careCost",
  "pregnant",
  "disability",
  "medicaid",
];

export function Checkup() {
  const [h, setH] = useState<Household>({ people: [{ rel: "self" }] });
  const [skipped, setSkipped] = useState<Fact[]>([]);
  const [editing, setEditing] = useState<Fact | undefined>("household");
  const [showUnlikely, setShowUnlikely] = useState(false);
  const [open, setOpen] = useState<ProgramId | undefined>();

  // The household starts as "you" so the first question has a row to type an age into; until it is
  // confirmed the rules see nobody, which keeps every household-sized rule a "maybe".
  const [confirmed, setConfirmed] = useState(false);
  const facts = confirmed ? h : { ...h, people: [] };
  const results = screen(facts);
  const done = [...answered(facts), ...skipped];
  const next = editing ?? nextQuestion(results, done);
  const settles = next ? results.filter((r) => r.chance === "maybe" && r.needs.includes(next)).length : 0;

  const finish = (f: Fact, nh: Household = h) => {
    setH(nh);
    setEditing(undefined);
    if (f === "household" || f === "ages") setConfirmed(true);
    setSkipped((s) => s.filter((x) => x !== f));
  };
  const skip = (f: Fact) => {
    if (f === "household" || f === "ages") setConfirmed(true);
    setSkipped((s) => [...s, f]);
    setEditing(undefined);
  };

  const likely = results.filter((r) => r.chance === "likely");
  const maybe = results.filter((r) => r.chance === "maybe");
  const unlikely = results.filter((r) => r.chance === "unlikely");

  return (
    <div {...stylex.props(s.wrap)}>
      <p {...stylex.props(s.lede)}>{m.benefits_lede()}</p>

      <section aria-live="polite" {...stylex.props(s.block)}>
        {next ? (
          <>
            <Label right={settles ? m.benefits_next_changes({ n: String(settles) }) : undefined}>
              {m.benefits_next()}
            </Label>
            <h2 {...stylex.props(s.q)}>{ASK[next]()}</h2>
            <Question key={next} fact={next} h={h} onDone={(nh) => finish(next, nh)} />
            <button type="button" onClick={() => skip(next)} {...stylex.props(s.ghost)}>
              {m.benefits_skip()}
            </button>
          </>
        ) : (
          <Label>{m.benefits_all_asked()}</Label>
        )}
      </section>

      <dl {...stylex.props(s.stat)}>
        <Stat label={m.benefits_likely()} value={likely.length} tone={s.better} />
        <Stat label={m.benefits_maybe()} value={maybe.length} tone={s.typical} />
        <Stat label={m.benefits_unlikely()} value={unlikely.length} />
      </dl>

      {[...likely, ...maybe].length > 0 && (
        <div {...stylex.props(s.rows)}>
          {[...likely, ...maybe].map((r) => (
            <ProgramRow
              key={r.program.id}
              r={r}
              open={open === r.program.id}
              onToggle={() => setOpen(open === r.program.id ? undefined : r.program.id)}
              onAnswer={(f) => setEditing(f)}
            />
          ))}
        </div>
      )}
      {unlikely.length > 0 && (
        <>
          <button type="button" onClick={() => setShowUnlikely((v) => !v)} {...stylex.props(s.row, s.rowButton)}>
            <span>
              {showUnlikely ? m.benefits_hide_unlikely() : m.benefits_show_unlikely({ n: String(unlikely.length) })}
            </span>
            <span {...stylex.props(s.faint)}>{showUnlikely ? "−" : "+"}</span>
          </button>
          {showUnlikely && (
            <div {...stylex.props(s.rows)}>
              {unlikely.map((r) => (
                <ProgramRow
                  key={r.program.id}
                  r={r}
                  open={open === r.program.id}
                  onToggle={() => setOpen(open === r.program.id ? undefined : r.program.id)}
                  onAnswer={(f) => setEditing(f)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <Label>{m.benefits_known()}</Label>
      <div {...stylex.props(s.rows)}>
        {KNOWN_ROWS.map((f) => {
          const v = known(facts, f);
          return (
            <div key={f} {...stylex.props(s.kv)}>
              <span {...stylex.props(s.faint)}>{FACT[f]()}</span>
              <span {...stylex.props(v === undefined && s.faint)}>
                {v ?? (skipped.includes(f) ? m.benefits_skipped() : m.benefits_not_said())}
              </span>
              <button type="button" onClick={() => setEditing(f)} {...stylex.props(s.edit)}>
                {m.benefits_edit()}
              </button>
            </div>
          );
        })}
      </div>

      <div {...stylex.props(s.rows, s.gap)}>
        <a href="tel:+18003540365" {...stylex.props(s.row, s.link)}>
          <span>{m.benefits_status_help()}</span>
          <span {...stylex.props(s.faint)}>{m.benefits_status_line()}</span>
        </a>
      </div>
      <p {...stylex.props(s.small)}>{m.benefits_not_a_decision()}</p>

      <dl {...stylex.props(s.meta)}>
        <Meta k={m.benefits_meta_saved()} v={m.benefits_meta_saved_v()} />
        <Meta k={m.benefits_meta_programs()} v={String(PROGRAMS.length)} />
        <Meta k={m.benefits_meta_rules()} v={m.benefits_meta_rules_v()} />
      </dl>
    </div>
  );
}

function Label({ children, right }: { children: ReactNode; right?: string }) {
  return (
    <div {...stylex.props(s.label)}>
      <span>{children}</span>
      {right && <span {...stylex.props(s.labelRight)}>{right}</span>}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: stylex.StyleXStyles }) {
  return (
    <div {...stylex.props(s.statCell)}>
      <dt {...stylex.props(s.metaKey)}>{label}</dt>
      <dd {...stylex.props(s.statValue, tone)}>{value}</dd>
    </div>
  );
}

function Meta({ k, v }: { k: string; v: string }) {
  return (
    <div {...stylex.props(s.metaCell)}>
      <dt {...stylex.props(s.metaKey)}>{k}</dt>
      <dd {...stylex.props(s.metaValue)}>{v}</dd>
    </div>
  );
}

function ProgramRow({
  r,
  open,
  onToggle,
  onAnswer,
}: {
  r: Screened;
  open: boolean;
  onToggle: () => void;
  onAnswer: (f: Fact) => void;
}) {
  const apply = APPLY[r.program.id];
  const tone = r.chance === "likely" ? s.better : r.chance === "maybe" ? s.typical : s.faint;
  const chance =
    r.chance === "likely" ? m.benefits_likely() : r.chance === "maybe" ? m.benefits_maybe() : m.benefits_unlikely();
  return (
    <div {...stylex.props(s.prog)}>
      <button type="button" aria-expanded={open} onClick={onToggle} {...stylex.props(s.progHead)}>
        <span {...stylex.props(s.progName)}>{NAME[r.program.id]()}</span>
        <span {...stylex.props(s.progChance, tone)}>{chance}</span>
        <span {...stylex.props(s.small)}>{reason(r)}</span>
        <span {...stylex.props(s.small, s.right)}>
          {r.program.status === "open" ? m.benefits_open() : m.benefits_depends()}
        </span>
      </button>
      {open && (
        <div {...stylex.props(s.progBody)}>
          {r.chance === "maybe" && r.needs[0] && (
            <button type="button" onClick={() => onAnswer(r.needs[0]!)} {...stylex.props(s.action)}>
              {ASK[r.needs[0]]()}
            </button>
          )}
          {apply && (
            <a href={localHref(apply)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.action)}>
              {m.benefits_apply()} ↗
            </a>
          )}
          <span {...stylex.props(s.small)}>
            {m.benefits_rule({ rule: r.program.src.rule, updated: r.program.src.updated })}
          </span>
        </div>
      )}
    </div>
  );
}

function Question({ fact, h, onDone }: { fact: Fact; h: Household; onDone: (h: Household) => void }) {
  switch (fact) {
    case "household":
    case "ages":
      return <People h={h} onDone={onDone} />;
    case "income":
      return (
        <Amount
          initial={h.totalMonthly}
          zero={m.benefits_no_income()}
          hint={m.benefits_q_income_hint()}
          onDone={(n) => onDone({ ...h, totalMonthly: n, totalIsEarned: n === 0 ? false : h.totalIsEarned })}
        />
      );
    case "careCost":
      return <Amount initial={h.careCost} zero={m.benefits_none()} onDone={(n) => onDone({ ...h, careCost: n })} />;
    case "earned":
      return (
        <Choices
          options={[
            [true, m.benefits_yes],
            [false, m.benefits_no],
          ]}
          onPick={(v) => onDone({ ...h, totalIsEarned: v })}
        />
      );
    case "housing":
      return (
        <Choices
          options={HOUSING}
          onPick={(v) =>
            onDone({ ...h, housing: v, rentKind: v === "nycha" ? "nycha" : v === "rent" ? h.rentKind : undefined })
          }
        />
      );
    case "rentKind":
      return (
        <Choices options={RENT_KIND} onPick={(v) => onDone({ ...h, rentKind: v, housing: h.housing ?? "rent" })} />
      );
    default:
      return (
        <Choices
          options={[
            [true, m.benefits_yes],
            [false, m.benefits_no],
          ]}
          onPick={(v) => onDone(answerYesNo(h, fact as YesNoFact, v))}
        />
      );
  }
}

function Choices<T>({ options, onPick }: { options: [T, () => string][]; onPick: (v: T) => void }) {
  return (
    <div {...stylex.props(s.grid)}>
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" onClick={() => onPick(v)} {...stylex.props(s.opt)}>
          {label()}
        </button>
      ))}
    </div>
  );
}

function Amount({
  initial,
  zero,
  hint,
  onDone,
}: {
  initial?: number;
  zero: string;
  hint?: string;
  onDone: (n: number) => void;
}) {
  const [text, setText] = useState(initial ? String(initial) : "");
  const n = readAmount(text);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (n !== undefined) onDone(n);
      }}
    >
      <div {...stylex.props(s.amountRow)}>
        <span {...stylex.props(s.faint)}>$</span>
        <input
          autoFocus
          inputMode="numeric"
          autoComplete="off"
          aria-label={hint ?? m.benefits_per_month()}
          value={text}
          onChange={(e) => setText(e.target.value)}
          {...stylex.props(s.input)}
        />
        <span {...stylex.props(s.faint)}>{m.benefits_per_month()}</span>
      </div>
      {hint && <p {...stylex.props(s.small)}>{hint}</p>}
      <div {...stylex.props(s.grid)}>
        <button type="button" onClick={() => onDone(0)} {...stylex.props(s.opt)}>
          {zero}
        </button>
        <button type="submit" disabled={n === undefined} {...stylex.props(s.primary)}>
          {m.benefits_done()}
        </button>
      </div>
    </form>
  );
}

function People({ h, onDone }: { h: Household; onDone: (h: Household) => void }) {
  const [people, setPeople] = useState<(Person & { text: string })[]>(() =>
    (h.people.length ? h.people : [{ rel: "self" as const }]).map((p) => ({
      ...p,
      text: p.age === undefined ? "" : String(p.age),
    })),
  );
  const relName = (p: Person) =>
    p.rel === "self" ? m.benefits_you() : (REL_ADD.find(([r]) => r === p.rel)?.[1] ?? m.benefits_rel_other)();
  const done = () => onDone({ ...h, people: people.map(({ text, ...p }) => ({ ...p, age: readAge(text) })) });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        done();
      }}
    >
      <div {...stylex.props(s.rows)}>
        {people.map((p, i) => (
          <div key={i} {...stylex.props(s.person)}>
            <span>{relName(p)}</span>
            <input
              inputMode="numeric"
              autoComplete="off"
              placeholder={m.benefits_age()}
              aria-label={`${relName(p)} · ${m.benefits_age()}`}
              value={p.text}
              onChange={(e) => setPeople(people.map((q, j) => (j === i ? { ...q, text: e.target.value } : q)))}
              {...stylex.props(s.input, s.ageInput)}
            />
            {p.rel === "self" ? (
              <span />
            ) : (
              <button
                type="button"
                aria-label={m.benefits_remove()}
                onClick={() => setPeople(people.filter((_, j) => j !== i))}
                {...stylex.props(s.edit)}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      <div {...stylex.props(s.grid3)}>
        {REL_ADD.map(([rel, label]) => (
          <button
            key={rel}
            type="button"
            onClick={() => setPeople([...people, { rel, text: "" }])}
            {...stylex.props(s.opt, s.optSmall)}
          >
            + {label()}
          </button>
        ))}
      </div>
      <button type="submit" {...stylex.props(s.primary, s.full)}>
        {m.benefits_done()}
      </button>
    </form>
  );
}

const hair = { borderBottomWidth: layout.hairline, borderBottomStyle: "solid", borderBottomColor: color.rule } as const;
const pressable = {
  cursor: "pointer",
  outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` },
  outlineOffset: shape.focusOffset,
} as const;

const s = stylex.create({
  wrap: { display: "flex", flexDirection: "column" },
  lede: {
    fontSize: t.xl,
    fontWeight: t.w500,
    letterSpacing: t.trackTitle,
    lineHeight: t.lhTight,
    marginBlock: `0 ${space.s5}`,
    color: color.fg,
  },
  block: { paddingBottom: space.s4, ...hair },
  label: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBlock: `${space.s5} ${space.s2}`,
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  labelRight: { letterSpacing: 0, textTransform: "none", fontWeight: t.w400 },
  q: { fontSize: t.lg, fontWeight: t.w600, marginBlock: `0 ${space.s3}`, color: color.fg, lineHeight: t.lhTight },
  grid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: space.s2, marginTop: space.s2 },
  grid3: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: space.s2, marginTop: space.s2 },
  opt: {
    ...pressable,
    minHeight: "52px",
    paddingInline: space.s3,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    borderRadius: shape.radius,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: color.fg,
    fontSize: t.lg,
    fontFamily: t.family,
    textAlign: "center",
  },
  optSmall: { fontSize: t.sm, minHeight: layout.touch },
  primary: {
    ...pressable,
    minHeight: "48px",
    borderWidth: 0,
    borderRadius: shape.radius,
    backgroundColor: color.fg,
    color: color.panel,
    fontSize: t.lg,
    fontWeight: t.w600,
    fontFamily: t.family,
    opacity: { default: 1, ":disabled": 0.4 },
  },
  full: { width: "100%", marginTop: space.s2 },
  ghost: {
    ...pressable,
    width: "100%",
    minHeight: layout.touch,
    marginTop: space.s1,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg3,
    fontSize: t.md,
    fontFamily: t.family,
  },
  amountRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingInline: space.s3,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: "48px",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.touchInput,
    fontFamily: t.family,
    fontVariantNumeric: "tabular-nums",
    outline: "none",
  },
  ageInput: {
    flex: "none",
    width: "80px",
    height: layout.touch,
    textAlign: "right",
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingInline: space.s2,
  },
  person: {
    display: "grid",
    gridTemplateColumns: `1fr auto ${layout.touch}`,
    alignItems: "center",
    gap: space.s2,
    minHeight: "52px",
    ...hair,
    color: color.fg,
  },
  stat: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule,
    marginBlock: `${space.s5} ${space.s3}`,
  },
  statCell: {
    paddingBlock: space.s2,
    paddingInline: space.s3,
    borderLeftWidth: { default: layout.hairline, ":first-child": 0 },
    borderLeftStyle: "solid",
    borderLeftColor: color.rule,
  },
  statValue: { margin: 0, fontSize: t.xl, fontWeight: t.w600, fontVariantNumeric: "tabular-nums", color: color.fg },
  better: { color: color.better },
  typical: { color: color.typical },
  rows: { borderTopWidth: layout.hairline, borderTopStyle: "solid", borderTopColor: color.rule },
  gap: { marginTop: space.s6 },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    minHeight: layout.touch,
    ...hair,
    color: color.fg,
    fontSize: t.md,
    textDecoration: "none",
  },
  rowButton: {
    ...pressable,
    width: "100%",
    backgroundColor: "transparent",
    borderWidth: 0,
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    fontFamily: t.family,
    paddingInline: 0,
    textAlign: "left",
  },
  link: { ...pressable },
  prog: { ...hair },
  progHead: {
    ...pressable,
    display: "grid",
    gridTemplateColumns: "1fr auto",
    gap: `${space.s0} ${space.s3}`,
    width: "100%",
    paddingBlock: space.s3,
    paddingInline: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg,
    fontFamily: t.family,
    textAlign: "left",
  },
  progName: { fontSize: t.lg, fontWeight: t.w500 },
  progChance: { fontSize: t.md, fontWeight: t.w600, textAlign: "right" },
  progBody: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s2,
    paddingBottom: space.s3,
  },
  action: {
    ...pressable,
    display: "flex",
    alignItems: "center",
    minHeight: layout.touch,
    paddingInline: space.s3,
    borderWidth: shape.border,
    borderStyle: "solid",
    borderColor: color.rule2,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.md,
    fontWeight: t.w500,
    fontFamily: t.family,
    textDecoration: "none",
  },
  kv: {
    display: "grid",
    gridTemplateColumns: "96px 1fr auto",
    alignItems: "center",
    gap: space.s2,
    minHeight: layout.touch,
    ...hair,
    fontSize: t.md,
    color: color.fg,
  },
  edit: {
    ...pressable,
    minHeight: layout.touch,
    minWidth: layout.touch,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg3,
    fontSize: t.sm,
    fontFamily: t.family,
    textDecorationLine: "underline",
    textUnderlineOffset: "3px",
  },
  faint: { color: color.fg3 },
  small: { fontSize: t.sm, color: color.fg3, marginBlock: space.s2 },
  right: { textAlign: "right" },
  meta: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr 1fr",
    marginBlock: `${space.s6} 0`,
    borderTopWidth: layout.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    ...hair,
  },
  metaCell: {
    paddingBlock: space.s2,
    paddingInline: space.s3,
    borderLeftWidth: { default: layout.hairline, ":first-child": 0 },
    borderLeftStyle: "solid",
    borderLeftColor: color.rule,
  },
  metaKey: {
    fontSize: t.xs,
    fontWeight: t.w500,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
    color: color.fg3,
  },
  metaValue: { margin: 0, fontSize: t.sm, color: color.fg },
});
