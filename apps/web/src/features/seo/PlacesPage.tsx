// /places: every neighborhood and ZIP code by borough, on the dossier template. Plain links, so it
// reads the same with JavaScript off.
import { getRouteApi } from "@tanstack/react-router";
import { count } from "@bludhaven/schema/format";
import { DossierPage, LinkList, Missing, Section } from "../dossier/Page";
import type { Directory } from "./directory";

const r = getRouteApi("/places");

export function PlacesRoute() {
  const res = r.useLoaderData() as
    { ok: true; v: Directory } | { ok: false; error: string };
  if (!res.ok)
    return (
      <Missing title="The place list could not be read" body={res.error} />
    );
  const d = res.v;
  const ntas = d.boroughs.reduce((n, b) => n + b.ntas.length, 0);
  const zips = d.boroughs.reduce((n, b) => n + b.zips.length, 0);
  return (
    <DossierPage
      trail={[{ label: "Places" }]}
      kind="Directory"
      id={`${count(ntas)} neighborhoods`}
      title="Every place in New York City"
      lede={
        <>
          {count(ntas)} neighborhoods, {count(d.tracts)} census tracts and{" "}
          {count(zips)} ZIP codes, each with its own page: rent with its margin
          of error, housing code, building, 311 and crime records by year, and
          its busiest buildings. Tracts are listed on their neighborhood's page.
        </>
      }
      main={d.boroughs.map((b) => (
        <Section
          key={b.name}
          title={b.name}
          aside={`${b.ntas.length} neighborhoods`}
          id={`b-${b.name.replace(/\s+/g, "-").toLowerCase()}`}
        >
          <LinkList
            rows={b.ntas.map((n) => ({
              href: `/n/${n.id}`,
              label: n.name,
              value: n.tracts
                ? `${n.tracts} ${n.tracts === 1 ? "tract" : "tracts"}`
                : undefined,
            }))}
          />
        </Section>
      ))}
      side={d.boroughs.map((b) => (
        <Section
          key={b.name}
          title={`ZIP codes, ${b.name}`}
          id={`z-${b.name.replace(/\s+/g, "-").toLowerCase()}`}
        >
          <LinkList
            rows={b.zips.map((z) => ({ href: `/z/${z}`, label: `ZIP ${z}` }))}
          />
        </Section>
      ))}
    />
  );
}
