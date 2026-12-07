// The "searching for" picker at the start of the search box. Auto, the default, lets the search
// decide what the words are; picking a kind (an address, a neighborhood, a landlord, a business or a
// question) looks for that kind only, for the next search. The box stays the one box.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { SearchAs } from "./route";
import { m } from "../../paraglide/messages.js";
import { drop, dropAt } from "./drop";

export const SEARCH_AS_MENU = "bh-search-as";

/** Each kind's name and the example under it, in the page's language. */
export const KINDS: { as: SearchAs; name: () => string; sub: () => string }[] = [
  { as: "auto", name: m.search_as_auto, sub: m.search_as_auto_sub },
  { as: "address", name: m.search_as_address, sub: m.search_as_address_sub },
  { as: "place", name: m.search_as_place, sub: m.search_as_place_sub },
  { as: "landlord", name: m.search_as_landlord, sub: m.search_as_landlord_sub },
  { as: "business", name: m.search_as_business, sub: m.search_as_business_sub },
  { as: "question", name: m.search_as_question, sub: m.search_as_question_sub },
];

export const kindName = (as: SearchAs) => KINDS.find((k) => k.as === as)?.name() ?? m.search_as_auto();

/** Opens the picker from elsewhere (a list's "search as something else"). */
export const OPEN_AS_EVENT = "bh-search-as-open";

export function SearchAsPicker({
  as,
  onPick,
  input,
}: {
  as: SearchAs;
  onPick: (as: SearchAs) => void;
  input: HTMLInputElement | null;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Opened from the list under this box only: the home box and the header's box each have a picker.
    const show = (e: Event) => {
      if (e instanceof CustomEvent && e.detail !== input) return;
      setAt(KINDS.findIndex((k) => k.as === as));
      setOpen(true);
    };
    addEventListener(OPEN_AS_EVENT, show);
    return () => removeEventListener(OPEN_AS_EVENT, show);
  }, [as, input]);
  useEffect(() => {
    if (!open) return;
    menu.current?.focus();
    const away = (e: PointerEvent) => {
      const n = e.target instanceof Node ? e.target : null;
      if (n && (menu.current?.contains(n) || btn.current?.contains(n))) return;
      setOpen(false);
    };
    addEventListener("pointerdown", away, true);
    return () => removeEventListener("pointerdown", away, true);
  }, [open]);
  const choose = (k: SearchAs) => {
    onPick(k);
    setOpen(false);
    (input ?? btn.current?.parentElement?.querySelector("input"))?.focus();
  };
  const picked = as !== "auto";
  // The box's own field, found beside the pill when the box hadn't drawn it yet on the first render.
  const field = input ?? btn.current?.parentElement?.querySelector("input") ?? null;
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? SEARCH_AS_MENU : undefined}
        aria-label={m.search_as_label({ kind: kindName(as) })}
        onClick={() => {
          setAt(KINDS.findIndex((k) => k.as === as));
          setOpen((o) => !o);
        }}
        {...stylex.props(s.pill, picked && s.picked)}
      >
        {picked ? null : <span aria-hidden="true" {...stylex.props(s.dot)} />}
        <span {...stylex.props(!picked && s.autoName)}>{kindName(as)}</span>
        <svg aria-hidden="true" viewBox="0 0 10 10" {...stylex.props(s.caret)}>
          <path d="M2.5 4l2.5 2.5L7.5 4" />
        </svg>
      </button>
      {open && field ? (
        <KindMenu
          as={as}
          at={at}
          setAt={setAt}
          input={field}
          menu={menu}
          choose={choose}
          close={() => {
            setOpen(false);
            btn.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

/** The kinds to pick from, in a list under the start of the box; the arrows move, Enter picks. */
function KindMenu({
  as,
  at,
  setAt,
  input,
  menu,
  choose,
  close,
}: {
  as: SearchAs;
  at: number;
  setAt: (f: (i: number) => number) => void;
  input: HTMLInputElement;
  menu: React.RefObject<HTMLUListElement | null>;
  choose: (as: SearchAs) => void;
  close: () => void;
}) {
  const onKey = (e: React.KeyboardEvent) => {
    const step = STEP[e.key] ?? 0;
    if (step) {
      e.preventDefault();
      return setAt((i) => (i + step + KINDS.length) % KINDS.length);
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const k = KINDS[at];
      if (k) choose(k.as);
    } else if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      close();
    }
  };
  return createPortal(
    <ul
      ref={menu}
      id={SEARCH_AS_MENU}
      role="listbox"
      tabIndex={-1}
      aria-label={m.search_as_label({ kind: kindName(as) })}
      aria-activedescendant={`${SEARCH_AS_MENU}-${at}`}
      style={dropAt(input, layout.rail)}
      {...stylex.props(drop.box, s.menu)}
      onKeyDown={onKey}
    >
      {KINDS.map((k, i) => (
        <li
          key={k.as}
          id={`${SEARCH_AS_MENU}-${i}`}
          role="option"
          aria-selected={k.as === as}
          onMouseDown={(e) => {
            e.preventDefault();
            choose(k.as);
          }}
          onMouseEnter={() => setAt(() => i)}
          {...stylex.props(drop.row, s.row, i === at && drop.on, i === 0 && s.first)}
        >
          <span {...stylex.props(s.name)}>{k.name()}</span>
          <span {...stylex.props(s.sub)}>{k.sub()}</span>
        </li>
      ))}
    </ul>,
    document.body,
  );
}

const s = stylex.create({
  pill: {
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    flexShrink: 0,
    height: { default: layout.hit, [media.phone]: layout.rowCompact },
    paddingInline: { default: space.s2, [media.phone]: space.s1 },
    borderRadius: shape.round,
    cornerShape: "round",
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge,
    backgroundColor: { default: color.raise, ":hover": color.select },
    color: color.fg2,
    font: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // On a phone, Auto is its dot and caret only, so the box keeps its typing width; a kind picked
  // keeps its name, since the box no longer reads text the usual way. The button's label names it.
  autoName: { display: { default: null, [media.phone]: "none" } },
  // A kind picked: the pill stands out from the quiet Auto one, so the box plainly isn't on Auto.
  picked: { color: color.fg, borderColor: color.rule2, backgroundColor: color.select },
  dot: { width: space.s1, height: space.s1, borderRadius: shape.round, backgroundColor: color.fg3 },
  caret: { width: space.s2, height: space.s2, fill: "none", stroke: "currentColor", strokeWidth: 1.5, opacity: 0.7 },
  // As wide as its rows, under the start of the box.
  menu: {
    width: { default: "max-content", [media.phone]: `calc(100vw - 2 * ${space.s2})` },
    minWidth: layout.rail,
    outline: "none",
  },
  row: { justifyContent: "space-between", gap: space.s6 },
  first: { marginBottom: space.s1, boxShadow: `0 ${layout.hairline} 0 ${color.edge}` },
  name: { color: color.fg, fontWeight: t.w500 },
  sub: { fontSize: t.sm, color: color.fg3 },
});
