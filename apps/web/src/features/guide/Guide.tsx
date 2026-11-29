// The first-timer guide (ADR 0027): the city view opens on one question to fill in, not on the
// analyst's workspace. A goal picks the sentence ("Is ___ safe?"); what she types fills the blank,
// and the whole sentence runs through the command line as if typed (RUN_EVENT), so the guide adds
// no routing of its own. "Explore the data" opens the full workspace (explore=1).
import * as stylex from "@stylexjs/stylex";
import { useId, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { RUN_EVENT } from "../brief/Brief";
import { questionFor, type Goal, type GoalId } from "./goals";

export function Guide({ onExplore, datasets, updated, goals }: { onExplore: () => void; datasets: number; updated?: string; goals: Goal[] }) {
  const [goal, setGoal] = useState<GoalId>("building");
  const [text, setText] = useState("");
  // Enter on an empty blank asks for something to type, not the example's answer (QA-107).
  const [nudge, setNudge] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const g = goals.find((x) => x.id === goal) ?? goals[0]!;
  const q = questionFor(g.id, text || g.example);
  const pick = (next: GoalId) => {
    setGoal(next);
    input.current?.focus();
  };
  const run = () => {
    if (!text.trim()) {
      setNudge(true);
      input.current?.focus();
      return;
    }
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }));
  };
  return (
    <section aria-label="Start here" {...stylex.props(s.guide)}>
      <header {...stylex.props(s.head)}>
        <h1 {...stylex.props(s.brand)}>
          <i aria-hidden="true" {...stylex.props(s.mark)} />
          bludhaven<span {...stylex.props(s.srOnly)}>: New York City public data</span>
        </h1>
        <button type="button" onClick={onExplore} {...stylex.props(s.explore)}>
          Explore the data
        </button>
      </header>

      <div {...stylex.props(s.body)}>
        <p {...stylex.props(s.lede)}>
          Check any building or neighborhood in New York City against the city&apos;s own records.
        </p>

        <fieldset {...stylex.props(s.set)}>
          <legend {...stylex.props(s.label)}>What do you want to know?</legend>
          <div {...stylex.props(s.goals)}>
            {goals.map((x) => (
              <label key={x.id} {...stylex.props(s.goal, x.id === goal && s.goalOn)}>
                <input
                  type="radio"
                  name="goal"
                  value={x.id}
                  checked={x.id === goal}
                  onChange={() => pick(x.id)}
                  {...stylex.props(s.radio)}
                />
                <span aria-hidden="true" {...stylex.props(s.tick, x.id === goal && s.tickOn)} />
                <span {...stylex.props(s.goalName)}>{x.tab}</span>
                <span {...stylex.props(s.goalHint)}>{x.short}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
          {...stylex.props(s.form)}
        >
          <label htmlFor={id} {...stylex.props(s.label)}>
            {g.label}
          </label>
          <input
            id={id}
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setNudge(false);
            }}
            aria-invalid={nudge || undefined}
            placeholder={`e.g. ${g.example}`}
            autoComplete="off"
            spellCheck={false}
            {...stylex.props(s.field)}
          />
          <p {...stylex.props(s.preview)} aria-live="polite">
            {/* Until something is typed, the question is only an example of what will be asked. */}
            <span {...stylex.props(s.previewK)}>{text.trim() ? "Asking" : nudge ? "Type one first, like" : "For example"}</span>
            {q.charAt(0).toUpperCase() + q.slice(1)}
            {/[?]$/.test(q) ? "" : "?"}
          </p>
          <button type="submit" {...stylex.props(s.go)}>
            Get the answer{" "}
            <span aria-hidden="true" {...stylex.props(s.key)}>
              ↵
            </span>
          </button>
        </form>
      </div>

      <dl {...stylex.props(s.meta)}>
        <div {...stylex.props(s.metaCell)}>
          <dt {...stylex.props(s.label)}>Sources</dt>
          <dd {...stylex.props(s.metaV)}>
            {datasets > 20 ? `${Math.floor(datasets / 10) * 10}+` : datasets} city datasets
          </dd>
        </div>
        <div {...stylex.props(s.metaCell)}>
          <dt {...stylex.props(s.label)}>Updated</dt>
          <dd {...stylex.props(s.metaV)}>{updated ?? "Daily"}</dd>
        </div>
        <div {...stylex.props(s.metaCell)}>
          <dt {...stylex.props(s.label)}>Cost</dt>
          <dd {...stylex.props(s.metaV)}>Free</dd>
        </div>
      </dl>
    </section>
  );
}

