// The answer to an Ask question, at the top of the dossier (Ask plan, "How answers render").
// Includes the shared question pool meter and Turnstile human check (ADR 0016).
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout as size } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { fillHeadline, type AskAnswer, type Slot, type ViewSearch } from "@bludhaven/schema";
import { rankHeadline, type BodyData, type Layout, type NextView } from "../../lib/answer";
import type { PoolStatus } from "../../lib/pool";
import { DONATE_PATH } from "../money/config";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { Body, BodySkeleton, Enter } from "./Blocks";

const AnalysisView = lazy(() => import("./Analysis").then((x) => ({ default: x.AnalysisView })));

const ROUTE: Record<AskAnswer["how"]["route"], () => string> = {
  decision: () => m.tpl_ask_route_decision(), model: () => m.tpl_ask_route_model(),
  cache: () => m.tpl_ask_route_cache(), fallback: () => m.tpl_ask_route_fallback(), local: () => m.tpl_ask_route_local(),
};
const KICKER: Record<Layout, () => string> = {
  figure: () => m.tpl_ask_kick_figure(), podium: () => m.tpl_ask_kick_podium(), delta: () => m.tpl_ask_kick_delta(),
  trend: () => m.tpl_ask_kick_trend(), compare: () => m.tpl_ask_kick_compare(), split: () => m.tpl_ask_kick_split(),
  scatter: () => m.tpl_ask_kick_scatter(), closest: () => m.tpl_ask_kick_closest(),
};

export type AskState =
  | { status: "asking"; q: string; deep?: boolean; steps: string[] }
  | { status: "checking"; q: string; deep?: boolean; sitekey: string }
  | { status: "done"; answer: AskAnswer & { q: string } }
  | { status: "error"; q: string; error: string };

/** A follow-up: a view that opens at once, or a question that goes back to Ask. */
export type Next = { kind: "view"; label: string; patch: Partial<ViewSearch> } | { kind: "ask"; label: string };

export function AnswerCard({ state, values, layout, body, next, onAsk, onView, onClose, onHover, onPick, report, pool, onToken, onHow, asked }: {
  state: AskState; values: Partial<Record<Slot, string>>; layout?: Layout; body?: BodyData; next: Next[];
  onAsk: (q: string) => void; onView: (v: NextView) => void; onClose: () => void; onHow?: () => void;
  onHover: (id: string | null) => void; onPick: (id: string) => void; report?: (a: AskAnswer) => ReactNode;
  pool?: PoolStatus; onToken: (token: string) => void; asked?: (q: string) => { typed: string; after?: string } | undefined;
}) {
  const [how, setHow] = useState(false);
  const q = state.status === "done" ? state.answer.q : state.q;
  const typed = asked?.(q);
  const deep = (state.status === "asking" && state.deep) || (state.status === "done" && !!state.answer.report);
  return (
    <section aria-label={m.tpl_ask_answer()} {...stylex.props(s.card)}>
      <div {...stylex.props(s.top)}>
        <span {...stylex.props(s.kick)}>
          {deep ? m.tpl_ask_deep() : m.tpl_ask_kick()}
          {state.status === "done" && state.answer.analysis ? <span {...stylex.props(s.kickOf)}> · {m.ask_an_kick()}</span>
            : state.status === "done" && layout && !deep ? <span {...stylex.props(s.kickOf)}> · {KICKER[layout]()}</span> : null}
        </span>
        <button type="button" onClick={onClose} aria-label={m.tpl_ask_close()} {...stylex.props(s.x)}>×</button>
      </div>
      <p {...stylex.props(s.q)}>{typed?.typed ?? q}</p>
      {typed?.after ? <p {...stylex.props(s.after)}>{m.tpl_ask_follow_up_to({ q: typed.after })}</p> : null}
      <div aria-live="polite">
        {state.status === "asking" ? <Working steps={state.steps} deep={state.deep} />
          : state.status === "checking" ? <HumanCheck sitekey={state.sitekey} onToken={onToken} onFail={() => {}} />
          : state.status === "error" ? <p {...stylex.props(s.msg)}>{state.error}</p>
          : <Done a={state.answer} values={values} layout={layout ?? "figure"} body={body} next={next} onAsk={onAsk} onView={onView}
              onHover={onHover} onPick={onPick} how={how} setHow={(v) => { if (v) onHow?.(); setHow(v); }} report={report} />}
      </div>
      {pool && (state.status === "error" || (state.status === "done" && (state.answer.how.route !== "fallback" || pool.pool < 1))) ? <PoolMeter pool={pool} /> : null}
    </section>
  );
}

