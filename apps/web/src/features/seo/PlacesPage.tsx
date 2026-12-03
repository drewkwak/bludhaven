// /places: every neighborhood and ZIP code by borough, on the dossier template. Plain links, so it
// reads the same with JavaScript off.
import { getRouteApi } from "@tanstack/react-router";
import { count } from "@bludhaven/schema/format";
import { DossierPage, LinkList, Missing, Section } from "../dossier/Page";
import type { Directory } from "./directory";
import { m } from "../../paraglide/messages.js";

const r = getRouteApi("/places");

export function PlacesRoute() {
  const res = r.useLoaderData() as { ok: true; v: Directory } | { ok: false; error: string };
  if (!res.ok) return <Missing title={m.pl_places_unread()} body={res.error} />;
  const d = res.v;
  const ntas = d.boroughs.reduce((n, b) => n + b.ntas.length, 0);
  const zips = d.boroughs.reduce((n, b) => n + b.zips.length, 0);
  return (
    <DossierPage
      trail={[{ label: m.pl_places_crumb() }]}
      kind={m.pl_places_kind()} id={m.pl_places_ntas({ count: ntas, n: count(ntas) })} title={m.pl_places_title()}
      lede={m.pl_places_lede({ ntas: count(ntas), tracts: count(d.tracts), zips: count(zips) })}
      main={d.boroughs.map((b) => (
        <Section key={b.name} title={b.name} aside={m.pl_places_ntas({ count: b.ntas.length, n: count(b.ntas.length) })} id={`b-${b.name.replace(/\s+/g, "-").toLowerCase()}`}>
          <LinkList rows={b.ntas.map((n) => ({ href: `/n/${n.id}`, label: n.name, value: n.tracts ? m.pl_places_tracts({ count: n.tracts, n: count(n.tracts) }) : undefined }))} />
        </Section>
      ))}
      side={d.boroughs.map((b) => (
        <Section key={b.name} title={m.pl_places_zip_head({ boro: b.name })} id={`z-${b.name.replace(/\s+/g, "-").toLowerCase()}`}>
          <LinkList rows={b.zips.map((z) => ({ href: `/z/${z}`, label: m.pl_places_zip({ zip: z }) }))} />
        </Section>
      ))}
    />
  );
}
