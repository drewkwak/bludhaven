// What the search reads the words as, shown in the box itself. The box starts clean; once there is
// text, a tag at its end names the reading (an address, a neighborhood, a landlord, a business or a
// question). The other readings sit one tap away: in a row at the top of the list under the box, or
// under the tag when no list is open. Picking one searches for that kind only; the box stays one box.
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
import { drop, dropAt, useDropTrack } from "./drop";
import { KindIcon, type IconKind } from "./KindIcon";
import { useReading, useSearchAs } from "../../lib/searchAs";

/** Each kind's name, icon and an example, in the page's language. */
type Kind = { as: SearchAs; icon: IconKind; name: () => string; sub: () => string };
const AUTO: Kind = { as: "auto", icon: "auto", name: m.search_as_auto, sub: m.search_as_auto_sub };
export const KINDS: Kind[] = [
  AUTO,
  { as: "address", icon: "address", name: m.search_as_address, sub: m.search_as_address_sub },
  { as: "place", icon: "place", name: m.search_as_place, sub: m.search_as_place_sub },
  { as: "landlord", icon: "landlord", name: m.search_as_landlord, sub: m.search_as_landlord_sub },
  { as: "business", icon: "shop", name: m.search_as_business, sub: m.search_as_business_sub },
  { as: "question", icon: "ask", name: m.search_as_question, sub: m.search_as_question_sub },
];

const kindOf = (as: SearchAs) => KINDS.find((k) => k.as === as) ?? AUTO;
export const kindName = (as: SearchAs) => kindOf(as).name();

/** The tag at the end of a box with text: what the words read as, or the kind the reader picked. */
export function ReadTag({ text, input }: { text: string; input: HTMLInputElement | null }) {
  const [as, setAs] = useSearchAs();
  const reading = useReading();
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useDropTrack(open);
  const picked = as !== "auto";
  // The kind picked; else, once there is text, what it reads as ("anything" when nothing more is known).
  let shown: SearchAs | null = null;
  if (picked) shown = as;
  else if (text.trim()) shown = reading ?? "auto";
  useEffect(() => {
    if (!shown) setOpen(false);
  }, [shown]);
  useAwayClose(open, () => setOpen(false), btn);
  if (!shown) return null;
  const k = kindOf(shown);
  return (
    <>
      <span {...stylex.props(s.tag, picked && s.tagPicked)}>
        <button
          ref={btn}
          type="button"
          aria-expanded={open}
          aria-label={m.search_as_label({ kind: k.name() })}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            // The list under the box already shows the other readings: the tag points there instead.
            if (document.getElementById(READ_ROW_ID)) return input?.focus();
            setOpen((o) => !o);
          }}
          {...stylex.props(s.tagBtn)}
        >
          <KindIcon kind={k.icon} />
          <span>{k.name()}</span>
        </button>
        {picked ? (
          <TagClear
            onClear={() => {
              setAs("auto");
              input?.focus();
            }}
          />
        ) : null}
      </span>
      {open && input && !document.getElementById(READ_ROW_ID)
        ? createPortal(
            <div
              {...{ [PANE]: "" }}
              {...stylex.props(drop.box, s.pane)}
              style={dropAt(input, layout.rail)}
              onMouseDown={(e) => e.preventDefault()}
            >
              <ReadAsRow input={input} onPicked={() => setOpen(false)} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** Closes an open pane on a press outside it and its button, or on Escape. */
function useAwayClose(open: boolean, close: () => void, btn: React.RefObject<HTMLButtonElement | null>) {
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const n = e.target instanceof Node ? e.target : null;
      if (n && (btn.current?.contains(n) || (n instanceof Element && n.closest(`[${PANE}]`)))) return;
      shut.current();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") shut.current();
    };
    addEventListener("pointerdown", away, true);
    addEventListener("keydown", esc, true);
    return () => {
      removeEventListener("pointerdown", away, true);
      removeEventListener("keydown", esc, true);
    };
  }, [open, btn]);
}

/** The × on a picked kind's tag: back to Anything. */
function TagClear({ onClear }: { onClear: () => void }) {
  return (
    <button
      type="button"
      aria-label={m.search_as_back()}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClear}
      {...stylex.props(s.clear)}
    >
      <svg aria-hidden="true" viewBox="0 0 10 10" {...stylex.props(s.x)}>
        <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
      </svg>
    </button>
  );
}

const PANE = "data-read-as";
const READ_ROW_ID = "bh-read-as";

/**
 * "Or read it as" and the other kinds, each a tap away; at the top of a list under the box. A list
 * names the kinds its words could be (`kinds`: the ones it has rows for, and a question), so the row
 * offers only readings that find something.
 */
export function ReadAsRow({
  input,
  onPicked,
  kinds,
}: {
  input: HTMLInputElement | null;
  onPicked?: () => void;
  kinds?: SearchAs[];
}) {
  const [as, setAs] = useSearchAs();
  const reading = useReading();
  const now: SearchAs = as !== "auto" ? as : (reading ?? "auto");
  // Anything (Auto) is offered only to go back to it; the reading itself is the tag, not a choice here.
  const others = KINDS.filter(
    (k) => k.as !== now && (k.as === "auto" ? as !== "auto" : !kinds || kinds.includes(k.as)),
  );
  return (
    <div id={READ_ROW_ID} role="group" aria-label={m.search_as_or()} {...stylex.props(s.row)}>
      <span {...stylex.props(s.or)}>{m.search_as_or()}</span>
      {others.map((k) => (
        <button
          key={k.as}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setAs(k.as);
            onPicked?.();
            input?.focus();
          }}
          {...stylex.props(s.chip)}
        >
          <KindIcon kind={k.icon} />
          {k.name()}
        </button>
      ))}
    </div>
  );
}

const s = stylex.create({
  // Quiet, in the box's own line: it names a reading, it is not a second field.
  tag: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    height: layout.rowCompact,
    borderRadius: shape.round,
    cornerShape: "round",
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: color.raise,
    color: color.fg2,
    overflow: "hidden",
  },
  // Picked by the reader: it stands out, since the box no longer reads text the usual way.
  tagPicked: { color: color.fg, borderColor: color.rule2, backgroundColor: color.select },
  tagBtn: {
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    height: "100%",
    paddingInline: space.s2,
    borderWidth: 0,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.select } },
    color: "inherit",
    font: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  clear: {
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    paddingInlineStart: space.s0,
    paddingInlineEnd: space.s2,
    borderWidth: 0,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.select } },
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  x: {
    width: space.s2,
    height: space.s2,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round",
  },
  pane: {
    width: { default: "max-content", [media.phone]: `calc(100vw - 2 * ${space.s2})` },
    maxWidth: `calc(100vw - 2 * ${space.s2})`,
  },
  row: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space.s1,
    paddingInline: space.s1,
    paddingBlock: space.s1,
  },
  or: { fontSize: t.sm, color: color.fg3, marginInlineEnd: space.s1 },
  chip: {
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    height: layout.rowCompact,
    paddingInline: space.s2,
    borderRadius: shape.round,
    cornerShape: "round",
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.select } },
    color: color.fg2,
    font: "inherit",
    fontSize: t.sm,
    whiteSpace: "nowrap",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
});
