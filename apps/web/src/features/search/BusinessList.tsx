// Businesses whose name matches what is typed (ADR 0024), under the command line. Everything lives
// in this lazy chunk (the search, the list and its keys), so the first view carries none of it. Each
// row says what opens: the restaurant's grade or the DCWP category.
//
// The keys are read on the input itself, before the command line's own handler: while the list is
// open, ↑ ↓ choose a row, Enter opens it and Escape closes the list. The best row is chosen at once
// when every word typed is in its name ("greenberg's bagels") and the words are no building's name;
// otherwise Enter still asks the question.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

// Sizes on the space scale: a row's text inset (part.row's), the small gap, and the icon column.
const INSET = `calc(${space.s2} + ${space.s0})`;
const NUDGE = `calc(${space.s1} + ${space.s0})`;
import { businessTitle, searchBusinesses, type BusinessHit } from "../../lib/businessSearch";
import type { PlaceTyped } from "../../lib/placeTyped";
import { cached, type BusinessFiles } from "../../lib/businessName";
import { nearPlace, splitPlace } from "../../lib/businessPlace";
import type { Places } from "../../lib/data";
import { m } from "../../paraglide/messages.js";
import { intlLocale } from "../../lib/i18n";
import { drop, dropAt, useDropTrack } from "./drop";
import { KindIcon, type IconKind } from "./KindIcon";
import type { LandlordHit } from "../../lib/landlordName";
import type { SearchAs } from "./route";
import { ReadAsRow } from "./SearchAs";

export type { BusinessFiles } from "../../lib/businessName";

export const BUSINESS_LIST_ID = "bh-business-list";

/**
 * The tag in the page's language: a restaurant's grade, or the DCWP license category as the city
 * records it (quoted, like every city record on the site).
 */
const tagLabel = (tag: string) =>
  tag === "A" || tag === "B" || tag === "C"
    ? m.app_biz_tag_grade({ grade: tag })
    : tag === "P"
      ? m.app_biz_tag_pending()
      : tag === "X"
        ? m.app_biz_tag_closed()
        : tag;

/** A row above the businesses: a place the words name, or the building they name ("Barclays Center"). */
type PlaceRow = Omit<PlaceTyped, "kind"> & { kind: PlaceTyped["kind"] | "Building" };

/** A place row's kind, in the page's language. */
const KIND: Record<PlaceRow["kind"], () => string> = {
  Neighborhood: m.app_table_nta,
  Borough: m.app_ex_borough,
  Compare: m.search_compare,
  Building: m.app_biz_kind_building,
};

/** A place row's icon: a pin, unless it is two places side by side or a building. */
const ICON: Partial<Record<PlaceRow["kind"], IconKind>> = { Compare: "compare", Building: "address" };

