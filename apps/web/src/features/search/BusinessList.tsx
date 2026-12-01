// Businesses whose name matches what is typed (ADR 0024), under the command line. Everything lives
// in this lazy chunk (the search, the list and its keys), so the first view carries none of it. Each
// row says what opens: the restaurant's grade or the DCWP category.
//
// The keys are read on the input itself, before the command line's own handler: while the list is
// open, ↑ ↓ choose a row, Enter opens it and Escape closes the list. The best row is chosen at once
// when every word typed is in its name ("greenberg's bagels") and the words are no building's name;
// otherwise Enter still asks the question.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DatasetManifest } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { businessTitle, searchBusinesses, tagText, type BusinessHit } from "../../lib/businessSearch";
import type { PlaceTyped } from "../../lib/placeTyped";

export const BUSINESS_LIST_ID = "bh-business-list";

export interface BusinessFiles {
  manifest: () => Promise<DatasetManifest | undefined>;
  read: <T>(path: string) => Promise<T>;
}

// Names files read while typing, kept so Enter doesn't read them again.
const read = new Map<string, Promise<unknown>>();
const cached =
  (files: BusinessFiles) =>
  <T,>(path: string) => {
    if (!read.has(path))
      read.set(
        path,
        files.read<T>(path).catch(() => []),
      );
    return read.get(path) as Promise<T>;
  };

/**
 * The business Enter opens without a pick: the best match, when every word typed is in its name.
 * It gets a second at most, so a slow or missing names file never holds up the question.
 */
/**
 * The business a question names (QA-41): its id when it is one location, or, for a chain named in
 * full ("is joe's pizza clean"), a line asking which one, so the question doesn't fall through to a
 * citywide map. Null when no business is named, or the names don't load within a second.
 */
