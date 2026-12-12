// Lazy map overlays (loaded on demand): license-plate reader Cameras and business/record Pins.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { streetLine } from "@bludhaven/map/streets";
import { compass, osmUrl, type CameraView } from "../../lib/cameras";
import type { PinView } from "../../lib/kinds";
import { MapCard } from "../shell/MapCard";
import { intlLocale, localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const fmt = (x: number) => x.toLocaleString(intlLocale());

export function Cameras({ v, cam, focus = [], onClose, onStreet }: {
  v: CameraView; cam: { i: number; x: number; y: number; streets?: string[] } | null;
  focus?: readonly number[]; onClose: () => void; onStreet: (i: number) => void;
}) {
  const [open, setOpen] = useState(true);
  const total = v.set.cameras.length;
  const lit = focus.length ? v.set.cameras.filter((x) => focus.includes(x[4])).length : 0;
  const row = cam ? v.set.cameras[cam.i] : undefined;
  const maker = row ? (v.set.makers[row[4]] ?? "Not recorded") : "";
  const streets = cam?.streets ?? [];
  return (
    <>
      <aside aria-label={m.app_alpr_title()} {...stylex.props(c.key)}>
        <div {...stylex.props(c.headRow)}>
          <span {...stylex.props(c.head, c.nowrap)}>{m.app_alpr_title()}</span>
          <span {...stylex.props(c.n)} title={m.app_alpr_count_title()}>{fmt(total)}</span>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(c.btn, c.fold)}>{open ? m.app_hide() : m.app_show()}</button>
        </div>
        {focus.length ? <p {...stylex.props(c.note, c.lit)}>{m.app_alpr_lit({ lit: fmt(lit), maker: focus.map((i) => v.set.makers[i]).join(", "), rest: fmt(total - lit) })}</p> : null}
        {open ? (
          <>
            <ul {...stylex.props(c.ops)}>
              {v.set.operators.map((o, i) => v.byOperator[i] ? (
                <li key={o} {...stylex.props(c.op)}>
                  <i aria-hidden="true" {...stylex.props(c.dot)} style={{ backgroundColor: v.colors[i] }} />
                  {o}
                  <span {...stylex.props(c.n)}>{fmt(v.byOperator[i])}</span>
                </li>
              ) : null)}
            </ul>
            <p {...stylex.props(c.note)}>{m.app_alpr_note()}</p>
            <p {...stylex.props(c.note)}>
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(c.a)}>{v.set.attribution}</a>, {m.app_alpr_licence({ licence: v.set.licence, date: v.set.as_of.openstreetmap })}
            </p>
          </>
        ) : (
          <p {...stylex.props(c.note)}>
            {m.app_alpr_not_complete()} · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" {...stylex.props(c.a)}>{v.set.attribution}</a>
          </p>
        )}
      </aside>
      {cam && row ? (
        <MapCard label={m.app_alpr_one()} onClose={onClose} head={<span {...stylex.props(c.head)}>{m.app_alpr_one()}</span>}>
          {streets.length > 1 ? <div {...stylex.props(c.line, c.where)}>{streetLine(streets)}</div> : (
            <button type="button" onClick={() => onStreet(cam.i)} {...stylex.props(c.line, c.a, c.streetBtn)}>
              {streets.length ? `${streetLine(streets)} · ` : ""}{m.app_alpr_zoom()}
            </button>
          )}
          <div {...stylex.props(c.line)}>
            <i aria-hidden="true" {...stylex.props(c.dot)} style={{ backgroundColor: v.colors[row[3]] }} />
            {v.set.operators[row[3]] === "Not recorded" ? m.app_alpr_run_by_unknown() : m.app_alpr_run_by({ operator: v.set.operators[row[3]] ?? "" })}
          </div>
          <div {...stylex.props(c.line)}>{maker === "Not recorded" || maker === "unknown" ? m.app_alpr_made_by_unknown() : m.app_alpr_made_by({ maker })}</div>
          <div {...stylex.props(c.line)}>{row[2] == null ? m.app_alpr_faces_unknown() : m.app_alpr_faces({ dir: compass(row[2]), deg: row[2] })}</div>
          {row[6] ? <div {...stylex.props(c.line)}>{m.app_alpr_edited({ date: row[6] })}</div> : null}
          <a href={localHref(osmUrl(row[5]))} target="_blank" rel="noreferrer" {...stylex.props(c.line, c.a, c.link)}>{m.app_alpr_fix()}</a>
          <div {...stylex.props(c.note)}>{v.set.attribution} · {m.app_alpr_community()}</div>
        </MapCard>
      ) : null}
    </>
  );
}

