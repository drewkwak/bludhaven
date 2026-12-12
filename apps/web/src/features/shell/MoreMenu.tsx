// The ⋯ disclosure menu at the end of the map's top bar.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { part } from "@bludhaven/ui";
import { useThemeSwitch } from "../../lib/theme";
import { getLocale, INDEXED, localHref, localPath, NATIVE_NAME } from "../../lib/i18n";
import { deLocalizeHref } from "../../paraglide/runtime.js";
import { m } from "../../paraglide/messages.js";
import { useEscape } from "./useEscape";
import { ContactLink } from "./DocPage";
import { DONATE_PATH, donateTitle } from "../money/config";

export function MoreMenu({ donate = false, note }: { donate?: boolean; note?: ReactNode }) {
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { scheme, flip } = useThemeSwitch();
  const here = useRouterState({ select: (x) => x.location.href });
  const now = getLocale();
  const path = deLocalizeHref(here);
  const close = (focus = false) => { setOpen(null); if (focus) btn.current?.focus(); };
  useEscape(!!open, () => close(true));
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(null); };
    const shut = () => setOpen(null);
    document.addEventListener("pointerdown", away, true);
    addEventListener("resize", shut);
    return () => { document.removeEventListener("pointerdown", away, true); removeEventListener("resize", shut); };
  }, [open]);

  return (
    <div ref={box} {...stylex.props(s.box)}>
      <button ref={btn} type="button" aria-expanded={!!open} aria-controls={id} aria-label={m.shell_more()} title={m.shell_more()}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setOpen((o) => (o ? null : { top: r.bottom, right: document.documentElement.clientWidth - r.right }));
        }}
        {...stylex.props(part.btn, part.raised, s.square, open && part.on)}>
        <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.dots)}>
          <circle cx="3.5" cy="8" r="1.3" /><circle cx="8" cy="8" r="1.3" /><circle cx="12.5" cy="8" r="1.3" />
        </svg>
      </button>
      {open ? (
        <div id={id} {...stylex.props(s.list, s.at(open.top, open.right))}>
          {donate ? <a href={localHref(DONATE_PATH)} title={donateTitle()} onClick={() => close()} {...stylex.props(s.row, s.phoneOnly)}>{m.money_donate()}</a> : null}
          {INDEXED.filter((l) => l !== now).map((l) => (
            <a key={l} href={localPath(path, l)} hrefLang={l} lang={l} rel="alternate" {...stylex.props(s.row)}>{NATIVE_NAME[l]}</a>
          ))}
          <button type="button" onClick={() => (flip(), close(true))} {...stylex.props(s.row)}>
            {scheme === "dark" ? m.shell_light_mode() : m.shell_dark_mode()}
          </button>
          <a href={localHref(`/suggest?page=${encodeURIComponent(path)}`)} onClick={() => close()} {...stylex.props(s.row)}>{m.suggest_menu()}</a>
          <ContactLink title={m.contact_for()} onClick={() => close()} {...stylex.props(s.row)} />
          <a href={localHref("/privacy")} onClick={() => close()} {...stylex.props(s.row)}>{m.search_privacy()}</a>
          {note ? <p {...stylex.props(s.note)}>{note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

const pop = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px)" }, to: { opacity: 1, transform: "none" } });

const s = stylex.create({
  box: { position: "relative", flexShrink: 0 },
  square: { paddingInline: 0, width: "32px", height: "32px", minHeight: "32px", color: { default: color.fg2, ":hover": color.fg } },
  dots: { width: "16px", height: "16px", fill: "currentColor" },
  list: { position: "fixed", zIndex: 60, display: "flex", flexDirection: "column", minWidth: "176px", padding: "6px", gap: "2px", boxSizing: "border-box", backgroundColor: color.panel, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.radiusMd, boxShadow: depth.float, whiteSpace: "nowrap", animationName: pop, animationDuration: motion.press, animationTimingFunction: motion.easeOut },
  row: { appearance: "none", display: "flex", alignItems: "center", minHeight: { default: "36px", [media.noHover]: layout.touch }, paddingInline: "10px", borderWidth: 0, borderRadius: shape.radius, backgroundColor: { default: "transparent", ":hover": color.select }, color: color.fg, fontFamily: "inherit", fontSize: t.sm, fontWeight: t.w500, textAlign: "start", textDecoration: "none", cursor: "pointer", outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` }, outlineOffset: "-1px" },
  at: (top: number, right: number) => ({ top: `calc(${top}px + ${shape.gutter})`, right: `${right}px` }),
  phoneOnly: { display: { default: "none", [media.phone]: "flex" } },
  note: { margin: 0, paddingInline: "10px", paddingBlock: "6px 4px", fontSize: t.sm, color: color.fg3 },
});