/** Text that reads as a question, not a name typed to find. */
const QUESTION = /^\s*(is|are|was|were|does|do|did|can|could|should|would|will|how|what|whats|what's|where|when|why|who|which|any|tell me|show me)\b/i;

/**
 * `understood`: the map already answers the text as a measure ("311 complaints", "noise complaints"),
 * so only a business named in full, with no words of its name left over, takes it from the map. "311"
 * alone is not a name for 311 Parking Corp. (QA-212).
 */
export async function nameMatch(q: string, files: BusinessFiles, understood = false): Promise<{ id: string } | { which: string } | null> {
  const top = searchBusinesses(q, files.manifest, cached(files), 1).then((h) => {
    const b = h[0];
    if (!b) return null;
    // A question ("is it noisy", "where can I eat") opens a business only by its whole name, so a
    // word of the question that starts a name is not a pick (QA-193).
    if ((QUESTION.test(q) || understood) && b.rest > 0) return null;
    if (b.whole) return { id: b.id };
    // "Which location?" only when the name is typed in full: "help" is no pick of "Help Desk Inc" (QA-326).
    return b.named && b.rest === 0 && b.branches > 1
      ? { which: `${businessTitle(b.name)} has ${b.branches} locations. Pick one from the list, or add a street or borough.` }
      : null;
  });
  return Promise.race([top, new Promise<null>((done) => setTimeout(() => done(null), 2000))]);
}

export function BusinessSuggest({
  q,
  input,
  files,
  onPick,
  place,
  places = [],
  onPlace,
  named,
}: {
  q: string;
  input: HTMLInputElement;
  files: BusinessFiles;
  onPick: (id: string) => void;
  /** The neighborhood, borough or ZIP the text names: Enter opens it, so no business is chosen ahead (QA-131). */
  place?: string;
  /**
   * The places the text names or starts to name ("bedford-stuy"): rows above every business, the first
   * chosen, so Enter opens the neighborhood, not a business with its name.
   */
  places?: PlaceTyped[];
  onPlace?: (go: string) => void;
  /**
   * Whether the text is a building's or landmark's name ("Lefrak City", "MoMA", "Empire Stat
   * Building"): then no business is chosen ahead, and Enter opens the building, not a business whose
   * name has the same words.
   */
  named?: (q: string) => Promise<boolean>;
}) {
  const [hits, setHits] = useState<BusinessHit[]>([]);
  const [active, setActive] = useState(-1);
  const [closed, setClosed] = useState(false);
  const placeRef = useRef(place);
  placeRef.current = place;
  const nPlaces = onPlace ? places.length : 0;
  const nPlacesRef = useRef(nPlaces);
  nPlacesRef.current = nPlaces;
  const placesKey = places.map((p) => p.go).join("|");
  // A place named after the list came: its row is chosen, or nothing when only the exact name is known.
  useEffect(() => { setActive(nPlaces ? 0 : (i) => (place && i === 0 ? -1 : i)); }, [place, placesKey, nPlaces]);
  useEffect(() => {
    let live = true;
    setClosed(false);
    // Nothing chosen for the new text until its own search says so: Enter right after a keystroke
    // never opens the business chosen for the text before it ("Empire" chose a contractor; QA-292).
    setActive(nPlacesRef.current ? 0 : -1);
    if (q.trim().length < 3) {
      setHits([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchBusinesses(q, files.manifest, cached(files), 6).then(
        async (h) => {
          if (!live) return;
          const building = h[0]?.whole && !placeRef.current && named ? await named(q).catch(() => false) : false;
          if (!live) return;
          setHits(h);
          setActive((i) => (nPlacesRef.current ? Math.max(0, Math.min(i, nPlacesRef.current - 1)) : h[0]?.whole && !placeRef.current && !building ? 0 : -1));
        },
        () => {},
      );
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // files is rebuilt on every render of the command line; the query alone decides a search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const open = hits.length + nPlaces > 0 && !closed;
  const rows = nPlaces + hits.length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const stop = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (e.key === "ArrowDown") {
        stop();
        setActive((i) => Math.min(rows - 1, i + 1));
      } else if (e.key === "ArrowUp") {
        stop();
        setActive((i) => Math.max(-1, i - 1));
      } else if (e.key === "Escape") {
        stop();
        setClosed(true);
      } else if (e.key === "Enter" && active >= 0 && active < nPlaces && onPlace) {
        stop();
        onPlace(places[active]!.go);
      } else if (e.key === "Enter" && active >= nPlaces && hits[active - nPlaces]) {
        stop();
        onPick(hits[active - nPlaces]!.id);
      }
    };
    input.addEventListener("keydown", onKey);
    // The combobox's state, set on the input while this list is the one open.
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", BUSINESS_LIST_ID);
    if (active >= 0) input.setAttribute("aria-activedescendant", `${BUSINESS_LIST_ID}-${active}`);
    else input.removeAttribute("aria-activedescendant");
    return () => {
      input.removeEventListener("keydown", onKey);
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    };
  }, [open, hits, active, input, onPick, onPlace, places, nPlaces, rows]);

  if (!open) return null;
  const anchor = input.getBoundingClientRect();
  return createPortal(
    <div
      {...stylex.props(s.box)}
      style={{ left: anchor.left - 8, top: anchor.bottom + 6, width: Math.min(820, Math.max(620, anchor.width * 0.9)) }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <ul id={BUSINESS_LIST_ID} role="listbox" aria-label={nPlaces ? "Places and businesses" : "Businesses"} {...stylex.props(s.list)}>
        {nPlaces ? <li role="presentation" {...stylex.props(s.head)}>Places</li> : null}
        {places.slice(0, nPlaces).map((p, i) => (
          <li
            key={p.go}
            id={`${BUSINESS_LIST_ID}-${i}`}
            role="option"
            aria-selected={i === active}
            {...stylex.props(s.row, i === active && s.on)}
            onMouseDown={() => onPlace?.(p.go)}
            onMouseEnter={() => setActive(i)}
          >
            <span {...stylex.props(s.name)}>{p.name}</span>
            <span />
            <span {...stylex.props(s.tag)}>{p.kind}</span>
          </li>
        ))}
        {hits.length ? (
          <li role="presentation" {...stylex.props(s.head, nPlaces > 0 && s.group)}>
            {nPlaces
              ? "Businesses with those words in their name"
              : place && active < 0
                ? `↵ opens ${place}. Businesses with that name:`
                : hits[0] && hits[0].branches > 1 && !hits[0].whole
                  ? `${businessTitle(hits[0].name)}: ${hits[0].branches} locations. Add a street or borough to narrow it.`
                  : "Businesses"}
          </li>
        ) : null}
        {hits.map((h, j) => {
          const i = j + nPlaces;
          const [addr, ...rest] = h.sub.split(", ");
          const where = [addr ? businessTitle(addr) : "", ...rest].filter(Boolean).join(", ");
          return (
            <li
              key={h.id}
              id={`${BUSINESS_LIST_ID}-${i}`}
              role="option"
              aria-selected={i === active}
              {...stylex.props(s.row, i === active && s.on)}
              onMouseDown={() => onPick(h.id)}
              onMouseEnter={() => setActive(i)}
            >
              <span {...stylex.props(s.name)}>{businessTitle(h.name)}</span>
              <span {...stylex.props(s.where)}>{where}</span>
              <span {...stylex.props(s.tag, (h.tag === "C" || h.tag === "X") && s.bad)}>{tagText(h.tag)}</span>
            </li>
          );
        })}
      </ul>
      <p {...stylex.props(s.foot)}>↵ open · ↑↓ choose · Esc close</p>
    </div>,
    document.body,
  );
}

// Slides in without fading: the list remounts as results arrive while typing, and a fade caught
// part way left it see-through over the map caption (QA-164).
const enter = stylex.keyframes({
  from: { transform: "translateY(-4px)" },
  to: { transform: "none" },
});

const s = stylex.create({
  box: {
    position: "fixed",
    zIndex: 50,
    backgroundColor: color.panel,
    borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    paddingTop: "6px",
    animationName: enter,
    animationDuration: motion.tooltip,
    animationTimingFunction: motion.easeOut,
  },
  head: { margin: 0, paddingInline: "14px", paddingBlock: "4px 6px", fontSize: t.xs, color: color.fg3 },
  group: { marginTop: "6px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, paddingTop: "8px" },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1.1fr) minmax(0,1fr) auto",
    gap: "16px",
    alignItems: "center",
    minHeight: "34px",
    paddingInline: "14px",
    cursor: "pointer",
  },
  on: { backgroundColor: color.raise },
  name: { fontSize: t.md, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  where: { fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  tag: { fontSize: t.xs, color: color.fg2, whiteSpace: "nowrap" },
  bad: { color: color.danger },
  foot: {
    margin: 0,
    marginTop: "4px",
    paddingInline: "14px",
    paddingBlock: "8px",
    borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule,
    fontSize: t.xs,
    color: color.fg3,
  },
});