export function Pins({ v, pin, shade, onShade, onClose }: {
  v: PinView; pin: { i: number; x: number; y: number } | null; shade: boolean; onShade?: (on: boolean) => void; onClose: () => void;
}) {
  const card = pin ? v.card(pin.i) : undefined;
  const [open, setOpen] = useState(() => typeof matchMedia !== "function" || !matchMedia("(max-width: 899.98px)").matches);
  return (
    <>
      <aside aria-label={v.label} {...stylex.props(c.key)}>
        <div {...stylex.props(c.headRow)}>
          <span {...stylex.props(c.head)}>{v.label}</span>
          <span {...stylex.props(c.n)}>{fmt(v.n)} {v.where}</span>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} {...stylex.props(c.btn, c.fold)}>{open ? m.app_hide() : m.app_show()}</button>
        </div>
        {open ? (
          <>
            {v.legend.map((l) => (
              <p key={l.label} {...stylex.props(c.line)}>
                <i aria-hidden="true" {...stylex.props(c.dot, l.on ? c.on : c.off)} /> {l.label} <span {...stylex.props(c.n)}>{fmt(l.n)}</span>
              </p>
            ))}
            {v.gap ? <p {...stylex.props(c.noteLg)}>{v.gap}</p> : null}
            {onShade ? (
              <label {...stylex.props(c.line, c.toggle)}>
                <input type="checkbox" checked={shade} onChange={(e) => onShade(e.target.checked)} /> {m.app_pins_shade()}
              </label>
            ) : null}
            <p {...stylex.props(c.noteLg)}>{v.note}</p>
          </>
        ) : null}
      </aside>
      {pin && card ? (
        <MapCard label={card.title} onClose={onClose} head={<span {...stylex.props(c.head)}>{card.title}</span>}>
          {card.lines.map((l) => <div key={l} {...stylex.props(c.line)}>{l}</div>)}
          {card.dot ? <div {...stylex.props(c.line)}><i aria-hidden="true" {...stylex.props(c.dot, card.dot.on ? c.on : c.off)} />{card.dot.label}</div> : null}
          {card.link ? <a href={localHref(card.link.href)} {...stylex.props(c.line, c.a, c.link)}>{card.link.label}</a> : null}
        </MapCard>
      ) : null}
    </>
  );
}

const c = stylex.create({
  head: { fontWeight: t.w500, color: color.fg },
  headRow: { display: "flex", alignItems: "baseline" },
  nowrap: { whiteSpace: "nowrap" },
  where: { color: color.fg },
  streetBtn: { display: "block", padding: 0, borderStyle: "none", backgroundColor: "transparent", font: "inherit", cursor: "pointer", textAlign: "start" },
  fold: { marginInlineStart: "10px" },
  lit: { color: color.fg2 },
  btn: { backgroundColor: "transparent", borderWidth: 0, borderStyle: "none", padding: 0, color: color.fg3, fontSize: t.sm, cursor: "pointer", textDecoration: { default: "none", ":hover": "underline" }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  line: { fontSize: t.sm, color: color.fg2, margin: "2px 0 0", display: "flex", alignItems: "center", fontVariantNumeric: "tabular-nums" },
  toggle: { marginTop: "6px", gap: "6px", cursor: "pointer" },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  link: { display: "inline-block", marginTop: "6px" },
  n: { marginInlineStart: "auto", paddingInlineStart: "8px", color: color.fg3, fontWeight: t.w400, fontVariantNumeric: "tabular-nums" },
  note: { margin: "4px 0 0", fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  noteLg: { margin: "6px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  dot: { display: "inline-block", width: "8px", height: "8px", borderRadius: "50%", cornerShape: "round", flexShrink: 0, marginInlineEnd: "6px" },
  on: { backgroundColor: color.ice },
  off: { backgroundColor: color.fg3 },
  ops: { listStyle: "none", margin: "6px 0", padding: 0, display: "grid", rowGap: "2px", color: color.fg2 },
  op: { display: "flex", alignItems: "center", gap: "6px" },
  key: { position: "absolute", zIndex: 4, left: "12px", bottom: { default: `calc(${layout.strip} + 12px)`, [media.phone]: `calc(${layout.stripTouch} + 12px)` }, maxWidth: "290px", backgroundColor: color.panel, borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, paddingBlock: "8px", paddingInline: "10px", fontSize: t.sm },
});
