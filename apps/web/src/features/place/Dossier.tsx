// W3.D: the dossier. One template for every place: identity, a lede sentence with the value, its
// margin and its span, then key-value tables with right-aligned tabular numbers and neutral
// sparklines. No big-number tiles. Dossier text never uses the map's hues: a change shows by sign.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import palettes from "@bludhaven/ui/palettes.json";
import { boroughOfGeoid, count, moeUsd, pct, span, usd, type ViewSearch } from "@bludhaven/schema";
import { DATASETS } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadProfile, useAsync, type Places } from "../../lib/data";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import { useEventLanes } from "../timeline/events";
import { Spark } from "./Spark";

interface Headline {
  baseline: number; latest: number; medianChange: number; iqrChange: [number, number]; clearRise15: number; clearFall: number;
  withinMargin: number; tractsWithChange: number; tracts: number; medianAmount: number;
  rises: { id: string; c: number; m: number }[];
  city: { years: number[] } & Record<string, number[]> & { moe: Record<string, number[]> };
  boroughs: Record<string, { years: number[] } & Record<string, number[]> & { moe: Record<string, number[]> }>;
}

export function Dossier({ boot, r, fr, places, sel, selIndex, search, nav, onSelect }: {
  boot: Boot; r: Resolved; fr: Frame | undefined; places: Places | undefined; sel: { kind: string; id: string } | undefined;
  selIndex: number; search: ViewSearch; nav: Nav; onSelect: (id: string) => void;
}) {
  if (sel && r.info.level === "tract" && sel.kind === "tract") return <TractDossier {...{ boot, r, fr, places, id: sel.id, selIndex, search, nav, onSelect }} />;
  if (sel && fr && selIndex >= 0) return <AreaDossier {...{ r, fr, places, id: sel.id, selIndex, nav }} />;
  return <CityDossier {...{ boot, r, places, search, onSelect }} />;
}

const per = (r: Resolved, y: number) => r.info.entry.periods[y] ?? span(y);

