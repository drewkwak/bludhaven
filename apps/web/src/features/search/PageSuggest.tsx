// The typing suggestions under a page's search bar (building, place and ZIP pages): the same lists the
// map's search box shows. An address lists the matching addresses; anything else lists the places the
// words name and the businesses with that name. The city's places and the businesses index load on the
// first keystroke, so a page that is only read never fetches them. A pick opens its page; Enter on
// text with no pick still asks about the page's own place (Page.tsx run).
import * as stylex from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { decodeRoot, type RootManifest } from "@bludhaven/schema";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { loadManifest, loadPlaces, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { looksLikeAddress } from "../../lib/parse";
import { addressChoice } from "../../lib/addressWords";
import { listingAddress } from "../../lib/listing";
import { placesTyped } from "../../lib/placeTyped";
import { drop, dropAt, useDropTrack } from "./drop";
import { KindIcon } from "./KindIcon";
import type { AddressHit } from "./route";
import { m } from "../../paraglide/messages.js";

const BusinessSuggest = lazy(() => import("./BusinessList").then((x) => ({ default: x.BusinessSuggest })));

const ADDRESS_LIST_ID = "bh-page-address-list";

let root: Promise<RootManifest> | undefined;
const rootOnce = () =>
  (root ??= pubJson<unknown>("manifest.json")
    .then((r): RootManifest => decodeRoot(r))
    .catch((e) => {
      root = undefined;
      throw e;
    }));
let places: Promise<Places | undefined> | undefined;
const placesOnce = () =>
  (places ??= rootOnce()
    .then((r) => loadManifest(r, {}, "geo"))
    .then((g) => (g?.files?.places ? loadPlaces(g) : undefined))
    .catch(() => {
      places = undefined;
      return undefined;
    }));
/** The building the words name ("Barclays Center"), so it lists above the businesses inside it, as on the map. */
const named = (text: string) =>
  looksLikeAddress(text)
    ? Promise.resolve(undefined)
    : Promise.all([rootOnce(), placesOnce(), import("../../lib/buildingByName")])
        .then(([r, p, b]) => (p && r.datasets.placenames ? b.buildingNameTyped(text, { root: r, datasets: {} }, p) : undefined))
        .catch(() => undefined);
const bizFiles = { manifest: () => rootOnce().then((r) => loadManifest(r, {}, "businesses")), read: pubJson };

export function PageSuggest({
  q,
  input,
  onGo,
  onHref,
}: {
  q: string;
  input: HTMLInputElement;
  /** Search these words (a place's name, an address picked from the list). */
  onGo: (text: string) => void;
  /** Open this page (a business). */
  onHref: (href: string) => void;
}) {
  const [areas, setAreas] = useState<Places | undefined>();
  useEffect(() => {
    void placesOnce().then(setAreas);
  }, []);
  const address = looksLikeAddress(q);
  const rows = useMemo(() => (address || q.trim().length < 2 ? [] : placesTyped(q, areas)), [q, areas, address]);
  if (address) return <Addresses q={q} input={input} areas={areas} onGo={onGo} onHref={onHref} />;
  return (
    <Suspense fallback={null}>
      <BusinessSuggest
        q={q}
        input={input}
        files={bizFiles}
        onPick={(id) => onHref(`/biz/${encodeURIComponent(id)}`)}
        places={rows}
        onPlace={onGo}
        named={named}
        {...(areas ? { areas } : {})}
      />
    </Suspense>
  );
}

/** The address index's matches for the words, a moment after typing stops. */
function useAddressHits(q: string): AddressHit[] {
  const [hits, setHits] = useState<AddressHit[]>([]);
  useEffect(() => {
    if (q.trim().length < 4) return setHits([]);
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/search?v=3&q=${encodeURIComponent(listingAddress(q) ?? q)}`, { signal: ctl.signal })
        .then((r): Promise<{ data?: AddressHit[] }> | { data?: AddressHit[] } => (r.ok ? r.json() : { data: [] }))
        .then((j) => {
          if (!ctl.signal.aborted) setHits((j.data ?? []).map((x) => ({ ...x, label: addressChoice(x.label) })));
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q]);
  return hits;
}

/** Arrow keys, Enter and Escape on the search box drive the open list; the box says which row is on. */
type ListKeys = {
  input: HTMLInputElement;
  open: boolean;
  count: number;
  active: number;
  setActive: (f: (i: number) => number) => void;
  onEnter: () => void;
  onClose: () => void;
};
function useListKeys({ input, open, count, active, setActive, onEnter, onClose }: ListKeys) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const keys: Record<string, () => void> = {
        ArrowDown: () => setActive((i) => (i + 1) % count),
        ArrowUp: () => setActive((i) => (i - 1 + count) % count),
        Escape: onClose,
        Enter: onEnter,
      };
      const act = keys[e.key];
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    input.addEventListener("keydown", onKey);
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", ADDRESS_LIST_ID);
    input.setAttribute("aria-activedescendant", `${ADDRESS_LIST_ID}-${active}`);
    return () => {
      input.removeEventListener("keydown", onKey);
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      if (input.getAttribute("aria-controls") === ADDRESS_LIST_ID) input.removeAttribute("aria-controls");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, count, active, input, onEnter]);
}

/** The addresses the words match, from the address index, Enter opening the chosen one. */
function Addresses({
  q,
  input,
  areas,
  onGo,
  onHref,
}: {
  q: string;
  input: HTMLInputElement;
  areas: Places | undefined;
  onGo: (text: string) => void;
  onHref: (href: string) => void;
}) {
  const hits = useAddressHits(q);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    setClosed(false);
    setActive(0);
  }, [q, hits]);
  const pick = (h: AddressHit) => (h.href ? onHref(h.href) : onGo(h.label));
  const open = hits.length > 0 && !closed;
  useDropTrack(open);
  const on = hits.at(active);
  useListKeys({
    input,
    open,
    count: hits.length,
    active,
    setActive,
    onEnter: () => on && pick(on),
    onClose: () => setClosed(true),
  });
  if (!open) return null;
  const nta = (h: AddressHit) => (h.nta ? areas?.nta[h.nta]?.[0] : undefined) ?? "";
  return createPortal(
    <div
      role="region"
      aria-label={m.app_addr_list()}
      {...stylex.props(drop.box)}
      style={dropAt(input)}
      onMouseDown={(e) => e.preventDefault()}
    >
      <ul id={ADDRESS_LIST_ID} role="listbox" aria-label={m.app_addr_list()} {...stylex.props(s.list)}>
        {hits.map((h, i) => (
          <li
            key={h.id}
            id={`${ADDRESS_LIST_ID}-${i}`}
            role="option"
            aria-selected={i === active}
            {...stylex.props(drop.row, s.row, i === active && drop.on)}
            onMouseDown={() => pick(h)}
            onMouseEnter={() => setActive(() => i)}
          >
            <KindIcon kind="address" />
            <span {...stylex.props(s.text)}>
              <span {...stylex.props(s.main)}>{h.label}</span>
              <span {...stylex.props(s.sub)}>{nta(h)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
}

const s = stylex.create({
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: space.s0 },
  row: { justifyContent: "space-between", gap: `calc(${space.s2} + ${space.s0})` },
  text: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: space.s4,
    rowGap: space.s0,
  },
  main: { flex: "1 1 auto", overflowWrap: "break-word" },
  sub: { fontSize: t.sm, color: color.fg3, minWidth: 0, overflowWrap: "break-word" },
});