function Working({ steps, deep }: { steps: string[]; deep?: boolean }) {
  const shown = steps.length ? steps.slice(-4) : [deep ? m.tpl_ask_working_deep() : m.tpl_ask_working()];
  return (
    <div {...stylex.props(s.wait)}>
      <span {...stylex.props(s.bar)} />
      <ol {...stylex.props(s.live)} aria-label={m.tpl_ask_working_label()}>
        {shown.map((x, i) => <li key={`${steps.length - shown.length + i}`} {...stylex.props(s.liveStep, i === shown.length - 1 && s.liveNow)}>{x}</li>)}
      </ol>
    </div>
  );
}

function Done({ a, values, layout, body, next, onAsk, onView, onHover, onPick, how, setHow, report }: {
  a: AskAnswer & { q: string }; values: Partial<Record<Slot, string>>; layout: Layout; body?: BodyData; next: Next[];
  onAsk: (q: string) => void; onView: (v: NextView) => void; onHover: (id: string | null) => void; onPick: (id: string) => void;
  how: boolean; setHow: (v: boolean) => void; report?: (a: AskAnswer) => ReactNode;
}) {
  let i = 0;
  return (
    <>
      <Enter i={i++}>
        {a.analysis ? <Suspense fallback={<BodySkeleton />}><AnalysisView a={a.analysis} /></Suspense>
          : a.report && report ? <>{a.report.title.toLowerCase() !== a.q.toLowerCase() ? <p {...stylex.props(s.h)}>{a.report.title}</p> : null}{report(a)}</>
          : a.headline ? <p {...stylex.props(s.h)}>{fillHeadline(body?.kind === "podium" ? rankHeadline(a.headline, body.dir) : a.headline, values)}</p> : null}
        {a.message ? <p {...stylex.props(s.msg)}>{a.message}</p> : null}
      </Enter>
      {!a.report && !a.analysis && layout !== "closest" ? <Enter i={i++}>{body ? <Body data={body} onHover={onHover} onPick={onPick} /> : <BodySkeleton />}</Enter> : null}
      {a.assumptions.length ? (
        <Enter i={i++}><ul {...stylex.props(s.notes)} aria-label={m.tpl_ask_assumptions()}>{a.assumptions.map((x) => <li key={x} {...stylex.props(s.note)}>{x}</li>)}</ul></Enter>
      ) : null}
      {next.length ? (
        <Enter i={i++}>
          <ul {...stylex.props(s.ups)} aria-label={m.tpl_ask_next()}>
            {next.map((f) => (
              <li key={f.label}>
                <button type="button" onClick={() => (f.kind === "view" ? onView(f) : onAsk(f.label))} {...stylex.props(s.up)}>
                  <span {...stylex.props(s.upGlyph)} aria-hidden="true">→</span><span>{f.label}</span>
                  {f.kind === "ask" ? <span {...stylex.props(s.upHint)}>{m.tpl_ask_hint()}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </Enter>
      ) : null}
      <Enter i={i++}>
        <button type="button" aria-expanded={how} onClick={() => setHow(!how)} {...stylex.props(s.howBtn)}>
          {a.how.steps?.length ? m.tpl_ask_how_steps({ count: a.how.steps.length, n: a.how.steps.length.toLocaleString(intlLocale()) }) : m.tpl_ask_how()}
        </button>
        {how ? (
          <div {...stylex.props(s.how)}>
            {a.how.steps?.length ? <ol {...stylex.props(s.steps)} aria-label={m.tpl_ask_steps()}>{a.how.steps.map((x, j) => <li key={j} {...stylex.props(s.howP)}>{x}</li>)}</ol> : null}
            <p {...stylex.props(s.howP)}>{m.tpl_ask_how_route({ route: ROUTE[a.how.route]() })}</p>
            <p {...stylex.props(s.howP)}>{a.how.ms.toLocaleString(intlLocale())} ms</p>
            {Object.keys(a.search).length ? <p {...stylex.props(s.howP)}>{m.tpl_ask_view()} <code {...stylex.props(s.code)}>{new URLSearchParams(Object.entries(a.search).filter(([k]) => k !== "q").map(([k, v]) => [k, String(v)])).toString()}</code></p> : null}
          </div>
        ) : null}
      </Enter>
    </>
  );
}

// ── Shared question pool & Turnstile check (ADR 0016) ────────────────────────────────────────────

interface Turnstile {
  render: (el: HTMLElement, o: { sitekey: string; appearance?: string; theme?: string; callback: (t: string) => void; "error-callback"?: () => void }) => string;
  remove: (id: string) => void;
}
let tsScript: Promise<Turnstile> | undefined;
const loadTurnstile = (): Promise<Turnstile> =>
  (tsScript ??= new Promise<Turnstile>((ok, fail) => {
    const el = document.createElement("script");
    el.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    el.async = true;
    el.onload = () => { const ts = (window as { turnstile?: Turnstile }).turnstile; if (ts) ok(ts); else fail(new Error("Turnstile did not load")); };
    el.onerror = () => { tsScript = undefined; fail(new Error("Turnstile did not load")); };
    document.head.appendChild(el);
  }));

const fmtN = (v: number) => v.toLocaleString(intlLocale());
const fmtUsd = (v: number) => `$${Number.isInteger(v) ? v : v.toFixed(2)}`;
const about = (v: number) => (v >= 1000 ? fmtN(Math.round(v / 100) * 100) : fmtN(v));

function PoolMeter({ pool }: { pool: PoolStatus }) {
  if (pool.pool < 1) {
    const x = pool.example;
    return (
      <div {...stylex.props(s.out)}>
        <span {...stylex.props(s.pLabel)}>{m.tpl_ask_all_out()}</span>
        <p {...stylex.props(s.outH)}>{m.tpl_ask_all_out_h()}</p>
        <p {...stylex.props(s.outP)}>{m.tpl_ask_all_out_p()}</p>
        {pool.support ? (
          <>
            <a href={localHref(DONATE_PATH)} {...stylex.props(s.offer)}>
              <span>{m.tpl_ask_chip_in_usd({ usd: fmtUsd(x.usd) })}</span>
              <span {...stylex.props(s.pDim)}>{m.tpl_ask_chip_in_buys({ n: about(x.questions) })}</span>
              <span aria-hidden="true" {...stylex.props(s.pDim)}>→</span>
            </a>
            <p {...stylex.props(s.split)}>
              {m.tpl_ask_chip_in_split({ usd: fmtUsd(x.usd), fee: fmtUsd(x.fee), site: fmtUsd(x.site), pct: Math.round(pool.terms.margin * 100), questions: fmtUsd(x.questionsUsd) })} {m.tpl_ask_chip_in_terms()}
            </p>
          </>
        ) : <p {...stylex.props(s.split)}>{m.tpl_ask_chip_in_off()}</p>}
      </div>
    );
  }
  const max = Math.max(pool.start, pool.pool);
  return (
    <div {...stylex.props(s.meter)}>
      <span {...stylex.props(s.pLabel)}>{m.tpl_ask_pool()}</span>
      <span {...stylex.props(s.pTrack)} role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={pool.pool} aria-label={m.tpl_ask_pool_label()}>
        <span {...stylex.props(s.pFill)} style={{ transform: `scaleX(${Math.min(1, pool.pool / max)})` }} />
      </span>
      <span>{m.tpl_ask_pool_left({ count: pool.pool, n: fmtN(pool.pool) })}</span>
      {pool.support ? <a href={localHref(DONATE_PATH)} {...stylex.props(s.chip)}>{m.tpl_ask_chip_in()}</a> : null}
    </div>
  );
}

function HumanCheck({ sitekey, onToken, onFail }: { sitekey: string; onToken: (token: string) => void; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let id: string | undefined;
    let live = true;
    loadTurnstile().then((ts) => {
      if (!live || !box.current) return;
      id = ts.render(box.current, { sitekey, appearance: "interaction-only", theme: "dark", callback: (tok) => live && onToken(tok), "error-callback": () => { setErr(true); onFail(); } });
    }).catch(() => { setErr(true); onFail(); });
    return () => { live = false; if (id) void loadTurnstile().then((ts) => ts.remove(id!)); };
  }, [sitekey]);
  return <div {...stylex.props(s.check)}><p {...stylex.props(s.outP)}>{err ? m.tpl_ask_check_failed() : m.tpl_ask_check()}</p><div ref={box} /></div>;
}

const slide = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px)" }, to: { opacity: 1, transform: "none" } });
const sweep = stylex.keyframes({ from: { transform: "translateX(-100%)" }, to: { transform: "translateX(250%)" } });
const stepIn = stylex.keyframes({ from: { opacity: 0, transform: "translateY(3px)" }, to: { opacity: 1, transform: "none" } });

const s = stylex.create({
  card: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "14px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, backgroundColor: color.raise, animationName: slide, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  top: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  kick: { fontSize: t.sm, color: color.fg3 },
  kickOf: { color: color.fg2 },
  x: { borderWidth: 0, backgroundColor: "transparent", padding: 0, width: "24px", height: "24px", color: { default: color.fg3, ":hover": color.fg }, fontSize: t.lg, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  q: { margin: "2px 0 8px", fontSize: t.md, color: color.fg2 },
  after: { marginTop: 0, marginBottom: "8px", fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  h: { margin: "0 0 10px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg, fontWeight: t.w500, textWrap: "pretty", fontVariantNumeric: "tabular-nums" },
  msg: { margin: "0 0 10px", fontSize: t.md, lineHeight: t.lhLede, color: color.fg2 },
  wait: { position: "relative", overflow: "hidden", paddingTop: "8px", minHeight: "54px" },
  bar: { position: "absolute", top: 0, left: 0, width: "40%", height: "1px", backgroundColor: color.fg2, animationName: sweep, animationDuration: motion.working, animationIterationCount: "infinite", animationTimingFunction: "linear" },
  live: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "3px" },
  liveStep: { fontSize: t.sm, color: color.fg3, lineHeight: t.lh, animationName: stepIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  liveNow: { color: color.fg2 },
  notes: { listStyle: "none", margin: "0 0 10px", padding: 0, display: "flex", flexWrap: "wrap", columnGap: "14px", rowGap: "2px" },
  note: { fontSize: t.sm, color: color.fg3, "::before": { content: '"· "' } },
  ups: { listStyle: "none", margin: "0 0 8px", padding: 0, display: "grid" },
  up: { display: "grid", gridTemplateColumns: "14px minmax(0,1fr) auto", alignItems: "baseline", gap: "6px", width: "100%", minHeight: size.hit, borderWidth: 0, backgroundColor: "transparent", padding: "4px 0", textAlign: "left", fontSize: t.md, cursor: "pointer", color: { default: color.fg2, ":hover": color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  upGlyph: { color: color.fg3 },
  upHint: { fontSize: t.xs, color: color.fg3 },
  howBtn: { borderWidth: 0, backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: color.fg3, cursor: "pointer", textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg2 } },
  how: { marginTop: "8px", display: "grid", gap: "4px" },
  steps: { margin: 0, paddingLeft: "18px", display: "grid", gap: "3px", color: color.fg3 },
  howP: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: 1.45 },
  code: { fontSize: t.xs, color: color.fg2, overflowWrap: "anywhere" },
  meter: { display: "flex", alignItems: "center", gap: "8px", marginTop: "10px", paddingTop: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  pLabel: { fontSize: t.xs, color: color.fg3, letterSpacing: "0.02em" },
  pTrack: { position: "relative", width: "56px", height: size.hairline, backgroundColor: color.rule2, overflow: "hidden" },
  pFill: { position: "absolute", inset: 0, backgroundColor: color.fg2, transformOrigin: "left center", transitionProperty: "transform", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  chip: { marginLeft: "auto", color: { default: color.fg2, ":hover": color.fg }, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  out: { display: "grid", gap: "6px", marginTop: "10px", paddingTop: "10px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  outH: { margin: 0, fontSize: t.md, color: color.fg, fontWeight: t.w500, textWrap: "pretty" },
  outP: { margin: 0, fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  offer: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", alignItems: "center", gap: "8px", minHeight: size.hit, marginTop: "4px", paddingInline: "10px", paddingBlock: "6px", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: { default: color.edge2, ":hover": color.fg3 }, fontSize: t.md, textDecoration: "none", color: color.fg, backgroundColor: { default: "transparent", ":hover": color.panel }, transitionProperty: "background-color, border-color", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  pDim: { fontSize: t.sm, color: color.fg3 },
  split: { margin: 0, fontSize: t.xs, lineHeight: t.lh, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  check: { display: "grid", gap: "8px", paddingTop: "4px" },
});