export function BusinessSuggest({
  q,
  input,
  files,
  onPick,
  place,
  places: placesTyped = [],
  onPlace,
  named,
  areas,
  landlords,
  onLandlord,
  as = "auto",
  onReading,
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
   * The building or landmark the text names ("Lefrak City", "MoMA", "Empire Stat Building"), if any:
   * when businesses have the same words (the concessions inside Barclays Center), the building gets a
   * row of its own above them, chosen, so Enter or a tap opens the building, not a business in it.
   */
  named?: (q: string) => Promise<string | undefined>;
  /** The city's places: a neighborhood typed with a name ("elder hudson yards") lists the name there. */
  areas?: Places;
  /** Landlords whose name has the words typed: rows after the places, each opening its page. */
  landlords?: (q: string) => Promise<LandlordHit[]>;
  onLandlord?: (id: string) => void;
  /** What the reader picked the search to be: only that kind's rows. On Auto, a line names what the top row is. */
  as?: SearchAs;
  /** Told what Enter would open (the chosen row's kind), or null when no row is chosen. */
  onReading?: (kind: SearchAs | null) => void;
}) {
  const [allHits, setHits] = useState<BusinessHit[]>([]);
  const [allLand, setLand] = useState<LandlordHit[]>([]);
  const hits = as === "auto" || as === "business" ? allHits : [];
  const land = (as === "auto" || as === "landlord") && onLandlord ? allLand.slice(0, as === "auto" ? 3 : 8) : [];
  const [active, setActive] = useState(-1);
  const [closed, setClosed] = useState(false);
  // The building the words name, for the text it was found for: a row above the places and businesses.
  const [building, setBuilding] = useState<{ q: string; name: string }>();
  const places: PlaceRow[] = useMemo(
    () => (building && building.q === q && onPlace ? [{ name: building.name, kind: "Building" as const, go: q }, ...placesTyped] : placesTyped),
    [building, q, onPlace, placesTyped],
  );
  const placeRef = useRef(place);
  placeRef.current = place;
  const nPlaces = onPlace && (as === "auto" || as === "place") ? places.length : 0;
  const nLand = land.length;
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
      setLand([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchBusinesses(q, files.manifest, cached(files), 6).then(
        async (h) => {
          if (!live) return;
          // No name has every word: the words may be a name and its neighborhood.
          const split = !h.length && areas ? splitPlace(q, areas) : undefined;
          if (split && areas) h = await searchBusinesses(split.name, files.manifest, cached(files), 6, nearPlace(split.place, areas)).catch(() => []);
          if (!live) return;
          // Asked whenever businesses have these words, even when a neighborhood reads in them too:
          // "Barclays Center" is the arena, not the Civic Center the word "Center" reads as.
          const name = h.length && named ? await named(q).catch(() => undefined) : undefined;
          if (!live) return;
          setHits(h);
          setBuilding(name ? { q, name } : undefined);
          // The building's row, when there is one, is first and chosen: Enter opens what Enter always did.
          const whole = h[0]?.whole && !placeRef.current;
          setActive((i) => {
            if (name) return 0;
            if (nPlacesRef.current) return Math.max(0, Math.min(i, nPlacesRef.current - 1));
            return whole ? 0 : -1;
          });
        },
        () => {},
      );
      if (landlords)
        void landlords(q).then(
          (l) => {
            if (live) setLand(l);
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
  const open = hits.length + nPlaces + nLand > 0 && !closed;
  useDropTrack(open);
  const rows = nPlaces + nLand + hits.length;
  // Places, then businesses, then landlords: landlords come last, so a row chosen ahead keeps its place when they arrive.
  const firstLand = nPlaces + hits.length;
  // What Enter on row i opens, read by the key handler through a ref, so the handler isn't rebound on every list.
  const openAt = (i: number): (() => void) | undefined => {
    const p = i >= 0 && i < nPlaces ? places[i] : undefined;
    if (p && onPlace) return () => onPlace(p.go);
    const h = i >= nPlaces && i < firstLand ? hits[i - nPlaces] : undefined;
    if (h) return () => onPick(h.id);
    const l = i >= firstLand ? land[i - firstLand] : undefined;
    if (l && onLandlord) return () => onLandlord(l.id);
    return undefined;
  };
  const openRef = useRef(openAt);
  openRef.current = openAt;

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
        setActive((i) => (i + 1) % rows);
      } else if (e.key === "ArrowUp") {
        stop();
        setActive((i) => (i <= 0 ? rows - 1 : i - 1));
      } else if (e.key === "Escape") {
        stop();
        setClosed(true);
      } else if (e.key === "Enter") {
        const go = openRef.current(active);
        if (go) {
          stop();
          go();
        }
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
      // The list is gone: the box names no list until another opens.
      if (input.getAttribute("aria-controls") === BUSINESS_LIST_ID) input.removeAttribute("aria-controls");
    };
  }, [open, active, input, rows]);

  // What Enter opens: the chosen row's kind, told to the box so its tag can name it.
  const chosenKind = (): SearchAs | null => {
    if (!open || active < 0) return null;
    // A building's row reads as the address it is ("Barclays Center" is 620 Atlantic Ave), not a neighborhood.
    if (active < nPlaces) return places[active]?.kind === "Building" ? "address" : "place";
    return active < firstLand ? "business" : "landlord";
  };
  const chosen = chosenKind();
  const tell = useRef(onReading);
  tell.current = onReading;
  useEffect(() => {
    tell.current?.(chosen);
  }, [chosen]);
  useEffect(() => () => tell.current?.(null), []);
  // The kinds these words find rows for, and a question: the readings offered above the rows.
  const found: SearchAs[] = ["question"];
  if (allLand.length) found.unshift("landlord");
  if (allHits.length) found.unshift("business");
  if (placesTyped.length) found.unshift("place");
  if (!open) return null;
  return createPortal(
    <div
      role="region"
      aria-label={m.app_biz_region()}
      {...stylex.props(drop.box)}
      style={dropAt(input, input.closest("header") ? undefined : layout.rail)}
      onMouseDown={(e) => e.preventDefault()}
    >
      <ReadAsRow input={input} kinds={found} />
      <ul id={BUSINESS_LIST_ID} role="listbox" aria-label={nPlaces ? m.app_biz_places_and() : m.app_biz_businesses()} {...stylex.props(s.list)}>
        {nPlaces ? <li role="presentation" {...stylex.props(drop.cap, drop.capIcon)}>{m.app_biz_places()}</li> : null}
        {places.slice(0, nPlaces).map((p, i) => (
          <li
            key={p.go}
            id={`${BUSINESS_LIST_ID}-${i}`}
            role="option"
            aria-selected={i === active}
            {...stylex.props(drop.row, s.row, i === active && drop.on)}
            onMouseDown={() => onPlace?.(p.go)}
            onMouseEnter={() => setActive(i)}
          >
            <KindIcon kind={ICON[p.kind] ?? "place"} />
            <span {...stylex.props(s.text)}>
              <span {...stylex.props(s.name)}>{p.name}</span>
            </span>
            <span {...stylex.props(s.tag)}>{KIND[p.kind]()}</span>
          </li>
        ))}
        {hits.length ? (
          <li role="presentation" {...stylex.props(drop.cap, drop.capIcon, nPlaces > 0 && s.group)}>
            {nPlaces
              ? m.app_biz_with_words()
              : place && active < 0
                ? m.app_biz_enter_opens({ place })
                : hits[0] && hits[0].branches > 1 && !hits[0].whole
                  ? m.app_biz_branches({ name: businessTitle(hits[0].name), count: hits[0].branches, n: hits[0].branches.toLocaleString(intlLocale()) })
                  : m.app_biz_businesses()}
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
              {...stylex.props(drop.row, s.row, i === active && drop.on)}
              onMouseDown={() => onPick(h.id)}
              onMouseEnter={() => setActive(i)}
            >
              <KindIcon kind="shop" />
              <span {...stylex.props(s.text)}>
                <span {...stylex.props(s.name)}>{businessTitle(h.name)}</span>
                {where ? <span {...stylex.props(s.where)}>{where}</span> : null}
              </span>
              <span {...stylex.props(s.tag, (h.tag === "C" || h.tag === "X") && s.bad)}>{tagLabel(h.tag)}</span>
            </li>
          );
        })}
        {nLand ? (
          <li role="presentation" {...stylex.props(drop.cap, drop.capIcon, nPlaces + hits.length > 0 && s.group)}>{m.app_biz_landlords()}</li>
        ) : null}
        {land.map((l, j) => {
          const i = j + firstLand;
          return (
            <li
              key={l.id}
              id={`${BUSINESS_LIST_ID}-${i}`}
              role="option"
              aria-selected={i === active}
              {...stylex.props(drop.row, s.row, i === active && drop.on)}
              onMouseDown={() => onLandlord?.(l.id)}
              onMouseEnter={() => setActive(i)}
            >
              <KindIcon kind="landlord" />
              <span {...stylex.props(s.text)}>
                <span {...stylex.props(s.name)}>{l.name}</span>
              </span>
              <span {...stylex.props(s.tag)}>{m.search_landlord_buildings({ n: l.lots.toLocaleString(intlLocale()), count: l.lots })}</span>
            </li>
          );
        })}
      </ul>
      <p {...stylex.props(drop.cap, s.foot)}><span {...stylex.props(drop.keys)}>{m.app_biz_keys()}</span></p>
    </div>,
    document.body,
  );
}

const s = stylex.create({
  group: { marginTop: NUDGE },
  list: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  // Icon, the name with its address under it, and the grade: every name and address starts on the
  // same edge down the list, and the name has the row's whole width.
  row: { display: "grid", gridTemplateColumns: "auto minmax(0,1fr) auto", columnGap: INSET },
  text: { display: "flex", flexDirection: "column", rowGap: space.s0, minWidth: 0 },
  // Wraps between words, never inside one.
  name: { fontSize: t.md, color: color.fg, overflowWrap: "break-word" },
  where: { fontSize: t.sm, color: color.fg3, overflowWrap: "break-word" },
  tag: { fontSize: t.xs, color: color.fg2, whiteSpace: "nowrap" },
  bad: { color: color.danger },
  // Hidden on touch screens with its only line (key hints), so it leaves no empty strip.
  foot: { display: { default: "flex", [media.noHover]: "none" } },
});
