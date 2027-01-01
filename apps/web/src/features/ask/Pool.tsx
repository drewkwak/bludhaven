// The shared question pool, at the foot of an answer (ADR 0016). Normally one quiet line: a
// hairline meter and how many questions are left for everyone. When the pool is empty, the "all
// out" note says what still works and what a contribution buys, with the split shown before paying.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout as size } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import type { PoolStatus } from "../../lib/pool";
import { DONATE_PATH } from "../money/config";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

interface Turnstile {
  render: (el: HTMLElement, o: { sitekey: string; appearance?: string; theme?: string; callback: (t: string) => void; "error-callback"?: () => void }) => string;
  remove: (id: string) => void;
}

let script: Promise<Turnstile> | undefined;

/** Turnstile's script, loaded once and only for a visitor the server asked to check. */
function loadTurnstile(): Promise<Turnstile> {
  return (script ??= new Promise<Turnstile>((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => { const t = (window as { turnstile?: Turnstile }).turnstile; if (t) ok(t); else fail(new Error("Turnstile did not load")); };
    s.onerror = () => { script = undefined; fail(new Error("Turnstile did not load")); };
    document.head.appendChild(s);
  }));
}

const n = (v: number) => v.toLocaleString(intlLocale());
const usd = (v: number) => `$${Number.isInteger(v) ? v : v.toFixed(2)}`;
/** Round a question count the way people say it: 6,832 is "about 6,800". */
const about = (v: number) => (v >= 1000 ? n(Math.round(v / 100) * 100) : n(v));

export function PoolMeter({ pool }: { pool: PoolStatus }) {
  if (pool.pool < 1) return <AllOut pool={pool} />;
  const share = Math.min(1, pool.pool / Math.max(pool.start, pool.pool));
  return (
    <div {...stylex.props(s.meter)}>
      <span {...stylex.props(s.label)}>{m.tpl_ask_pool()}</span>
      <span {...stylex.props(s.track)} role="meter" aria-valuemin={0} aria-valuemax={Math.max(pool.start, pool.pool)} aria-valuenow={pool.pool} aria-label={m.tpl_ask_pool_label()}>
        <span {...stylex.props(s.fill)} style={{ transform: `scaleX(${share})` }} />
      </span>
      <span {...stylex.props(s.count)}>{m.tpl_ask_pool_left({ count: pool.pool, n: n(pool.pool) })}</span>
      {pool.support ? <a href={localHref(DONATE_PATH)} {...stylex.props(s.chip)}>{m.tpl_ask_chip_in()}</a> : null}
    </div>
  );
}

function AllOut({ pool }: { pool: PoolStatus }) {
  const x = pool.example;
  return (
    <div {...stylex.props(s.out)}>
      <span {...stylex.props(s.label)}>{m.tpl_ask_all_out()}</span>
      <p {...stylex.props(s.outH)}>{m.tpl_ask_all_out_h()}</p>
      <p {...stylex.props(s.outP)}>{m.tpl_ask_all_out_p()}</p>
      {pool.support ? (
        <>
          <a href={localHref(DONATE_PATH)} {...stylex.props(s.offer)}>
            <span>{m.tpl_ask_chip_in_usd({ usd: usd(x.usd) })}</span>
            <span {...stylex.props(s.offerOf)}>{m.tpl_ask_chip_in_buys({ n: about(x.questions) })}</span>
            <span aria-hidden="true" {...stylex.props(s.offerGo)}>→</span>
          </a>
          <p {...stylex.props(s.split)}>
            {m.tpl_ask_chip_in_split({ usd: usd(x.usd), fee: usd(x.fee), site: usd(x.site), pct: Math.round(pool.terms.margin * 100), questions: usd(x.questionsUsd) })}{" "}
            {m.tpl_ask_chip_in_terms()}
          </p>
        </>
      ) : <p {...stylex.props(s.split)}>{m.tpl_ask_chip_in_off()}</p>}
    </div>
  );
}

/** Turnstile's widget, shown only when the server asks for a check. Most visitors never see it. */
export function HumanCheck({ sitekey, onToken, onFail }: { sitekey: string; onToken: (token: string) => void; onFail: () => void }) {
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
  return (
    <div {...stylex.props(s.check)}>
      <p {...stylex.props(s.outP)}>{err ? m.tpl_ask_check_failed() : m.tpl_ask_check()}</p>
      <div ref={box} />
    </div>
  );
}

const s = stylex.create({
  meter: { display: "flex", alignItems: "center", gap: "8px", marginTop: "10px", paddingTop: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  label: { fontSize: t.xs, color: color.fg3, letterSpacing: "0.02em" },
  track: { position: "relative", width: "56px", height: size.hairline, backgroundColor: color.rule2, overflow: "hidden" },
  fill: { position: "absolute", inset: 0, backgroundColor: color.fg2, transformOrigin: "left center",
    transitionProperty: "transform", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  count: { color: color.fg3 },
  chip: { marginLeft: "auto", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  out: { display: "grid", gap: "6px", marginTop: "10px", paddingTop: "10px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  outH: { margin: 0, fontSize: t.md, color: color.fg, fontWeight: t.w500, textWrap: "pretty" },
  outP: { margin: 0, fontSize: t.sm, lineHeight: t.lh, color: color.fg2, textWrap: "pretty" },
  offer: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", alignItems: "center", gap: "8px", minHeight: size.hit, marginTop: "4px",
    paddingInline: "10px", paddingBlock: "6px", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: { default: color.edge2, [media.hover]: { default: color.edge2, ":hover": color.fg3 } },
    fontSize: t.md, textDecoration: "none", color: color.fg, backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.panel } },
    transitionProperty: "background-color, border-color, scale", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  offerOf: { fontSize: t.sm, color: color.fg3 },
  offerGo: { color: color.fg3 },
  split: { margin: 0, fontSize: t.xs, lineHeight: t.lh, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  check: { display: "grid", gap: "8px", paddingTop: "4px" },
});
