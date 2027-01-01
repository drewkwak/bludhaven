// The ⋯ button at the end of the map's top bar, and the short list it opens: the page in another
// language, light or dark mode, suggestions, the contact address, the privacy page, and on a phone the donate page. The bar itself keeps
// only what people use often (search, Donate, Share), so it never crowds the search box.
//
// A disclosure, not an ARIA menu: the button says whether the list is open, the list holds plain links
// and one button, and Tab walks them in order. Escape (useEscape), a press outside or a pick closes it.
import * as stylex from "@stylexjs/stylex";
import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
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
import { remember } from "../../lib/langOffer";
import { deLocalizeHref } from "../../paraglide/runtime.js";
import { m } from "../../paraglide/messages.js";
import { useEscape } from "./useEscape";
import { ContactLink } from "./Contact";
import { DONATE_PATH, donateTitle } from "../money/config";

const dots = () => (
  <svg aria-hidden="true" viewBox="0 0 16 16" {...stylex.props(s.dots)}>
    <circle cx="3.5" cy="8" r="1.3" />
    <circle cx="8" cy="8" r="1.3" />
    <circle cx="12.5" cy="8" r="1.3" />
  </svg>
);

/** `donate`: the donate link, for a bar too narrow to show it. `note`: a muted last line (the data date). */
export function MoreMenu({ donate = false, note }: { donate?: boolean; note?: ReactNode }) {
  // Where the list sits: fixed under the button, so a top bar that clips its overflow can't cut it off.
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { scheme, flip } = useThemeSwitch();
  const here = useRouterState({ select: (x) => x.location.href });
  const now = getLocale();
  const path = deLocalizeHref(here);
  const close = (focus = false) => {
    setOpen(null);
    if (focus) btn.current?.focus();
  };
  useEscape(!!open, () => close(true));
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(null);
    };
    const shut = () => setOpen(null);
    document.addEventListener("pointerdown", away, true);
    addEventListener("resize", shut);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      removeEventListener("resize", shut);
    };
  }, [open]);
  return (
    <div ref={box} {...stylex.props(s.box)}>
      <button
        ref={btn}
        type="button"
        aria-expanded={!!open}
        aria-controls={id}
        aria-label={m.shell_more()}
        title={m.shell_more()}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setOpen((o) => (o ? null : { top: r.bottom, right: document.documentElement.clientWidth - r.right }));
        }}
        {...stylex.props(part.btn, part.raised, s.square, open && part.on)}
      >
        {dots()}
      </button>
      {open ? (
        <div id={id} {...stylex.props(s.list, s.at(open.top, open.right))}>
          {donate ? (
            <a
              href={localHref(DONATE_PATH)}
              title={donateTitle()}
              onClick={() => close()}
              {...stylex.props(s.row, s.phoneOnly)}
            >
              {m.money_donate()}
            </a>
          ) : null}
          {INDEXED.filter((l) => l !== now).map((l) => (
            <a key={l} href={localPath(path, l)} hrefLang={l} lang={l} rel="alternate" onClick={() => remember(l)} {...stylex.props(s.row)}>
              {NATIVE_NAME[l]}
            </a>
          ))}
          <button type="button" onClick={() => (flip(), close(true))} {...stylex.props(s.row)}>
            {scheme === "dark" ? m.shell_light_mode() : m.shell_dark_mode()}
          </button>
          <a href={localHref(`/suggest?page=${encodeURIComponent(path)}`)} onClick={() => close()} {...stylex.props(s.row)}>
            {m.suggest_menu()}
          </a>
          <ContactLink title={m.contact_for()} onClick={() => close()} {...stylex.props(s.row)} />
          <a href={localHref("/privacy")} onClick={() => close()} {...stylex.props(s.row)}>
            {m.search_privacy()}
          </a>
          <a href={localHref("/accessibility")} onClick={() => close()} {...stylex.props(s.row)}>
            {m.a11y_title()}
          </a>
          {note ? <p {...stylex.props(s.note)}>{note}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  box: { position: "relative", flexShrink: 0 },
  // A circle the height of a desktop button, like the theme switch it replaces.
  square: {
    paddingInline: 0,
    width: "32px",
    height: "32px",
    minHeight: "32px",
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
  },
  dots: { width: "16px", height: "16px", fill: "currentColor" },
  // A small pane under the button, its right edge on the button's (s.at).
  list: {
    position: "fixed",
    zIndex: 60,
    display: "flex",
    flexDirection: "column",
    minWidth: "176px",
    padding: "6px",
    gap: "2px",
    boxSizing: "border-box",
    backgroundColor: color.panel,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    borderRadius: shape.radiusMd,
    boxShadow: depth.float,
    whiteSpace: "nowrap",
    animationName: stylex.keyframes({
      from: { opacity: 0, transform: `translateY(calc(-1 * ${motion.nudge}))` },
      to: { opacity: 1, transform: "none" },
    }),
    animationDuration: motion.press,
    animationTimingFunction: motion.easeOut,
  },
  // One row: a link or a button, the same look, wider than its words on each side.
  row: {
    appearance: "none",
    display: "flex",
    alignItems: "center",
    minHeight: { default: "36px", [media.noHover]: layout.touch },
    paddingInline: "10px",
    borderWidth: 0,
    borderRadius: shape.radius,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.select } },
    color: color.fg,
    fontFamily: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    textAlign: "start",
    textDecoration: "none",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `${shape.focus} solid ${color.ice}` },
    outlineOffset: "-1px",
  },
  at: (top: number, right: number) => ({ top: `calc(${top}px + ${shape.gutter})`, right: `${right}px` }),
  phoneOnly: { display: { default: "none", [media.phone]: "flex" } },
  note: { margin: 0, paddingInline: "10px", paddingBlock: "6px 4px", fontSize: t.sm, color: color.fg3 },
});
