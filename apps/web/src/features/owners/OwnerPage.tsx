// /o/{id}: one owner network (ADR 0013), as a proof sheet. The question the page answers is "why
// are these lots one landlord?", so its body is the evidence: a matrix with a row per lot and a
// column per key, each filled cell a public record that links the lot. Beside it, where the lots
// are on the city, how strongly each key holds them, and the names they are owned under. Hovering
// a column lights the lots that key joins; hovering a row rings its lot. People are never named.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema/format";
import { formatBbl } from "@bludhaven/schema/building";
import { CITY_FRAME, cityXY } from "@bludhaven/schema/owners";
import { useMemo, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { DossierPage, Empty, Facts, Section, pageStyles as ps } from "../dossier/Page";
import { NY_DATE, prettyAddress, prettyOwner } from "../dossier/format";
import type { NetworkView } from "../dossier/types";
import { buildingLine, portfolioVerdict } from "../dossier/networkRecord";
import { BORO_NAME, keyHeads, keyText, linkedBy, networkTitle } from "./words";

const PAGE = 40;
type Sort = "worst" | "homes" | "az";
const SORTS: [Sort, string][] = [["worst", "Worst first"], ["homes", "Most homes"], ["az", "A to Z"]];
/** Columns in the proof sheet: the keys that hold the most lots. The rest are listed beside it. */
const COLS = 7;
/** Where wrong links get reported. The project is open source; corrections are issues. */
const CORRECTIONS = "https://github.com/drewkwak/bludhaven/issues/new?labels=owner-network&title=Owner%20network%20correction";

export function OwnerPage({ v }: { v: NetworkView }) {
  const f = v.file;
  const [shown, setShown] = useState(PAGE);
  const [lot, setLot] = useState<number | null>(null);
  const [key, setKey] = useState<number | null>(null);
  const title = networkTitle(f.name, !!f.office);
  const boros = Object.entries(f.boroughs).sort((a, b) => b[1] - a[1]);
  const where = boros.map(([b]) => BORO_NAME[b] ?? b);
  const linked = linkedBy(f.keys);
  const biggest = f.lots[0];
  const heads = useMemo(() => keyHeads(f.keys), [f.keys]);
  // The proof sheet's columns: keys that join two or more of its lots (a deed joins two companies
  // even when it sits on one lot), most lots first, as the file orders them.
  const cols = useMemo(() => f.keys.map((k, i) => ({ k, i })).filter(({ k }) => k.n >= 2 || k.k === "deed").slice(0, COLS), [f.keys]);
  const maxU = Math.max(1, ...f.lots.map((l) => l[2] ?? 0));
  const deeds = f.keys.some((k) => k.k === "deed");
  const verdict = v.record ? portfolioVerdict(v.record, f.n) : null;
  const worst = v.record?.worst ?? null;
  const lv = v.lotViolations ?? null;
  const [sort, setSort] = useState<Sort>("worst");
  const sorted = useMemo(() => {
    const rows = f.lots.map((l) => ({ l, line: lv ? buildingLine(lv[l[0]] ?? 0, l[2] ?? 0, v.record?.median ?? null) : null }));
    if (!lv || sort === "homes") return rows;
    if (sort === "az") return [...rows].sort((x, y) => (prettyAddress(x.l[1]) ?? x.l[0]).localeCompare(prettyAddress(y.l[1]) ?? y.l[0]));
    // Worst first: the highest rate per home, then the most violations; small lots, which have no rate, after.
    return [...rows].sort((x, y) => (y.line!.rate ?? -1) - (x.line!.rate ?? -1) || (lv[y.l[0]] ?? 0) - (lv[x.l[0]] ?? 0));
  }, [f.lots, lv, sort, v.record?.median]);

  const lede = (
    <>
      <b {...stylex.props(ps.b)}>{count(f.n)}</b> tax lots with <b {...stylex.props(ps.b)}>{count(f.units)}</b> homes
      {where.length ? ` in ${where.length === 1 ? where[0] : `${where.slice(0, -1).join(", ")} and ${where[where.length - 1]}`}` : ""}
      {f.orgs.length > 1 ? <>, under <b {...stylex.props(ps.b)}>{count(f.orgs.length)}</b> owner names</> : null}.
      {linked ? ` City records tie them together: ${linked}${deeds ? ", on HPD registrations and ACRIS deeds" : ", on HPD registrations"}.` : ""}
      {biggest?.[2] ? ` The largest is ${prettyAddress(biggest[1]) ?? formatBbl(biggest[0])}, with ${count(biggest[2])} homes.` : ""}
    </>
  );

  return (
    <DossierPage
      trail={[{ href: "/", label: "New York City" }, { label: "Owner networks" }, { label: title }]}
      kind="Landlord" id="" title={title}
      lede={lede}
      actions={<>
        <a href={`/?net=${f.id}&q=${encodeURIComponent(`Every lot of ${title.replace(/^An /, "an ")}`)}`} {...stylex.props(ps.action)}>Show its lots on the map</a>
        <a href={CORRECTIONS} {...stylex.props(ps.action)} rel="noopener">Report a wrong link</a>
      </>}
      main={
        <>
          {verdict ? (
            // Answer first: how this landlord treats its buildings, in words a first-timer reads on a phone.
            <section aria-label="Its record" {...stylex.props(s.verdict)}>
              <h2 {...stylex.props(s.vHead, verdict.bad === true && s.vBad, verdict.bad === false && s.vGood)}>{verdict.head}</h2>
              <p {...stylex.props(s.vBody)}>{verdict.body}</p>
              {worst ? (
                <p id="worst" {...stylex.props(s.vBody)}>
                  Its worst building is <a href={`/b/${worst.bbl}`} {...stylex.props(s.vA)}>{prettyAddress(worst.address) ?? formatBbl(worst.bbl)}</a>:{" "}
                  {count(worst.violations)} {worst.violations === 1 ? "violation" : "violations"} in 3 years for {count(worst.homes)} {worst.homes === 1 ? "home" : "homes"}.
                </p>
              ) : null}
            </section>
          ) : null}
          <dl {...stylex.props(s.stats)}>
            {[[count(f.n), "tax lots"], [count(f.units), "homes"], [String(boros.length), boros.length === 1 ? "borough" : "boroughs"],
              [count(f.orgs.length), f.orgs.length === 1 ? "owner name" : "owner names"], [count(f.keys.filter((k) => k.n >= 2 || k.k === "deed").length), "links in city records"]].map(([n, k]) => (
              <div key={k} {...stylex.props(s.stat)}><dt {...stylex.props(s.statK)}>{k}</dt><dd {...stylex.props(s.statN)}>{n}</dd></div>
            ))}
          </dl>
          {/* Its buildings, worst first, each with its record in a line: the answer to "which of its
              buildings should I avoid?". The proof sheet below needs a wide screen; on a phone the
              keys that join the lots are listed under "What links them". */}
          <Section title="Its buildings" id="buildings" aside={f.lots.length < f.n ? `largest ${count(f.lots.length)} of ${count(f.n)}` : count(f.n)}>
            {lv ? (
              <div role="group" aria-label="Sort its buildings" {...stylex.props(s.sorts)}>
                {SORTS.map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)} {...stylex.props(s.sortBtn, sort === k && s.sortOn)}>{label}</button>
                ))}
              </div>
            ) : null}
            <ol {...stylex.props(s.list)}>
              {sorted.slice(0, shown).map(({ l: [b, a, u, , org], line }) => (
                <li key={b} {...stylex.props(s.item, b === worst?.bbl && s.worstRow)}>
                  <a href={`/b/${b}`} {...stylex.props(s.itemA)}>
                    <span {...stylex.props(s.itemMain)}>
                      <span {...stylex.props(s.addr)}>{b === worst?.bbl ? <span {...stylex.props(s.worstTag)}>Worst record · </span> : null}{prettyAddress(a) ?? formatBbl(b)}</span>
                      {line ? <span {...stylex.props(s.line, line.tone === "bad" && s.lineBad, line.tone === "good" && s.lineGood)}>{line.text}</span> : null}
                      <span {...stylex.props(s.sub)}>{BORO_NAME[b[0]!]?.replace(/^the /, "")}{org >= 0 ? ` · ${prettyOwner(f.orgs[org]![0])}` : ""}</span>
                    </span>
                    <span {...stylex.props(s.itemN)}>{u ? `${count(u)} ${u === 1 ? "home" : "homes"}` : "no homes"}</span>
                  </a>
                </li>
              ))}
            </ol>
            {shown < sorted.length ? (
              <button type="button" onClick={() => setShown((n) => n + PAGE * 5)} {...stylex.props(s.moreBtn)}>Show {count(Math.min(PAGE * 5, sorted.length - shown))} more</button>
            ) : null}
          </Section>
          <div {...stylex.props(s.wideOnly)}>
          <Section title="Why these lots are one landlord" id="proof"
            aside={f.lots.length < f.n ? `largest ${count(f.lots.length)} of ${count(f.n)} lots` : `${count(f.n)} lots`}
            caption={`Each row is a lot and each column a key it shares with the others: a filled cell is a public record that says so${deeds ? ", an HPD registration or an ACRIS deed" : ", an HPD registration or PLUTO's owner of record"}. Officers are people who sign the registrations; their names, and business addresses that may be homes, are never shown.`}>
            <div {...stylex.props(s.sheetWrap)}>
              <table {...stylex.props(s.sheet)} onMouseLeave={() => setKey(null)}>
                <thead>
                  <tr>
                    <th scope="col" {...stylex.props(s.th, s.thLot)}>Lot</th>
                    <th scope="col" {...stylex.props(s.th, s.thNum)}>Homes</th>
                    {cols.map(({ k, i }) => (
                      <th key={i} scope="col" title={keyText(k)} onMouseEnter={() => setKey(i)} onClick={() => setKey(key === i ? null : i)} {...stylex.props(s.th, s.thKey, key === i && s.thOn)}>
                        <span {...stylex.props(s.head)}>{heads[i]}</span>
                        <span {...stylex.props(s.headN)}>{count(k.n)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {f.lots.slice(0, shown).map(([b, a, u, via, org], r) => (
                    <tr key={b} onMouseEnter={() => setLot(r)} onMouseLeave={() => setLot(null)} {...stylex.props(s.tr, b === worst?.bbl && s.worstRow)}>
                      <th scope="row" {...stylex.props(s.td, s.tdLot)}>
                        <a href={`/b/${b}`} {...stylex.props(s.lotA)}>
                          <span {...stylex.props(s.addr)}>{b === worst?.bbl ? <span {...stylex.props(s.worstTag)}>Worst record · </span> : null}{prettyAddress(a) ?? formatBbl(b)}</span>
                          <span {...stylex.props(s.sub)}>{BORO_NAME[b[0]!]?.replace(/^the /, "")}{org >= 0 ? ` · ${prettyOwner(f.orgs[org]![0])}` : ""}</span>
                        </a>
                      </th>
                      <td {...stylex.props(s.td, s.tdNum)}>
                        {u ? count(u) : "–"}
                        <span aria-hidden="true" {...stylex.props(s.bar)}><span {...stylex.props(s.barIn)} style={{ width: `${Math.round(((u ?? 0) / maxU) * 100)}%` }} /></span>
                      </td>
                      {cols.map(({ i }) => {
                        const on = via.includes(i);
                        return (
                          <td key={i} {...stylex.props(s.td, s.cell, key === i && s.cellCol)}>
                            {on ? <span {...stylex.props(s.on)}><span {...stylex.props(s.sr)}>linked by {heads[i]}</span></span> : <span aria-hidden="true" {...stylex.props(s.off)} />}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {shown < f.lots.length ? (
              <button type="button" onClick={() => setShown((n) => n + PAGE * 5)} {...stylex.props(s.moreBtn)}>Show {count(Math.min(PAGE * 5, f.lots.length - shown))} more lots</button>
            ) : null}
          </Section>
          </div>
        </>
      }
      side={
        <>
          <Footprint v={v} lot={lot} keyAt={key} />
          <Section title="What links them" id="keys" caption="How many of the network's lots each key holds. A business address that may be someone's home is withheld, and so is every person.">
            <ol {...stylex.props(s.keys)}>
              {f.keys.map((k, i) => ({ k, i })).filter(({ k }) => k.n >= 2 || k.k === "deed").slice(0, 10).map(({ k, i }) => (
                <li key={i} onMouseEnter={() => setKey(i)} onMouseLeave={() => setKey(null)} onClick={() => setKey(key === i ? null : i)} {...stylex.props(s.key)}>
                  <span {...stylex.props(s.keyTop)}><span>{keyText(k)}{k.k === "person" || (k.k === "addr" && !k.label) ? <span {...stylex.props(ps.dim)}> · {heads[i]}</span> : null}</span><span {...stylex.props(s.keyN)}>{count(k.n)}</span></span>
                  <span aria-hidden="true" {...stylex.props(s.keyBar)}><span {...stylex.props(s.keyBarIn, key === i && s.keyBarOn)} style={{ width: `${Math.max(2, Math.round((k.n / f.n) * 100))}%` }} /></span>
                </li>
              ))}
            </ol>
          </Section>
          <Section title="Owner names" aside={count(f.orgs.length)} id="orgs" caption="Corporate owners on HPD registrations and owners of record in PLUTO, by how many of the network's lots carry each.">
            {f.orgs.length ? <Facts single rows={f.orgs.slice(0, 12).map(([o, n]) => [prettyOwner(o), count(n)])} /> : <Empty>No organization is named; the lots are linked by addresses and officers.</Empty>}
            {f.orgs.length > 12 ? <p {...stylex.props(s.more)}>and {count(f.orgs.length - 12)} more</p> : null}
          </Section>
          <Section title="Data" id="data" caption={<>HPD multiple dwelling registrations{f.asOf.hpd ? ` through ${NY_DATE(f.asOf.hpd)}` : ""}{f.asOf.acris ? `, ACRIS deeds through ${NY_DATE(f.asOf.acris)}` : ""} and PLUTO{f.asOf.pluto ? ` (${NY_DATE(f.asOf.pluto)})` : ""}. Rebuilt {NY_DATE(v.refreshed)}. Grouping is an inference from public records and can be wrong; one- and two-family homes, co-ops, condominiums and public owners are never included. Method: ADR 0013.</>}>
            <Facts single rows={[["Networks in the city", v.networks != null ? count(v.networks) : "–"], ["Boroughs", boros.map(([b, n]) => `${BORO_NAME[b]?.replace("the ", "") ?? b} ${count(n)}`).join(", ")]]} />
          </Section>
        </>
      }
    />
  );
}

/**
 * Where the lots are: a ring per lot, area by homes, on every tax lot in the city (the grey). The
 * frame fits the network, never tighter than a neighborhood. A hovered key lights its lots.
 */
function Footprint({ v, lot, keyAt }: { v: NetworkView; lot: number | null; keyAt: number | null }) {
  const f = v.file;
  const geom = useMemo(() => {
    const all = f.at.map(([lon, lat, u]) => (lon === 0 ? null : { p: cityXY(lon, lat), u }));
    const pts = all.filter((d) => d !== null);
    if (!pts.length) return null;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const { p: [x, y] } of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const span = Math.min(CITY_FRAME.h, Math.max(x1 - x0, y1 - y0, 220) * 1.18);
    const box = { x: (x0 + x1) / 2 - span / 2, y: (y0 + y1) / 2 - span / 2, s: span };
    const max = Math.max(1, ...pts.map((d) => d.u));
    const dots = all.map((d) => (d ? { x: d.p[0], y: d.p[1], r: span * (0.004 + 0.022 * Math.sqrt(d.u / max)) } : null));
    return { box, dots, placed: pts.length };
  }, [f.at]);
  // Lots the hovered key joins, by row: only listed lots carry their keys in the file.
  const lit = useMemo(() => (keyAt == null ? null : new Set(f.lots.flatMap((l, i) => (l[3].includes(keyAt) ? [i] : [])))), [keyAt, f.lots]);
  if (!geom) return null;
  const { box } = geom;
  const hi = lot != null ? geom.dots[lot] : undefined;
  return (
    <Section title="Where" aside={`${count(geom.placed)} lots placed`} id="where" caption="Each ring is a lot, its area by homes; the grey is every tax lot in the city. North is up.">
      <svg viewBox={`${box.x} ${box.y} ${box.s} ${box.s}`} role="img" aria-label={`Map of the network's ${geom.placed} lots`} {...stylex.props(s.fp)}>
        {v.ground ? <image href={v.ground} x={0} y={0} width={CITY_FRAME.w} height={CITY_FRAME.h} preserveAspectRatio="none" /> : null}
        {v.city ? <image href={v.city} x={0} y={0} width={CITY_FRAME.w} height={CITY_FRAME.h} preserveAspectRatio="none" {...stylex.props(s.lots)} /> : null}
        {geom.dots.map((d, i) => (d ? (
          <circle key={i} cx={d.x} cy={d.y} r={d.r} vectorEffect="non-scaling-stroke" {...stylex.props(s.dot, lit && (lit.has(i) ? s.dotLit : s.dotDim))} />
        ) : null))}
        {hi ? <circle cx={hi.x} cy={hi.y} r={hi.r + box.s * 0.012} vectorEffect="non-scaling-stroke" {...stylex.props(s.dotHi)} /> : null}
      </svg>
    </Section>
  );
}

const s = stylex.create({
  verdict: { paddingBlock: "20px", borderBottom: `1px solid ${color.rule}`, display: "flex", flexDirection: "column", gap: "8px" },
  vHead: { margin: 0, fontSize: t.xl, fontWeight: t.w500, color: color.fg, letterSpacing: t.trackTitle },
  vBad: { color: color.worse },
  vGood: { color: color.better },
  vBody: { margin: 0, fontSize: t.md, color: color.fg2, lineHeight: t.lh, maxWidth: "64ch" },
  vA: { color: color.fg, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" },
  worstRow: { backgroundColor: color.worseTint },
  worstTag: { color: color.worse },
  sorts: { display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px" },
  sortBtn: { backgroundColor: "transparent", color: color.fg2, fontSize: t.sm, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2,
    borderRadius: "999px", paddingBlock: "6px", paddingInline: "12px", minHeight: "32px", cursor: "pointer", ":hover": { color: color.fg } },
  sortOn: { color: color.fg, backgroundColor: color.raise, borderColor: color.fg3 },
  line: { fontSize: t.sm, color: color.fg2 },
  lineBad: { color: color.worse },
  lineGood: { color: color.better },
  wideOnly: { display: { default: "block", [media.phone]: "none" } },
  list: { listStyle: "none", margin: 0, padding: 0 },
  item: { borderBottom: `1px solid ${color.rule}` },
  itemA: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", paddingBlock: "10px", minHeight: "44px",
    color: color.fg, textDecoration: "none", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  itemMain: { display: "flex", flexDirection: "column", minWidth: 0 },
  itemN: { flexShrink: 0, fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  stats: { display: "grid", gridTemplateColumns: { default: "repeat(5, minmax(0, 1fr))", [media.phone]: "repeat(2, minmax(0, 1fr))" }, gap: "16px",
    marginBlock: 0, paddingBlock: "20px", borderBottom: `1px solid ${color.rule}` },
  stat: { display: "flex", flexDirection: "column-reverse", gap: "2px", minWidth: 0 },
  statN: { margin: 0, fontSize: t.xl, fontWeight: t.w500, color: color.fg, fontVariantNumeric: "tabular-nums", letterSpacing: t.trackTitle },
  statK: { fontSize: t.sm, color: color.fg3 },
  sheetWrap: { overflowX: "auto", marginInline: "-2px" },
  sheet: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontVariantNumeric: "tabular-nums",
    // Between phone and wide (about 900 to 1240) the column is narrower than seven keys at full width:
    // the key and Homes columns narrow instead of the table scrolling sideways (QA, Nov 30: 48 px at 900).
    minWidth: { default: "560px", [media.narrow]: 0 } },
  th: { fontWeight: t.w400, fontSize: t.xs, color: color.fg3, textAlign: "left", paddingBottom: "8px", borderBottom: `1px solid ${color.rule2}`, verticalAlign: "bottom" },
  thLot: { width: "auto" },
  thNum: { width: { default: "76px", [media.narrow]: "64px" }, textAlign: "right", paddingRight: "14px" },
  thKey: { width: { default: "68px", [media.narrow]: "48px" }, textAlign: "center", cursor: "default", transitionProperty: "color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  thOn: { color: color.fg },
  head: { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: t.lhTight, color: color.fg2, overflowWrap: "break-word", hyphens: "manual" },
  headN: { display: "block", marginTop: "2px" },
  tr: { ":hover": { backgroundColor: color.raise } },
  td: { borderBottom: `1px solid ${color.rule}`, paddingBlock: "7px", verticalAlign: "middle" },
  tdLot: { fontWeight: t.w400, textAlign: "left", minWidth: 0, overflow: "hidden" },
  lotA: { display: "flex", flexDirection: "column", minWidth: 0, color: color.fg, textDecoration: "none", paddingLeft: "2px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  addr: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: t.md },
  sub: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: t.xs, color: color.fg3 },
  tdNum: { textAlign: "right", paddingRight: "14px", color: color.fg, fontSize: t.md },
  bar: { display: "block", height: "2px", marginTop: "4px", marginLeft: "auto", width: "48px", backgroundColor: color.rule },
  barIn: { display: "block", height: "2px", backgroundColor: color.fg3 },
  cell: { textAlign: "center", transitionProperty: "background-color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  cellCol: { backgroundColor: color.raise },
  on: { display: "inline-block", width: "11px", height: "11px", borderRadius: "2px", backgroundColor: color.ice, verticalAlign: "middle" },
  off: { display: "inline-block", width: "3px", height: "3px", borderRadius: "50%", backgroundColor: color.rule2, verticalAlign: "middle" },
  sr: { position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
  moreBtn: { marginTop: "12px", backgroundColor: "transparent", borderWidth: 0, borderStyle: "none", padding: 0, color: color.fg2, fontSize: t.sm, cursor: "pointer",
    borderBottom: `1px solid ${color.rule2}`, ":hover": { color: color.fg } },
  keys: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "10px" },
  key: { display: "flex", flexDirection: "column", gap: "5px", fontSize: t.sm, color: color.fg2 },
  keyTop: { display: "flex", justifyContent: "space-between", gap: "12px" },
  keyN: { color: color.fg, fontVariantNumeric: "tabular-nums", flexShrink: 0 },
  keyBar: { display: "block", height: "3px", backgroundColor: color.raise },
  keyBarIn: { display: "block", height: "3px", backgroundColor: color.fg3, transitionProperty: "background-color", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  keyBarOn: { backgroundColor: color.ice },
  more: { marginTop: "6px", marginBottom: 0, fontSize: t.xs, color: color.fg3 },
  // The tax-lot layer is drawn dark for a bare panel; on the borough ground it is lifted to read above the land.
  lots: { filter: "brightness(1.9)" },
  fp: { display: "block", width: "100%", height: "auto", aspectRatio: "1", backgroundColor: color.void },
  dot: { fill: color.ice, fillOpacity: 0.14, stroke: color.ice, strokeOpacity: 0.85, strokeWidth: 1,
    transitionProperty: "fill-opacity, stroke-opacity", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  dotLit: { fillOpacity: 0.5, strokeOpacity: 1 },
  dotDim: { fillOpacity: 0.03, strokeOpacity: 0.2 },
  dotHi: { fill: "none", stroke: color.fg, strokeWidth: 1.5 },
});
