// The answer to an Ask question, at the top of the dossier (Ask plan, "How answers render"): the
// question, a headline whose numbers are filled from the view on screen, the assumptions, up to three
// follow-ups, and "How we got this" with the route, the models and what the question cost.
import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { fillHeadline, type AskAnswer, type Slot } from "@bludhaven/schema";

const ROUTE: Record<AskAnswer["how"]["route"], string> = {
  decision: "Read by a decision model that picks from our own lists of datasets and places",
  model: "Read by a small language model that looked up our catalog, then filled in a checked form",
  cache: "Answered from the cache: the same question was asked earlier today",
  fallback: "No model answered",
  local: "Opened in the browser from the last answer's follow-ups, so no model ran",
};

const MODEL_NAME: Record<string, string> = { "@cf/cloudflare/clef-flash": "Clef-flash", "meta/muse-ember-1.0": "Muse Ember" };

export type AskState = { status: "asking"; q: string; deep?: boolean } | { status: "done"; answer: AskAnswer & { q: string } } | { status: "error"; q: string; error: string };

export function AnswerCard({ state, values, onAsk, onClose, report }: {
  state: AskState; values: Partial<Record<Slot, string>>; onAsk: (q: string) => void; onClose: () => void;
  /** Renders a deep-analysis report in place of the single headline. */
  report?: (a: AskAnswer) => ReactNode;
}) {
  const [how, setHow] = useState(false);
  const q = state.status === "done" ? state.answer.q : state.q;
  return (
    <section aria-label="Answer" aria-live="polite" {...stylex.props(s.card)}>
      <div {...stylex.props(s.top)}>
        <span {...stylex.props(s.k)}>{(state.status === "asking" && state.deep) || (state.status === "done" && state.answer.report) ? "Deep analysis" : "Ask"}</span>
        <button type="button" onClick={onClose} aria-label="Close the answer" {...stylex.props(s.x)}>×</button>
      </div>
      <p {...stylex.props(s.q)}>{q}</p>
      {state.status === "asking" ? (
        <div {...stylex.props(s.wait)}><span {...stylex.props(s.bar)} />{state.deep ? "Planning several views and checking each one. This takes 10 to 30 seconds." : "Reading the question…"}</div>
      ) : state.status === "error" ? (
        <p {...stylex.props(s.msg)}>{state.error}</p>
      ) : (
        <Done a={state.answer} values={values} onAsk={onAsk} how={how} setHow={setHow} report={report} />
      )}
    </section>
  );
}

function Done({ a, values, onAsk, how, setHow, report }: { a: AskAnswer; values: Partial<Record<Slot, string>>; onAsk: (q: string) => void; how: boolean; setHow: (v: boolean) => void; report?: (a: AskAnswer) => ReactNode }) {
  const cents = a.how.cost * 100;
  return (
    <>
      {a.report && report ? <>{a.report.title.toLowerCase() !== (a as AskAnswer & { q?: string }).q?.toLowerCase() ? <p {...stylex.props(s.h)}>{a.report.title}</p> : null}{report(a)}</> : a.headline ? <p {...stylex.props(s.h)}>{fillHeadline(a.headline, values)}</p> : null}
      {a.message ? <p {...stylex.props(s.msg)}>{a.message}</p> : null}
      {a.assumptions.length ? (
        <ul {...stylex.props(s.chips)} aria-label="Assumptions">
          {a.assumptions.map((x) => <li key={x} {...stylex.props(s.chip)}>{x}</li>)}
        </ul>
      ) : null}
      {a.followups.length ? (
        <ul {...stylex.props(s.ups)} aria-label="Follow-up questions">
          {a.followups.map((f) => (
            <li key={f}><button type="button" onClick={() => onAsk(f)} {...stylex.props(s.up)}>{f}</button></li>
          ))}
        </ul>
      ) : null}
      <button type="button" aria-expanded={how} onClick={() => setHow(!how)} {...stylex.props(s.howBtn)}>{a.how.steps?.length ? `${a.how.steps.length} steps · how we got this` : "How we got this"}</button>
      {how ? (
        <div {...stylex.props(s.how)}>
          {a.how.steps?.length ? (
            <ol {...stylex.props(s.steps)} aria-label="Steps">
              {a.how.steps.map((x, i) => <li key={i} {...stylex.props(s.howP)}>{x}</li>)}
            </ol>
          ) : null}
          <p {...stylex.props(s.howP)}>{ROUTE[a.how.route]}. The numbers come from the map's own data, never from the model.</p>
          <p {...stylex.props(s.howP)}>
            {a.how.models.length ? a.how.models.map((m) => MODEL_NAME[m] ?? m).join(", ") : "No model"} · {a.how.ms.toLocaleString("en-US")} ms ·{" "}
            {cents === 0 ? "free" : cents < 0.01 ? "under a hundredth of a cent" : `${cents.toFixed(2)}¢`}
          </p>
          {Object.keys(a.search).length ? <p {...stylex.props(s.howP)}>View: <code {...stylex.props(s.code)}>{new URLSearchParams(Object.entries(a.search).filter(([k]) => k !== "q").map(([k, v]) => [k, String(v)])).toString()}</code></p> : null}
        </div>
      ) : null}
    </>
  );
}

const slide = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px)" }, to: { opacity: 1, transform: "none" } });
const sweep = stylex.keyframes({ from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } });

const s = stylex.create({
  card: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "14px", borderBottom: `1px solid ${color.rule}`, backgroundColor: color.raise,
    animationName: slide, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  top: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  k: { fontSize: t.sm, color: color.fg3 },
  x: { borderWidth: 0, backgroundColor: "transparent", padding: 0, width: "24px", height: "24px", color: { default: color.fg3, ":hover": color.fg }, fontSize: t.lg,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  q: { margin: "2px 0 8px", fontSize: t.md, color: color.fg2 },
  h: { margin: "0 0 10px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg, fontWeight: t.w500, textWrap: "pretty" },
  msg: { margin: "0 0 10px", fontSize: t.md, lineHeight: t.lhLede, color: color.fg2 },
  wait: { position: "relative", overflow: "hidden", fontSize: t.sm, color: color.fg3, paddingTop: "8px" },
  bar: { position: "absolute", top: 0, left: 0, width: "40%", height: "1px", backgroundColor: color.fg2, animationName: sweep, animationDuration: motion.working, animationIterationCount: "infinite", animationTimingFunction: "linear" },
  chips: { listStyle: "none", margin: "0 0 10px", padding: 0, display: "flex", flexWrap: "wrap", gap: "6px" },
  chip: { fontSize: t.sm, color: color.fg2, border: `1px solid ${color.rule2}`, paddingInline: "8px", paddingBlock: "2px" },
  ups: { listStyle: "none", margin: "0 0 8px", padding: 0, display: "grid", gap: "2px" },
  up: { borderWidth: 0, backgroundColor: "transparent", padding: "4px 0", textAlign: "left", fontSize: t.md, cursor: "pointer",
    color: { default: color.fg2, ":hover": color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    "::before": { content: '"→ "', color: color.fg3 } },
  howBtn: { borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: color.fg3, cursor: "pointer",
    textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg2 } },
  how: { marginTop: "8px", display: "grid", gap: "4px" },
  steps: { margin: 0, paddingLeft: "18px", display: "grid", gap: "3px", color: color.fg3 },
  howP: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  code: { fontSize: t.xs, color: color.fg2, overflowWrap: "anywhere" },
});
