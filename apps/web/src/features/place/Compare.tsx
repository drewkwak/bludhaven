// Compare (interaction model v4, flow 5): shift-click a second area. The dossier splits into one
// column per area plus a difference, and a rent difference within the combined margin of error is
// said to be no clear difference, never a gap. For tracts, every dataset's latest count from the
// Around index comes next, largest first.
import * as stylex from "@stylexjs/stylex";
import { Fragment, lazy, Suspense, useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, pct, usd, signed } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import { comparable } from "./comparable";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import {
  acsRentCap,
  districtRent,
  type DistrictRent,
  type PumsRentSet,
} from "./pumsRent";

// Loads on demand: Compare only shows after a second shift-click.
const CompareTrend = lazy(() =>
  import("./CompareTrend").then((m) => ({ default: m.CompareTrend })),
);

type Around = Record<string, [number, number, number | null]>;

export function CompareDossier({
  boot,
  r,
  fr,
  places,
  ids,
  nav,
}: {
  boot: Boot;
  r: Resolved;
  fr: Frame | undefined;
  places: Places | undefined;
  ids: { kind: string; id: string }[];
  nav: Nav;
}) {
  const [around, setAround] = useState<(Around | null)[]>([]);
  const key = ids.map((x) => x.id).join();
  useEffect(() => {
    let dead = false;
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "around");
      const rows = await Promise.all(
        ids.map((x) =>
          m?.profiles &&
          (
            (m.headline as { levels?: string[] } | undefined)?.levels ?? [
              "tract",
            ]
          ).includes(x.kind)
            ? pubJson<Around>(`${m.profiles}${x.kind}/${x.id}.json`).catch(
                () => null,
              )
            : Promise.resolve(null),
        ),
      );
      if (!dead) setAround(rows);
    })().catch(() => {
      if (!dead) setAround(ids.map(() => null));
    });
    return () => {
      dead = true;
    };
  }, [key]);

  // Rent without the cap: each tract's or neighborhood's community district, from ACS microdata.
  const [district, setDistrict] = useState<(DistrictRent | null)[]>([]);
  useEffect(() => {
    let dead = false;
    if (!boot.root.datasets.pumsrent) return;
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "pumsrent");
      const set = m?.files?.set
        ? await pubJson<PumsRentSet>(m.files.set)
        : null;
      if (!dead)
        setDistrict(
          ids.map((x) =>
            set && (x.kind === "tract" || x.kind === "nta")
              ? districtRent(set, x.kind, x.id)
              : null,
          ),
        );
    })().catch(() => {
      if (!dead) setDistrict([]);
    });
    return () => {
      dead = true;
    };
  }, [key]);

  const name = (x: { kind: string; id: string }) => {
    const tr = places?.tract[x.id];
    if (tr)
      return {
        title: tr[0].replace("Census tract", "Tract"),
        sub: places?.nta[tr[1]]?.[0] ?? tr[2],
      };
    if (places?.nta[x.id])
      return { title: places.nta[x.id]![0], sub: places.nta[x.id]![1] };
    return { title: x.kind === "zip" ? `ZIP ${x.id}` : x.id, sub: "" };
  };
  const idx = ids.map((x) => fr?.ids.indexOf(x.id) ?? -1);
  const area = (i: number) =>
    idx[i]! >= 0 && fr ? fr.areas[idx[i]!] : undefined;
  const two = ids.length === 2;
  const per = r.info.entry.periods[r.year] ?? String(r.year);

  // Rent amount and change, with the margin test on the difference (two areas only).
  const rentRow = (() => {
    const vals = ids.map((_, i) => area(i));
    const a = vals[0],
      b = vals[1];
    let diff: string | undefined;
    let clear = true;
    if (two && a?.value != null && b?.value != null) {
      const d = b.value - a.value;
      const moe = Math.sqrt((a.moe ?? 0) ** 2 + (b.moe ?? 0) ** 2);
      clear = Math.abs(d) > moe;
      diff = clear
        ? `${signed(d).replace(/^(\D?)/, "$1$")}`
        : "no clear difference";
    }
    return {
      vals: vals.map((v) => (v?.value != null ? usd(v.value, v.moe) : "–")),
      moes: vals.map((v) => (v?.moe ? `± ${usd(v.moe).slice(1)}` : "")),
      diff,
      clear,
    };
  })();

  const datasets = (() => {
    const seen = new Map<string, number>();
    for (const row of around)
      for (const [ds, [, n]] of Object.entries(row ?? {}))
        if (comparable(ds)) seen.set(ds, Math.max(seen.get(ds) ?? 0, n));
    return [...seen.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([ds]) => ds)
      .slice(0, 12);
  })();

  return (
    <div>
      <div {...stylex.props(s.head)}>
        <div {...stylex.props(s.ty)}>
          Compare{" "}
          <button
            type="button"
            onClick={() => nav({ sel: [] }, { push: true })}
            {...stylex.props(s.clear)}
          >
            Clear
          </button>
        </div>
        <p {...stylex.props(s.tip)}>
          Shift-click another area to add it, or a compared one to take it out.
        </p>
      </div>
      <div {...stylex.props(s.pad)}>
        {district.some((d) => d?.here.recent)
          ? (() => {
              const rows = ids.map((x, i) => {
                const c = district[i]?.here.recent;
                return {
                  id: x.id,
                  name: name(x).title,
                  v: c?.[0] ?? null,
                  m: c?.[1] ?? null,
                  open: false,
                };
              });
              const [a, b] = [district[0], district[1]];
              const same = two && a && b && a.puma === b.puma;
              const ca = a?.here.recent,
                cb = b?.here.recent;
              const gap = two && !same && ca && cb ? cb[0]! - ca[0]! : null;
              const clearGap =
                gap != null &&
                Math.abs(gap) > Math.hypot(ca![1] ?? 0, cb![1] ?? 0);
              return (
                <>
                  <Intervals
                    title={`Rent for renters who moved in within two years, by community district, ${district.find((d) => d)?.year ?? ""}`}
                    fmt={(v) => usd(v)}
                    rows={rows}
                  />
                  {same ? (
                    <p {...stylex.props(s.verdict, s.unclear)}>
                      Both are in the same community district, the finest area
                      the uncapped figures cover.
                    </p>
                  ) : gap != null ? (
                    <p {...stylex.props(s.verdict, !clearGap && s.unclear)}>
                      {clearGap
                        ? `${name(ids[1]!).title}'s district is ${usd(Math.abs(gap))} ${gap < 0 ? "lower" : "higher"}, beyond the combined margin of error.`
                        : "No clear difference between the two districts: the gap is within the combined margin of error."}
                    </p>
                  ) : null}
                </>
              );
            })()
          : null}
        <Intervals
          title={`Median rent, ${per}`}
          fmt={(v) => usd(v)}
          rows={ids.map((x, i) => {
            const a = area(i);
            return {
              id: x.id,
              name: name(x).title,
              v: a?.value ?? null,
              m: a?.moe ?? null,
              open: a?.top ?? false,
              text: a?.top ? `${usd(acsRentCap(r.year))}+` : undefined,
            };
          })}
        />
        {two && rentRow.diff ? (
          <p {...stylex.props(s.verdict, !rentRow.clear && s.unclear)}>
            {rentRow.clear
              ? `${name(ids[1]!).title} is ${rentRow.diff.replace(/^[+−-]/, "")} ${rentRow.diff.startsWith("−") || rentRow.diff.startsWith("-") ? "lower" : "higher"}, beyond the combined margin of error.`
              : "No clear difference: the gap is smaller than the two margins of error combined."}
          </p>
        ) : null}
        {r.lens === "change" ? (
          <Intervals
            title={`Rent change since ${r.info.entry.periods[r.from] ?? r.from}, after inflation`}
            fmt={(v) => pct(v, 0)}
            fmtM={(m) => `${Math.round(m)} pts`}
            zero
            rows={ids.map((x, i) => {
              const a = area(i);
              return {
                id: x.id,
                name: name(x).title,
                v: a?.change ?? null,
                m: a?.changeMoe ?? null,
                open: false,
                dashed: a?.change != null && !a.clear,
              };
            })}
          />
        ) : null}
        <Suspense fallback={null}>
          <CompareTrend
            r={r}
            ids={ids.map((x) => x.id)}
            names={ids.map((x) => name(x).title)}
            nav={nav}
          />
        </Suspense>
      </div>
      {datasets.length ? (
        <div {...stylex.props(s.scroll)}>
          <table {...stylex.props(s.table)}>
            <thead>
              <tr>
                <th {...stylex.props(s.th, s.rowh, s.yr)}>Records</th>
                {ids.map((x) => (
                  <th key={x.id} {...stylex.props(s.th)}>
                    <button
                      type="button"
                      onClick={() =>
                        nav({ sel: [`${x.kind}:${x.id}`] }, { push: true })
                      }
                      {...stylex.props(s.name)}
                    >
                      {name(x).title}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {datasets.map((ds) => {
                const ns = around.map((row) => row?.[ds]?.[1] ?? 0);
                const year = around.map((row) => row?.[ds]?.[0]).find((y) => y);
                const top = Math.max(1, ...ns);
                return (
                  <Fragment key={ds}>
                    <tr>
                      <td colSpan={ids.length + 1} {...stylex.props(s.dsRow)}>
                        <button
                          type="button"
                          onClick={() =>
                            nav(
                              { layers: [ds, "boro"], cat: undefined },
                              { push: true },
                            )
                          }
                          {...stylex.props(s.ds)}
                        >
                          {LAYER_INFO[ds]!.name}
                        </button>
                      </td>
                    </tr>
                    <tr>
                      <td {...stylex.props(s.td, s.rowh, s.yr)}>{year}</td>
                      {ns.map((n, i) => (
                        <td key={i} {...stylex.props(s.td, s.v)}>
                          {count(n)}
                          <i
                            aria-hidden="true"
                            {...stylex.props(
                              s.cbar,
                              n === top &&
                                ns.filter((x) => x === top).length === 1 &&
                                s.cbarTop,
                            )}
                            style={{ width: `${(n / top) * 100}%` }}
                          />
                        </td>
                      ))}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      <p {...stylex.props(s.note)}>
        Rent is the ACS 5-year median; the whisker is its 90% margin of error,
        and a hollow dot with a dashed whisker is a change within its margin. A
        difference smaller than the two margins combined is no clear difference.
        {datasets.length
          ? ` Counts are each dataset's latest full year in that area, with a bar against the largest in the row; areas differ in size, so compare like with like.${ids.some((x) => x.kind === "zip") ? " For ZIPs, tract datasets are summed over the tracts whose center is in the ZIP." : ""}`
          : ""}
      </p>
    </div>
  );
}

/**
 * Each area's estimate as a dot with its 90% margin as a whisker, on one shared axis. Overlapping
 * whiskers do not by themselves mean no difference; the sentence under the plot does the real test.
 */
function Intervals({
  title,
  rows,
  fmt,
  fmtM = fmt,
  zero = false,
}: {
  title: string;
  fmt: (v: number) => string;
  fmtM?: (m: number) => string;
  zero?: boolean;
  /** `text` replaces the formatted value, as for a capped median ("$3,500+"). */
  rows: {
    id: string;
    name: string;
    v: number | null;
    m: number | null;
    open: boolean;
    dashed?: boolean;
    text?: string;
  }[];
}) {
  const have = rows.filter((r) => r.v != null);
  if (!have.length) return null;
  let lo = Math.min(...have.map((r) => r.v! - (r.m ?? 0))),
    hi = Math.max(...have.map((r) => r.v! + (r.m ?? 0)));
  if (zero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  const pad = (hi - lo) * 0.08 || 1;
  lo -= pad;
  hi += pad;
  const X = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <figure
      {...stylex.props(s.iv)}
      aria-label={`${title}: ${have.map((r) => `${r.name} ${fmt(r.v!)}${r.m ? ` plus or minus ${fmt(r.m)}` : ""}`).join("; ")}`}
    >
      <figcaption {...stylex.props(s.ivTitle)}>{title}</figcaption>
      {rows.map((r) => (
        <div key={r.id} {...stylex.props(s.ivRow)}>
          <span {...stylex.props(s.ivName)}>{r.name}</span>
          <span {...stylex.props(s.ivTrack)}>
            {zero && lo < 0 && hi > 0 ? (
              <i {...stylex.props(s.ivZero)} style={{ left: X(0) }} />
            ) : null}
            {r.v != null ? (
              <>
                {r.m ? (
                  <i
                    {...stylex.props(s.ivWhisk, r.dashed && s.ivDashed)}
                    style={{
                      left: X(r.v - r.m),
                      width: `calc(${X(r.open ? hi : r.v + r.m)} - ${X(r.v - r.m)})`,
                    }}
                  />
                ) : null}
                <i
                  {...stylex.props(s.ivDot, r.dashed && s.ivDotOpen)}
                  style={{ left: X(r.v) }}
                />
              </>
            ) : null}
          </span>
          <span {...stylex.props(s.ivVal)}>
            {r.text ?? (r.v != null ? fmt(r.v) : "–")}
            {r.m && !r.text ? (
              <span {...stylex.props(s.sub)}>± {fmtM(r.m)}</span>
            ) : null}
          </span>
        </div>
      ))}
    </figure>
  );
}

const s = stylex.create({
  pad: { paddingInline: "20px" },
  iv: { margin: 0, paddingBlock: "10px", borderTop: `1px solid ${color.rule}` },
  ivTitle: { fontSize: t.sm, color: color.fg3, marginBottom: "6px" },
  ivRow: {
    display: "grid",
    gridTemplateColumns: "96px minmax(0,1fr) 72px",
    alignItems: "center",
    columnGap: "12px",
    minHeight: "30px",
  },
  ivName: {
    fontSize: t.sm,
    color: color.fg2,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  ivTrack: {
    position: "relative",
    height: "14px",
    borderBottom: `1px solid ${color.rule}`,
  },
  ivZero: {
    position: "absolute",
    top: "-4px",
    bottom: "-4px",
    width: "1px",
    backgroundColor: color.rule2,
  },
  ivWhisk: {
    position: "absolute",
    top: "6px",
    height: "2px",
    backgroundColor: color.fg3,
  },
  ivDashed: {
    backgroundColor: "transparent",
    backgroundImage: `repeating-linear-gradient(90deg, ${color.fg3} 0 3px, transparent 3px 5px)`,
  },
  ivDot: {
    position: "absolute",
    top: "3px",
    width: "8px",
    height: "8px",
    marginLeft: "-4px",
    borderRadius: "50%",
    backgroundColor: color.fg,
  },
  ivDotOpen: {
    backgroundColor: color.panel,
    boxShadow: `inset 0 0 0 1.5px ${color.fg}`,
  },
  ivVal: {
    textAlign: "right",
    fontSize: t.md,
    color: color.fg,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  verdict: {
    margin: "0 0 8px",
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: 1.45,
  },
  dsRow: { paddingTop: "8px", paddingBottom: 0 },
  yr: { fontSize: t.xs, color: color.fg3, width: "44px" },
  cbar: {
    display: "block",
    height: "2px",
    marginTop: "3px",
    marginLeft: "auto",
    backgroundColor: color.rule2,
  },
  cbarTop: { backgroundColor: color.fg3 },
  head: { paddingTop: "18px", paddingInline: "20px", paddingBottom: "6px" },
  ty: {
    fontSize: t.sm,
    color: color.fg3,
    display: "flex",
    justifyContent: "space-between",
  },
  clear: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    fontSize: t.sm,
    color: { default: color.fg3, ":hover": color.fg },
    cursor: "pointer",
  },
  tip: { margin: "4px 0 0", fontSize: t.sm, color: color.fg3 },
  scroll: { overflowX: "auto", paddingInline: "20px" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: t.md },
  th: {
    textAlign: "right",
    verticalAlign: "bottom",
    fontWeight: t.w400,
    paddingBlock: "8px",
    paddingLeft: "10px",
    borderBottom: `1px solid ${color.rule2}`,
  },
  rowh: { textAlign: "left", paddingLeft: 0, color: color.fg2 },
  diffH: { color: color.fg3, fontSize: t.sm },
  name: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    color: { default: color.fg, ":hover": color.ice },
    fontSize: t.md,
    fontWeight: t.w500,
    cursor: "pointer",
    textAlign: "right",
  },
  sub: {
    display: "block",
    fontSize: t.xs,
    color: color.fg3,
    fontWeight: t.w400,
  },
  td: {
    paddingBlock: "6px",
    borderBottom: `1px solid ${color.rule}`,
    verticalAlign: "top",
  },
  v: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    paddingLeft: "10px",
    color: color.fg,
    whiteSpace: "nowrap",
  },
  unclear: { color: color.fg3, fontSize: t.sm, whiteSpace: "normal" },
  ds: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    textAlign: "left",
    fontSize: t.md,
    color: { default: color.fg2, ":hover": color.fg },
    cursor: "pointer",
  },
  note: {
    margin: 0,
    paddingInline: "20px",
    paddingBlock: "10px 16px",
    fontSize: t.sm,
    color: color.fg3,
    lineHeight: 1.45,
  },
});