const s = stylex.create({
  guide: {
    gridArea: "guide",
    backgroundColor: color.panel,
    borderRightWidth: { default: "1px", [media.phone]: 0 },
    borderRightStyle: "solid",
    borderRightColor: color.rule,
    display: "flex",
    flexDirection: "column",
    overflowY: "auto",
    minHeight: 0,
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s4,
    minHeight: layout.cmd,
    paddingInline: { default: space.s6, [media.phone]: space.s4 },
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
  },
  brand: {
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontSize: t.lg,
    fontWeight: t.w600,
    letterSpacing: "-0.01em",
    color: color.fg,
  },
  mark: {
    width: "10px",
    height: "10px",
    backgroundColor: color.fg,
    display: "block",
    boxShadow: `4px 4px 0 ${color.fg3}`,
  },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  explore: {
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    backgroundColor: { default: "transparent", ":hover": color.raise },
    cursor: "pointer",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.rule2,
    paddingInline: space.s3,
    minHeight: "32px",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    transitionProperty: "background-color, color",
    transitionDuration: motion.press,
  },
  body: {
    display: "grid",
    gap: space.s6,
    paddingInline: { default: space.s6, [media.phone]: space.s4 },
    paddingBlock: { default: space.s8, [media.phone]: space.s5 },
  },
  lede: {
    margin: 0,
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w500,
    letterSpacing: t.trackTitle,
    color: color.fg,
    textWrap: "balance",
  },
  label: {
    display: "block",
    margin: 0,
    padding: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg3,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
  set: { margin: 0, padding: 0, borderWidth: 0, minWidth: 0, display: "grid", gap: space.s2 },
  goals: { display: "grid", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  goal: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "14px auto 1fr",
    alignItems: "center",
    columnGap: space.s3,
    cursor: "pointer",
    minHeight: layout.touch,
    paddingInline: space.s3,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    borderLeftWidth: "2px",
    borderLeftStyle: "solid",
    borderLeftColor: "transparent",
    backgroundColor: { default: "transparent", ":hover": color.raise },
    transitionProperty: "background-color",
    transitionDuration: motion.press,
  },
  goalOn: { backgroundColor: color.raise, borderLeftColor: color.fg },
  radio: {
    position: "absolute",
    opacity: 0,
    inset: 0,
    margin: 0,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  tick: {
    width: "10px",
    height: "10px",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.fg3,
    display: "block",
  },
  tickOn: { backgroundColor: color.fg, borderColor: color.fg },
  goalName: { fontSize: t.md, fontWeight: t.w500, color: color.fg, whiteSpace: "nowrap" },
  goalHint: {
    fontSize: t.sm,
    color: color.fg3,
    textAlign: "end",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  form: { display: "grid", gap: space.s2 },
  field: {
    font: "inherit",
    fontSize: t.touchInput,
    color: color.fg,
    backgroundColor: color.void,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: { default: color.rule2, ":focus": color.fg2 },
    borderRadius: 0,
    paddingInline: space.s3,
    minHeight: layout.touch,
    outline: "none",
    "::placeholder": { color: color.fg3 },
  },
  preview: {
    margin: 0,
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: t.lh,
    display: "flex",
    gap: space.s2,
    minHeight: "2.9em",
  },
  previewK: { color: color.fg3, flexShrink: 0 },
  go: {
    font: "inherit",
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.panel,
    backgroundColor: { default: color.fg, ":hover": color.fg2 },
    cursor: "pointer",
    borderWidth: 0,
    minHeight: layout.touch,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: "2px",
    transform: { default: null, ":active": `scale(${motion.pressScale})` },
    transitionProperty: "background-color, transform",
    transitionDuration: motion.press,
  },
  key: { fontSize: t.sm, opacity: 0.6 },
  meta: {
    margin: 0,
    marginTop: "auto",
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0,1fr))",
    borderTopWidth: "1px",
    borderTopStyle: "solid",
    borderTopColor: color.rule,
  },
  metaCell: {
    display: "grid",
    gap: space.s1,
    paddingBlock: space.s3,
    paddingInline: { default: space.s6, [media.phone]: space.s4 },
    borderRightWidth: "1px",
    borderRightStyle: "solid",
    borderRightColor: color.rule,
  },
  metaV: { margin: 0, fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
});
