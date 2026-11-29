// The answer to an Ask question, at the top of the dossier (Ask plan, "How answers render"). While
// the models run, their steps stream in as plain words. The answer is then laid out from a typed
// set of parts (lib/answer.ts): a headline whose numbers are filled from the view on screen, a body
// shaped by the kind of question (figure, ranking, change, comparison, nearest data), the
// assumptions, follow-ups that open as views at once, and "How we got this".
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout as size } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import {
  fillHeadline,
  type AskAnswer,
  type Slot,
  type ViewSearch,
} from "@bludhaven/schema";
import type { BodyData, Layout, NextView } from "../../lib/answer";
import type { PoolStatus } from "../../lib/pool";
import { Body, BodySkeleton, Enter } from "./Blocks";
// The pool line and the Turnstile check load with the first answer, not with the first view.
const PoolMeter = lazy(() =>
  import("./Pool").then((m) => ({ default: m.PoolMeter })),
);
const HumanCheck = lazy(() =>
  import("./Pool").then((m) => ({ default: m.HumanCheck })),
);

const ROUTE: Record<AskAnswer["how"]["route"], string> = {
  decision:
    "Read by a decision model that picks from our own lists of datasets and places",
  model:
    "Read by a small language model that looked up our catalog, then filled in a checked form",
  cache: "Answered from the cache: the same question was asked earlier today",
  fallback: "No model answered",
  local:
    "Opened in the browser from the last answer's follow-ups, so no model ran",
};

const MODEL_NAME: Record<string, string> = {
  "@cf/cloudflare/clef-flash": "Clef-flash",
  "meta/muse-ember-1.0": "Muse Ember",
};

const KICKER: Record<Layout, string> = {
  figure: "Answer",
  podium: "Ranking",
  delta: "Change",
  trend: "Over time",
  compare: "Side by side",
  split: "Comparison",
  scatter: "Two measures",
  closest: "Nearest data",
};

export type AskState =
  | { status: "asking"; q: string; deep?: boolean; steps: string[] }
  | { status: "checking"; q: string; deep?: boolean; sitekey: string }
  | { status: "done"; answer: AskAnswer & { q: string } }
  | { status: "error"; q: string; error: string };

/** A follow-up: a view that opens at once, or a question that goes back to Ask. */
export type Next =
  | { kind: "view"; label: string; patch: Partial<ViewSearch> }
  | { kind: "ask"; label: string };

export function AnswerCard({
  state,
  values,
  layout,
  body,
  next,
  onAsk,
  onView,
  onClose,
  onHover,
  onPick,
  report,
  pool,
  onToken,
  onHow,
}: {
  state: AskState;
  values: Partial<Record<Slot, string>>;
  layout?: Layout;
  body?: BodyData;
  next: Next[];
  onAsk: (q: string) => void;
  onView: (v: NextView) => void;
  onClose: () => void;
  /** "How we got this" was opened (for the product events). */
  onHow?: () => void;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
  /** Renders a deep-analysis report in place of the single headline. */
  report?: (a: AskAnswer) => ReactNode;
  /** The shared question pool, once it has been read (after the first answer). */
  pool?: PoolStatus;
  /** A Turnstile token for the question being checked: ask it again with the token. */
  onToken: (token: string) => void;
}) {
  const [how, setHow] = useState(false);
  const q = state.status === "done" ? state.answer.q : state.q;
  const deep =
    (state.status === "asking" && state.deep) ||
    (state.status === "done" && !!state.answer.report);
  return (
    <section aria-label="Answer" {...stylex.props(s.card)}>
      <div {...stylex.props(s.top)}>
        <span {...stylex.props(s.kick)}>
          {deep ? "Deep analysis" : "Ask"}
          {state.status === "done" && layout && !deep ? (
            <span {...stylex.props(s.kickOf)}> · {KICKER[layout]}</span>
          ) : null}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the answer"
          {...stylex.props(s.x)}
        >
          ×
        </button>
      </div>
      <p {...stylex.props(s.q)}>{q}</p>
      <div aria-live="polite">
        {state.status === "asking" ? (
          <Working steps={state.steps} deep={state.deep} />
        ) : state.status === "checking" ? (
          <Suspense fallback={null}>
            <HumanCheck
              sitekey={state.sitekey}
              onToken={onToken}
              onFail={() => {}}
            />
          </Suspense>
        ) : state.status === "error" ? (
          <p {...stylex.props(s.msg)}>{state.error}</p>
        ) : (
          <Done
            a={state.answer}
            values={values}
            layout={layout ?? "figure"}
            body={body}
            next={next}
            onAsk={onAsk}
            onView={onView}
            onHover={onHover}
            onPick={onPick}
            how={how}
            setHow={(v) => {
              if (v) onHow?.();
              setHow(v);
            }}
            report={report}
          />
        )}
      </div>
      {pool && (state.status === "done" || state.status === "error") ? (
        <Suspense fallback={null}>
          <PoolMeter pool={pool} />
        </Suspense>
      ) : null}
    </section>
  );
}