function CityDossier({ boot, r, places, search, onSelect }: { boot: Boot; r: Resolved; places: Places | undefined; search: ViewSearch; onSelect: (id: string) => void }) {
  const rent = boot.datasets.rent!;
  const h = rent.headline as unknown as Headline;
  const amount = r.lens === "amount";
  const city = h.city;
  const ci = city.years.indexOf(h.latest);
  const cityV = city[r.basis]?.[ci];
  const cityM = city.moe[r.basis]?.[ci];
  const latestPer = per(r, h.latest);
  const isDefault = r.lens === "change" && r.from === h.baseline && r.year === h.latest && r.basis === "real-all";
  return (
    <div>
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}><span>City</span><span {...stylex.props(s.id)}>{h.tracts.toLocaleString("en-US")} tracts</span></div>
        <h2 {...stylex.props(s.h2)}>New York City</h2>
        <div {...stylex.props(s.where)}>Five boroughs, {per(r, r.year)}</div>
      </div>
      <p {...stylex.props(s.lede)}>
        {amount || !isDefault ? (
          <>
            Citywide, the median renter household paid <b {...stylex.props(s.b)}>{cityV != null ? usd(cityV) : "–"}</b> a month in {h.latest}
            {cityM != null ? ` (${moeUsd(cityM)}, ACS 1-year)` : ""}
            {r.basis === "nominal" ? "" : `, in ${rent.base_year} dollars`}. The typical tract's median was {usd(h.medianAmount)} in {latestPer}.
          </>
        ) : (
          <>
            In the typical tract, rent {h.medianChange >= 0 ? "rose" : "fell"} <b {...stylex.props(s.b)}>{pct(h.medianChange)}</b> after inflation
            from {per(r, h.baseline)} to {latestPer} (half of tracts between {pct(h.iqrChange[0])} and {pct(h.iqrChange[1])}).{" "}
            <b {...stylex.props(s.b)}>{h.clearRise15.toLocaleString("en-US")}</b> tracts rose a clear 15% or more, {h.clearFall.toLocaleString("en-US")} fell clearly,
            and {h.withinMargin.toLocaleString("en-US")} changed by less than their margin of error.
          </>
        )}
      </p>
      <details {...stylex.props(s.blk)} open={!!search.rail}>
        <summary {...stylex.props(s.summary)}><span {...stylex.props(s.sumL)}>Largest clear rises after inflation</span><span>{h.rises.length} neighborhoods</span></summary>
        <table {...stylex.props(s.table)}>
          <tbody>
            {h.rises.map((x, i) => {
              const tr = places?.tract[x.id];
              return (
                <tr key={x.id} onClick={() => onSelect(x.id)} {...stylex.props(s.go, i > 0 && s.ruled)} tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && onSelect(x.id)}>
                  <td {...stylex.props(s.td)}>{tr ? `${tr[0].replace("Census tract", "Tract")}, ${places?.nta[tr[1]]?.[0] ?? ""}` : x.id}</td>
                  <td {...stylex.props(s.td, s.v)}>{pct(x.c)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p {...stylex.props(s.mth)}>{per(r, h.baseline)} to {latestPer}, real {rent.base_year} dollars. Tracts whose change is within its margin of error are left out; one tract per neighborhood.</p>
      </details>
      <details {...stylex.props(s.blk)}>
        <summary {...stylex.props(s.summary)}><span {...stylex.props(s.sumL)}>Boroughs</span><span>ACS 1-year, {h.latest}</span></summary>
        <table {...stylex.props(s.table)}>
          <tbody>
            {Object.entries(h.boroughs).map(([id, b], i) => {
              const j = b.years.indexOf(h.latest);
              const first = b.years.indexOf(h.baseline);
              const v = b[r.basis]?.[j];
              const v0 = b[r.basis]?.[first];
              return (
                <tr key={id} {...stylex.props(i > 0 && s.ruled)}>
                  <td {...stylex.props(s.td, s.k)}>{boroughOfGeoid(id) ?? id}</td>
                  <td {...stylex.props(s.td, s.v)}>{v != null ? usd(v) : "–"}</td>
                  <td {...stylex.props(s.td, s.v, s.dimText)}>{v != null && v0 ? pct((v / v0 - 1) * 100) : ""}</td>
                  <td {...stylex.props(s.td, s.sp)}><Spark values={b[r.basis] ?? []} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p {...stylex.props(s.mth)}>Change since {h.baseline}, {r.basis === "nominal" ? "nominal" : "after inflation"}. Borough values are 1-year estimates and are not comparable with the tract map's 5-year spans.</p>
      </details>
      <Sources ids={["rent", "geo", ...Object.keys(boot.datasets).filter((d) => d !== "rent" && d !== "geo")]} boot={boot} />
    </div>
  );
}

function TractDossier({ boot, r, fr, places, id, selIndex, onSelect }: {
  boot: Boot; r: Resolved; fr: Frame | undefined; places: Places | undefined; id: string; selIndex: number; search: ViewSearch; nav: Nav; onSelect: (id: string) => void;
}) {
  const rent = boot.datasets.rent!;
  const prof = useAsync(() => loadProfile(rent, id), [id, rent.version]).data;
  const t0 = places?.tract[id];
  const nta = t0 ? places?.nta[t0[1]] : undefined;
  const a = fr && selIndex >= 0 ? fr.areas[selIndex] : undefined;
  const events = useEventLanes({ ...({} as ViewSearch), layers: [], sel: [] } as unknown as ViewSearch, id);
  const p = prof?.id === id ? prof : undefined;
  const vals = p ? p.value[r.basis] ?? [] : [];
  const i = p ? p.years.indexOf(r.year) : -1;
  const v = i >= 0 ? vals[i] : a?.value;
  const m = i >= 0 ? p!.moe[r.basis]?.[i] : a?.moe;
  const top = a?.top;
  const yearsWith = p ? p.years.filter((_, j) => vals[j] != null) : [];
  return (
    <div>
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}><span>Census tract</span><span {...stylex.props(s.id)}>{id}</span></div>
        <h2 {...stylex.props(s.h2)}>{t0?.[0] ?? `Tract ${id}`}</h2>
        <div {...stylex.props(s.where)}>{nta ? `${nta[0]}, ` : ""}{t0?.[2] ?? boroughOfGeoid(id)}</div>
      </div>
      <p {...stylex.props(s.lede)}>
        {v == null ? (
          <>The Census Bureau published no median gross rent for this tract in {per(r, r.year)}, usually because too few renters answered.</>
        ) : (
          <>
            Median gross rent is <b {...stylex.props(s.b)}>{usd(v, m)}{top ? " or more" : ""}</b> a month
            {m != null ? ` (${moeUsd(m, v)}, ${per(r, r.year)})` : ` (${per(r, r.year)})`}
            {top ? ", the survey's top code, so the true median is higher." : null}
            {!top && a?.change != null ? (
              a.clear ? (
                <>, <b {...stylex.props(s.b)}>{pct(a.change)}</b> since {per(r, r.from)} after inflation.</>
              ) : (
                <>, {pct(a.change)} since {per(r, r.from)} after inflation, which is within the margin of error ({"±"} {a.changeMoe?.toFixed(1)}%), so not a clear change.</>
              )
            ) : !top ? "." : null}
          </>
        )}
      </p>
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}><span>Across datasets</span><span>rent {per(r, r.year)}{events.length ? `; counts ${r.year}` : ""}</span></h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            <tr {...stylex.props(s.go)}>
              <td {...stylex.props(s.td)}>Median rent</td>
              <td {...stylex.props(s.td, s.v)}>{v != null ? usd(v, m) : "–"}</td>
              <td {...stylex.props(s.td, s.sp)}><Spark values={vals} /></td>
            </tr>
            {events.map((e) => {
              const j = e.years.indexOf(r.year);
              const x = j >= 0 ? e.values[j] : null;
              return (
                <tr key={e.id} {...stylex.props(s.ruled)}>
                  <td {...stylex.props(s.td)}>{e.name}{e.scope !== "this tract" ? <span {...stylex.props(s.dimText)}> · {e.scope}</span> : null}</td>
                  <td {...stylex.props(s.td, s.v)}>{x != null ? count(x) : "–"}</td>
                  <td {...stylex.props(s.td, s.sp)}><Spark values={e.values} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}><span>Properties</span></h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            <tr><td {...stylex.props(s.td, s.k)}>Boundary</td><td {...stylex.props(s.td, s.v)}>2020 tract</td></tr>
            <tr {...stylex.props(s.ruled)}><td {...stylex.props(s.td, s.k)}>Rent estimates</td><td {...stylex.props(s.td, s.v)}>{yearsWith.length ? `${yearsWith.length}, ${yearsWith[0]} to ${per(r, yearsWith[yearsWith.length - 1]!)}` : "–"}</td></tr>
            {p && p.xw.some((x) => x) ? (
              <tr {...stylex.props(s.ruled)}><td {...stylex.props(s.td, s.k)}>Before 2020</td><td {...stylex.props(s.td, s.v)}>Moved from older tracts</td></tr>
            ) : null}
            {p && p.top.some((x) => x) ? (
              <tr {...stylex.props(s.ruled)}><td {...stylex.props(s.td, s.k)}>Top-coded</td><td {...stylex.props(s.td, s.v)}>{p.years.filter((_, j) => p.top[j]).map((y) => per(r, y)).join(", ")}</td></tr>
            ) : null}
            <tr {...stylex.props(s.ruled)}><td {...stylex.props(s.td, s.k)}>No tract data</td><td {...stylex.props(s.td, s.v)}>2001 to 2008</td></tr>
          </tbody>
        </table>
      </div>
      <div {...stylex.props(s.blk)}>
        <h3 {...stylex.props(s.h3)}><span>Connected</span></h3>
        <table {...stylex.props(s.table)}>
          <tbody>
            {nta ? <tr><td {...stylex.props(s.td, s.k)}>Inside</td><td {...stylex.props(s.td)}>{nta[0]}</td></tr> : null}
            <tr {...stylex.props(s.ruled)}><td {...stylex.props(s.td, s.k)}>Inside</td><td {...stylex.props(s.td)}>{t0?.[2] ?? boroughOfGeoid(id)}</td></tr>
            <Similar id={id} r={r} places={places} onSelect={onSelect} />
          </tbody>
        </table>
      </div>
      <Sources ids={["rent", ...Object.keys(boot.datasets).filter((d) => d !== "rent" && d !== "geo")]} boot={boot} />
    </div>
  );
}

/** "Similar": the 5 nearest tracts by Euclidean distance between z-scored real rent paths. */
function Similar({ id, r, places, onSelect }: { id: string; r: Resolved; places: Places | undefined; onSelect: (id: string) => void }) {
  const st = useAsync(async () => {
    const { loadCube, loadIds } = await import("../../lib/data");
    const [ids, cube] = await Promise.all([loadIds(r.info.entry.ids), loadCube(r.info.entry.series["real-all"]!)]);
    const ys = cube.years.filter((y) => y.year >= 2010);
    const zs = (i: number) => {
      const v = ys.map((y) => (y.value[i] === 65535 ? NaN : y.value[i]!));
      if (v.some(Number.isNaN)) return undefined;
      const mu = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length) || 1;
      return v.map((x) => (x - mu) / sd);
    };
    const me = ids.indexOf(id);
    const a = me >= 0 ? zs(me) : undefined;
    if (!a) return [];
    const out: [string, number][] = [];
    for (let i = 0; i < ids.length; i++) {
      if (i === me) continue;
      const b = zs(i);
      if (!b) continue;
      out.push([ids[i]!, Math.sqrt(a.reduce((acc, x, k) => acc + (x - b[k]!) ** 2, 0))]);
    }
    return out.sort((x, y) => x[1] - y[1]).slice(0, 5).map(([x]) => x);
  }, [id]);
  if (!st.data?.length) return null;
  return (
    <tr {...stylex.props(s.ruled)}>
      <td {...stylex.props(s.td, s.k)}>Similar</td>
      <td {...stylex.props(s.td)}>
        {st.data.map((x, i) => (
          <span key={x}>
            {i ? ", " : ""}
            <button type="button" onClick={() => onSelect(x)} {...stylex.props(s.inline)}>
              {places?.tract[x]?.[0].replace("Census tract ", "") ?? x}
              {places?.tract[x] ? ` ${places.tract[x]![2] === places.tract[id]?.[2] ? "" : `(${places.tract[x]![2]})`}` : ""}
            </button>
          </span>
        ))}
        <div {...stylex.props(s.dimText)}>closest rent path since 2010</div>
      </td>
    </tr>
  );
}

function AreaDossier({ r, fr, places, id, selIndex }: { r: Resolved; fr: Frame; places: Places | undefined; id: string; selIndex: number; nav: Nav }) {
  const a = fr.areas[selIndex]!;
  const n = places?.nta[id];
  const kind = r.info.level === "nta" ? "Neighborhood (NTA 2020)" : "ZIP code (ZCTA 2020)";
  return (
    <div>
      <div {...stylex.props(s.dh)}>
        <div {...stylex.props(s.ty)}><span>{kind}</span><span {...stylex.props(s.id)}>{id}</span></div>
        <h2 {...stylex.props(s.h2)}>{n?.[0] ?? (r.info.level === "zip" ? `ZIP ${id}` : id)}</h2>
        <div {...stylex.props(s.where)}>{n?.[1] ?? ""}</div>
      </div>
      <p {...stylex.props(s.lede)}>
        {a.value == null ? <>No published median for {per(r, r.year)}.</> : (
          <>Median gross rent is <b {...stylex.props(s.b)}>{usd(a.value, a.moe)}{a.top ? " or more" : ""}</b> a month{a.moe != null ? ` (${moeUsd(a.moe, a.value)}, ${per(r, r.year)})` : ""}.
            {a.change != null ? <> {a.clear ? "It changed " : "Its change of "}<b {...stylex.props(s.b)}>{pct(a.change)}</b> since {per(r, r.from)} after inflation{a.clear ? "." : " is within the margin of error."}</> : null}</>
        )}
      </p>
      {r.info.level === "nta" ? <p {...stylex.props(s.mth, s.pad)}>Neighborhood medians are grouped medians of the tracts' rent distributions, computed by the pipeline, not published by the Census Bureau.</p> : null}
    </div>
  );
}

function Sources({ ids, boot }: { ids: string[]; boot: Boot }) {
  return (
    <div {...stylex.props(s.blk)}>
      <h3 {...stylex.props(s.h3)}><span>Sources</span><span>refreshed</span></h3>
      <table {...stylex.props(s.table)}>
        <tbody>
          {ids.filter((d) => DATASETS[d] && boot.datasets[d]).map((d, i) => (
            <tr key={d} {...stylex.props(i > 0 && s.ruled)}>
              <td {...stylex.props(s.td)}><a href={DATASETS[d]!.sourceUrl} {...stylex.props(s.a)} target="_blank" rel="noreferrer">{DATASETS[d]!.source}</a></td>
              <td {...stylex.props(s.td, s.v, s.dimText)}>{new Date(boot.datasets[d]!.refreshed_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const dossierStyles = stylex.create({});

const s = stylex.create({
  dh: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "16px" },
  ty: { fontSize: t.sm, color: color.fg3, display: "flex", justifyContent: "space-between" },
  id: { fontSize: t.xs, fontVariantNumeric: "tabular-nums" },
  h2: { marginTop: "6px", marginBottom: "2px", fontSize: t.xl, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  where: { color: color.fg2 },
  lede: { marginTop: 0, marginBottom: 0, paddingInline: "20px", paddingBottom: "18px", fontSize: t.lg, lineHeight: t.lhLede, color: color.fg2, borderBottom: `1px solid ${color.rule}` },
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  blk: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "12px", borderBottom: `1px solid ${color.rule}` },
  h3: { marginTop: 0, marginBottom: "6px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3, display: "flex", justifyContent: "space-between" },
  summary: {
    listStyle: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", fontSize: t.sm, color: color.fg3,
    minHeight: { default: "24px", [media.phone]: "44px" }, alignItems: "center",
    "::-webkit-details-marker": { display: "none" },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  sumL: { color: color.fg2 },
  table: { width: "100%", borderCollapse: "collapse", fontSize: "inherit", color: "inherit", marginTop: "6px" },
  td: { paddingBlock: "6px", paddingInline: 0, textAlign: "left", fontWeight: t.w400, verticalAlign: "middle" },
  ruled: { borderTop: `1px solid ${color.rule}` },
  k: { color: color.fg3, width: "38%" },
  v: { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: "12px" },
  sp: { width: "64px", paddingLeft: "12px" },
  go: { cursor: "pointer", color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  mth: { marginTop: "8px", marginBottom: 0, fontSize: t.sm, color: color.fg3 },
  pad: { paddingInline: "20px", paddingBlock: "12px" },
  dimText: { color: color.fg3, fontSize: t.sm },
  inline: { borderWidth: 0, backgroundColor: "transparent", padding: 0, color: color.fg2, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", cursor: "pointer",
    ":hover": { color: color.fg } },
  a: { color: color.fg2, textDecoration: "none", ":hover": { color: color.fg, textDecoration: "underline" } },
});

void palettes;
