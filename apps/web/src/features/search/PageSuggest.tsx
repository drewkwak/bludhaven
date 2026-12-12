// Typing suggestions under a page's search bar (building, place and ZIP pages).
// Uses the shared AddressList / useAddressHits / useListKeys from ./Suggest and lazy BusinessSuggest.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { decodeRoot, type RootManifest } from "@bludhaven/schema";
import { loadManifest, loadPlaces, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { looksLikeAddress } from "../../lib/parse";
import { placesTyped } from "../../lib/placeTyped";
import type { AddressHit } from "./route";
import { AddressList, useAddressHits, useListKeys } from "./Suggest";

const BusinessSuggest = lazy(() => import("./BusinessList").then((x) => ({ default: x.BusinessSuggest })));
const ADDRESS_LIST_ID = "bh-page-address-list";

let root: Promise<RootManifest> | undefined;
const rootOnce = () =>
  (root ??= pubJson<unknown>("manifest.json").then((r): RootManifest => decodeRoot(r)).catch((e) => { root = undefined; throw e; }));
let places: Promise<Places | undefined> | undefined;
const placesOnce = () =>
  (places ??= rootOnce()
    .then((r) => loadManifest(r, {}, "geo"))
    .then((g) => (g?.files?.places ? loadPlaces(g) : undefined))
    .catch(() => { places = undefined; return undefined; }));
const bizFiles = { manifest: () => rootOnce().then((r) => loadManifest(r, {}, "businesses")), read: pubJson };

export function PageSuggest({ q, input, onGo, onHref }: {
  q: string;
  input: HTMLInputElement;
  onGo: (text: string) => void;
  onHref: (href: string) => void;
}) {
  const [areas, setAreas] = useState<Places | undefined>();
  useEffect(() => { void placesOnce().then(setAreas); }, []);
  const address = looksLikeAddress(q);
  const rows = useMemo(() => (address || q.trim().length < 2 ? [] : placesTyped(q, areas)), [q, areas, address]);
  if (address) return <Addresses q={q} input={input} areas={areas} onGo={onGo} onHref={onHref} />;
  return (
    <Suspense fallback={null}>
      <BusinessSuggest q={q} input={input} files={bizFiles} onPick={(id) => onHref(`/biz/${encodeURIComponent(id)}`)} places={rows} onPlace={onGo} {...(areas ? { areas } : {})} />
    </Suspense>
  );
}

function Addresses({ q, input, areas, onGo, onHref }: {
  q: string; input: HTMLInputElement; areas: Places | undefined; onGo: (text: string) => void; onHref: (href: string) => void;
}) {
  const hits = useAddressHits(q, true);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  useEffect(() => { setClosed(false); setActive(0); }, [q, hits]);
  const pick = (h: AddressHit) => (h.href ? onHref(h.href) : onGo(h.label));
  const open = hits.length > 0 && !closed;
  const on = hits.at(active);
  useListKeys({ input, listId: ADDRESS_LIST_ID, open, count: hits.length, active, setActive, onEnter: () => { if (on) pick(on); }, onClose: () => setClosed(true) });
  if (!open) return null;
  return <AddressList id={ADDRESS_LIST_ID} optionPrefix={ADDRESS_LIST_ID} anchor={input} hits={hits} active={active} areas={areas} onPick={pick} onHover={setActive} />;
}