/** The models' steps as they stream in: the newest is brightest, the line under them sweeps. */
function Working({ steps, deep }: { steps: string[]; deep?: boolean }) {
  const shown = steps.length
    ? steps.slice(-4)
    : [
        deep
          ? "Planning several views and checking each one. This takes 10 to 30 seconds."
          : "Reading the question",
      ];
  return (
    <div {...stylex.props(s.wait)}>
      <span {...stylex.props(s.bar)} />
      <ol {...stylex.props(s.live)} aria-label="Working">
        {shown.map((x, i) => (
          <li
            key={`${steps.length - shown.length + i}`}
            {...stylex.props(s.liveStep, i === shown.length - 1 && s.liveNow)}
          >
            {x}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Done({
  a,
  values,
  layout,
  body,
  next,
  onAsk,
  onView,
  onHover,
  onPick,
  how,
  setHow,
  report,
}: {
  a: AskAnswer & { q: string };
  values: Partial<Record<Slot, string>>;
  layout: Layout;
  body?: BodyData;
  next: Next[];
  onAsk: (q: string) => void;
  onView: (v: NextView) => void;
  onHover: (id: string | null) => void;
  onPick: (id: string) => void;
  how: boolean;
  setHow: (v: boolean) => void;
  report?: (a: AskAnswer) => ReactNode;
}) {
  let i = 0;
  return (
    <>
      <Enter i={i++}>
        {a.report && report ? (
          <>
            {a.report.title.toLowerCase() !== a.q.toLowerCase() ? (
              <p {...stylex.props(s.h)}>{a.report.title}</p>
            ) : null}
            {report(a)}
          </>
        ) : a.headline ? (
          <p {...stylex.props(s.h)}>{fillHeadline(a.headline, values)}</p>
        ) : null}
        {a.message ? <p {...stylex.props(s.msg)}>{a.message}</p> : null}
      </Enter>
      {!a.report && layout !== "closest" ? (
        <Enter i={i++}>
          {body ? (
            <Body data={body} onHover={onHover} onPick={onPick} />
          ) : (
            <BodySkeleton />
          )}
        </Enter>
      ) : null}
      {a.assumptions.length ? (
        <Enter i={i++}>
          <ul {...stylex.props(s.notes)} aria-label="Assumptions">
            {a.assumptions.map((x) => (
              <li key={x} {...stylex.props(s.note)}>
                {x}
              </li>
            ))}
          </ul>
        </Enter>
      ) : null}
      {next.length ? (
        <Enter i={i++}>
          <ul {...stylex.props(s.ups)} aria-label="Next">
            {next.map((f) => (
              <li key={f.label}>
                <button
                  type="button"
                  onClick={() =>
                    f.kind === "view" ? onView(f) : onAsk(f.label)
                  }
                  {...stylex.props(s.up)}
                >
                  <span {...stylex.props(s.upGlyph)} aria-hidden="true">
                    →
                  </span>
                  <span>{f.label}</span>
                  {f.kind === "ask" ? (
                    <span {...stylex.props(s.upHint)}>Ask</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </Enter>
      ) : null}
      <Enter i={i++}>
        <button
          type="button"
          aria-expanded={how}
          onClick={() => setHow(!how)}
          {...stylex.props(s.howBtn)}
        >
          {a.how.steps?.length
            ? `${a.how.steps.length} steps · how we got this`
            : "How we got this"}
        </button>
        {how ? (
          <div {...stylex.props(s.how)}>
            {a.how.steps?.length ? (
              <ol {...stylex.props(s.steps)} aria-label="Steps">
                {a.how.steps.map((x, j) => (
                  <li key={j} {...stylex.props(s.howP)}>
                    {x}
                  </li>
                ))}
              </ol>
            ) : null}
            <p {...stylex.props(s.howP)}>
              {ROUTE[a.how.route]}. The numbers come from the map's own data,
              never from the model.
            </p>
            <p {...stylex.props(s.howP)}>
              {a.how.models.length
                ? a.how.models.map((m) => MODEL_NAME[m] ?? m).join(", ")
                : "No model"}{" "}
              · {a.how.ms.toLocaleString("en-US")} ms
            </p>
            {Object.keys(a.search).length ? (
              <p {...stylex.props(s.howP)}>
                View:{" "}
                <code {...stylex.props(s.code)}>
                  {new URLSearchParams(
                    Object.entries(a.search)
                      .filter(([k]) => k !== "q")
                      .map(([k, v]) => [k, String(v)]),
                  ).toString()}
                </code>
              </p>
            ) : null}
          </div>
        ) : null}
      </Enter>
    </>
  );
}

const slide = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(-4px)" },
  to: { opacity: 1, transform: "none" },
});
const sweep = stylex.keyframes({
  from: { transform: "translateX(-100%)" },
  to: { transform: "translateX(250%)" },
});
const stepIn = stylex.keyframes({
  from: { opacity: 0, transform: "translateY(3px)" },
  to: { opacity: 1, transform: "none" },
});

const s = stylex.create({
  card: {
    paddingTop: "14px",
    paddingInline: "20px",
    paddingBottom: "14px",
    borderBottom: `1px solid ${color.rule}`,
    backgroundColor: color.raise,
    animationName: slide,
    animationDuration: motion.fade,
    animationTimingFunction: motion.easeOut,
  },
  top: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  kick: { fontSize: t.sm, color: color.fg3 },
  kickOf: { color: color.fg2 },
  x: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    width: "24px",
    height: "24px",
    color: { default: color.fg3, ":hover": color.fg },
    fontSize: t.lg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  q: { margin: "2px 0 8px", fontSize: t.md, color: color.fg2 },
  h: {
    margin: "0 0 10px",
    fontSize: t.lg,
    lineHeight: t.lhLede,
    color: color.fg,
    fontWeight: t.w500,
    textWrap: "pretty",
    fontVariantNumeric: "tabular-nums",
  },
  msg: {
    margin: "0 0 10px",
    fontSize: t.md,
    lineHeight: t.lhLede,
    color: color.fg2,
  },
  wait: {
    position: "relative",
    overflow: "hidden",
    paddingTop: "8px",
    minHeight: "54px",
  },
  bar: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "40%",
    height: "1px",
    backgroundColor: color.fg2,
    animationName: sweep,
    animationDuration: motion.working,
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
  live: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: "3px",
  },
  liveStep: {
    fontSize: t.sm,
    color: color.fg3,
    lineHeight: t.lh,
    animationName: stepIn,
    animationDuration: motion.fade,
    animationTimingFunction: motion.easeOut,
  },
  liveNow: { color: color.fg2 },
  notes: {
    listStyle: "none",
    margin: "0 0 10px",
    padding: 0,
    display: "flex",
    flexWrap: "wrap",
    columnGap: "14px",
    rowGap: "2px",
  },
  note: { fontSize: t.sm, color: color.fg3, "::before": { content: '"· "' } },
  ups: { listStyle: "none", margin: "0 0 8px", padding: 0, display: "grid" },
  up: {
    display: "grid",
    gridTemplateColumns: "14px minmax(0,1fr) auto",
    alignItems: "baseline",
    gap: "6px",
    width: "100%",
    minHeight: size.hit,
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: "4px 0",
    textAlign: "left",
    fontSize: t.md,
    cursor: "pointer",
    color: { default: color.fg2, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  upGlyph: { color: color.fg3 },
  upHint: { fontSize: t.xs, color: color.fg3 },
  howBtn: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    fontSize: t.sm,
    color: color.fg3,
    cursor: "pointer",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    ":hover": { color: color.fg2 },
  },
  how: { marginTop: "8px", display: "grid", gap: "4px" },
  steps: {
    margin: 0,
    paddingLeft: "18px",
    display: "grid",
    gap: "3px",
    color: color.fg3,
  },
  howP: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  code: { fontSize: t.xs, color: color.fg2, overflowWrap: "anywhere" },
});
