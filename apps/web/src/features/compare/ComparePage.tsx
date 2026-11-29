// /compare: homes (or any places) side by side. One column per entity, one row per measure, and a
// last column that says which reads better only when the gap beats chance. Every number links to
// the records behind it: the building's monthly strip, or the map with that dataset on the area.
// Area figures are labeled with the area they belong to, so a tract's count never passes for the
// building's own. Nothing animates on load; rows answer hover with a quick tint.
import * as stylex from "@stylexjs/stylex";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { count, usd } from "@bludhaven/schema/format";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { lotOfBin } from "../../routes/compare";
import { ordinal } from "../dossier/stand";
import { entityStr, MAX_ENTITIES, type EntityRef } from "./grammar";

import { better, gapSentence, rowVerdict, timesText, type Cell, type Verdict } from "./resolve";
import type { CompareEntity, CompareRow, CompareView, SchoolInfo } from "./data.server";

const LETTERS = ["A", "B", "C", "D"];
const REGISTRY = "https://criminaljustice.ny.gov/sex-offender-registry-search";

const rate = (v: number) => (v >= 100 ? count(v) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v === 0 ? "0" : v.toFixed(2));
const GRAIN_WORD = { lot: "this building", tract: "tract", nta: "neighborhood", zip: "ZIP" } as const;

export function ComparePage({ v, e, m }: { v: CompareView | null; e: string; m: string }) {
  const entities = v?.entities ?? [];
  const refs = entities.map((x) => x.ref);
  const href = (es: EntityRef[]) => `/compare?e=${es.map(entityStr).join(",")}${m !== "home" ? `&m=@${m}` : ""}`;
  const cols = Math.max(2, entities.length + (entities.length < MAX_ENTITIES && entities.length < 2 ? 1 : 0));
  const title = entities.length >= 2 ? entities.map((x) => x.title).join(" vs ") : entities.length === 1 ? `${entities[0]!.title} vs …` : "Compare two homes";
  const verdicts = v ? v.groups.flatMap((g) => g.rows.map((r) => ({ r, vd: rowVerdict(r.cells) }))) : [];

  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}><i aria-hidden="true" {...stylex.props(s.mark)} />bludhaven</a>
        <span {...stylex.props(s.crumb)}>Compare</span>
        <a href="/" {...stylex.props(s.topLink)}>Search the city</a>
      </header>
      <main {...stylex.props(s.main)}>
        <section {...stylex.props(s.ident)}>
          <div {...stylex.props(s.kind)}>{v?.preset.title ?? "Choosing a home"}</div>
          <h1 {...stylex.props(s.h1)}>{title}</h1>
          <p {...stylex.props(s.lede)}>{entities.length >= 2 ? <Summary entities={entities} rows={verdicts} /> : e ? "Add a second address to see them side by side." : "Pick two addresses. Every record the city publishes about each building and the blocks around it, side by side, with the records behind each number one click away."}</p>
        </section>

        <div role="table" aria-label="Side by side" {...stylex.props(s.table)} style={{ gridTemplateColumns: `minmax(180px, 220px) repeat(${cols}, minmax(0, 1fr)) minmax(120px, 150px)` }}>
          <div role="row" {...stylex.props(s.headRow)}>
            <div role="columnheader" {...stylex.props(s.corner)} />
            {entities.map((x, i) => (
              <div role="columnheader" key={x.key} {...stylex.props(s.head)}>
                <EntityHead x={x} letter={LETTERS[i]!} remove={href(refs.filter((_, j) => j !== i))} />
              </div>
            ))}
            {entities.length < cols ? (
              <div role="columnheader" {...stylex.props(s.head)}><AddHome refs={refs} m={m} /></div>
            ) : null}
            <div role="columnheader" {...stylex.props(s.head, s.verdictHead)}>{entities.length < MAX_ENTITIES && entities.length >= 2 ? <AddHome refs={refs} m={m} compact /> : null}</div>
          </div>

          {v && entities.some((x) => x.near) ? <NearRows entities={entities} cols={cols} /> : null}
          {v && entities.length ? v.groups.map((g) => (
            <div role="rowgroup" key={g.title} {...stylex.props(s.group)}>
              <div role="row" {...stylex.props(s.groupRow)}>
                {g.title === "The building" && v.lotWindow ? <>
                  <div role="rowheader" {...stylex.props(s.groupTitle)}>{g.title}</div>
                  <div {...stylex.props(s.groupAside)}>A building's own records: {v.lotWindow.replace("12 months", "the 12 months")}. Area figures: the latest full year.</div>
                </> : <div role="rowheader" {...stylex.props(s.groupTitle, s.groupTitleFull)}>{g.title}</div>}
              </div>
              {g.rows.map((r) => <Row key={r.def.id} r={r} cols={cols} />)}
            </div>
          )) : null}
        </div>

        {entities.length ? (
          <section {...stylex.props(s.notes)} aria-label="Also check">
            <div {...stylex.props(s.note)}>
              <h2 {...stylex.props(s.h2)}>Sex offender registry</h2>
              <p {...stylex.props(s.p)}>
                New York publishes its registry of level 2 and level 3 offenders only through its own search, and the law limits passing that information on,
                so bludhaven does not copy it. Search by ZIP code{entities.some((x) => x.zip) ? ` (${[...new Set(entities.map((x) => x.zip).filter(Boolean))].join(", ")})` : ""} on the state's site:
              </p>
              <a href={REGISTRY} target="_blank" rel="noopener noreferrer" {...stylex.props(s.action)}>Search the New York State registry</a>
            </div>
            {v?.preset.notYet.length ? (
              <div {...stylex.props(s.note)}>
                <h2 {...stylex.props(s.h2)}>Not in the data yet</h2>
                <ul {...stylex.props(s.list)}>{v.preset.notYet.map((x) => <li key={x}>{x}</li>)}</ul>
                <p {...stylex.props(s.p)}>These are being added; each will appear here as its own row when it is published.</p>
              </div>
            ) : null}
            <div {...stylex.props(s.note)}>
              <h2 {...stylex.props(s.h2)}>How to read this</h2>
              <p {...stylex.props(s.p)}>
                A building's rows count its own records, per 1,000 of its homes. Crime, crashes, noise and the rest are published for census tracts, so two homes
                in the same tract share those numbers; they are per 1,000 residents (ACS), which overstates places where many people work or visit but few live,
                like Midtown. The last column names the home with fewer only when the gap is bigger than chance would give for counts this size (a 95% test);
                otherwise it says so. The tick under an area figure is where that area sits among all of the city's, with the middle mark for the typical one.
                Distances are in a straight line, so a walk is usually a little longer.
              </p>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

function Summary({ entities, rows }: { entities: CompareEntity[]; rows: { r: CompareRow; vd: Verdict | null }[] }) {
  const wins = entities.map(() => 0);
  let even = 0, shared = 0;
  const gaps: { r: CompareRow; vd: Extract<Verdict, { kind: "apart" }> }[] = [];
  for (const { r, vd } of rows) {
    if (!vd) continue;
    if (vd.kind === "same-area") { shared++; continue; }
    if (vd.kind !== "apart") { even++; continue; }
    const b = better(vd, r.def.polarity);
    if (b != null) { wins[b]!++; gaps.push({ r, vd }); }
  }
  if (entities.length !== 2) return <>Each column is one place. The last column only speaks for two.</>;
  gaps.sort((a, b) => b.vd.times - a.vd.times);
  const [a, b] = entities;
  const top = gaps.slice(0, 2);
  return (
    <>
      <B>{a!.title}</B> has fewer problems on <B>{wins[0]}</B> {wins[0] === 1 ? "measure" : "measures"} and <B>{b!.title}</B> on <B>{wins[1]}</B>
      {even ? <>; {even} {even === 1 ? "is" : "are"} too close to call</> : null}
      {shared ? <>, and {shared} {shared === 1 ? "is" : "are"} the same area for both</> : null}.
      {top.length ? <> The widest {top.length === 1 ? "gap" : "gaps"}: {top.map((g, i) => (
        <span key={g.r.def.id}>{i ? "; " : ""}{gapSentence(entities, g.r, g.vd)}</span>
      ))}.</> : null}
    </>
  );
}

const B = ({ children }: { children: ReactNode }) => <b {...stylex.props(s.b)}>{children}</b>;

function EntityHead({ x, letter, remove }: { x: CompareEntity; letter: string; remove: string }) {
  const facts = x.lot ? [x.lot.year ? `Built ${x.lot.year}` : null, x.lot.homes != null ? `${count(x.lot.homes)} ${x.lot.homes === 1 ? "home" : "homes"}` : null, x.lot.kind].filter(Boolean).join(" · ") : null;
  return (
    <div {...stylex.props(s.ent)}>
      <div {...stylex.props(s.entTop)}>
        <span aria-hidden="true" {...stylex.props(s.letter)}>{letter}</span>
        <a href={remove} aria-label={`Remove ${x.title}`} {...stylex.props(s.remove)}>Remove</a>
      </div>
      <a href={x.href} {...stylex.props(s.entTitle)}>{x.title}</a>
      <div {...stylex.props(s.dim)}>{x.where}</div>
      {facts ? <div {...stylex.props(s.fact)}>{facts}</div> : null}
      {x.lot ? (
        <div {...stylex.props(s.fact)}>
          {x.lot.network ? <>Landlord network: <a href={`/o/${x.lot.network.id}`} {...stylex.props(s.a)}>{x.lot.network.name}</a>, {count(x.lot.network.lots)} lots</>
            : x.lot.owner ? <>Owner: {x.lot.owner}</>
            : x.lot.ownerHidden ? <span {...stylex.props(s.dim)}>Owner not shown for small homes</span> : null}
        </div>
      ) : null}
      {x.rent ? (
        <div {...stylex.props(s.fact)}>
          Rent in the {x.rent.level === "nta" ? "neighborhood" : x.rent.level === "zip" ? "ZIP" : "tract"}: <B>{usd(x.rent.v, x.rent.m)}</B>
          {x.rent.m ? <span {...stylex.props(s.dim)}> ± {usd(x.rent.m)}</span> : null}
          <span {...stylex.props(s.dim)}> · {x.rent.period}{x.rent.pctile != null ? ` · ${ordinal(Math.min(99, Math.max(1, x.rent.pctile)))} percentile` : ""}</span>
        </div>
      ) : null}
      {x.missing ? <div {...stylex.props(s.warn)}>{x.missing}</div> : null}
    </div>
  );
}

const LEVEL = { es: "Elementary school zone", ms: "Middle school zone", hs: "High school zone" } as const;
/** About 80 m a minute, rounded to whole minutes: a walk, not a promise. */
const walk = (m: number) => (m < 40 ? "on the spot" : `${count(m)} m · ${Math.max(1, Math.round(m / 80))} min walk`);

/** Where each home sits: its zoned schools and the nearest subway and parks (lotfacts). */
function NearRows({ entities, cols }: { entities: CompareEntity[]; cols: number }) {
  const rows: { label: string; note?: string; cell: (x: CompareEntity) => ReactNode; dist?: (x: CompareEntity) => number | null }[] = [
    ...(["es", "ms", "hs"] as const).map((lv) => ({
      label: LEVEL[lv],
      ...(lv === "hs" ? { note: "Most high schools admit citywide; a zoned high school is a guaranteed option, not the only one." } : {}),
      cell: (x: CompareEntity) => {
        const z = x.near?.schools.find((s0) => s0.level === lv);
        if (!x.near) return null;
        if (!z || !z.dbns.length) return <span {...stylex.props(s.dim)}>{z?.remark ?? "No zoned school"}</span>;
        if (!z.info.length) return <><span {...stylex.props(s.num)}>{z.dbns.join(", ")}</span>{z.remark ? <span {...stylex.props(s.sub)}>{z.remark}</span> : null}</>;
        return <>{z.info.map((sc) => <SchoolLine key={sc.dbn} sc={sc} hs={lv === "hs"} />)}{z.remark ? <span {...stylex.props(s.sub)}>{z.remark}</span> : null}</>;
      },
    })),
    { label: "Nearest subway entrance", cell: (x) => x.near?.station ? <><span {...stylex.props(s.num)}>{x.near.station.name}</span><span {...stylex.props(s.sub)}>{x.near.station.routes} · {walk(x.near.station.m)}</span></> : x.near ? <span {...stylex.props(s.dim)}>None within 5 km</span> : null,
      dist: (x) => x.near?.station?.m ?? null },
    { label: "Nearest park", cell: (x) => x.near?.park ? <><span {...stylex.props(s.num)}>{x.near.park.name}</span><span {...stylex.props(s.sub)}>{walk(x.near.park.m)}</span></> : x.near ? <span {...stylex.props(s.dim)}>None within 5 km</span> : null,
      dist: (x) => x.near?.park?.m ?? null },
    { label: "Nearest large park", note: "Ten acres or more.", cell: (x) => x.near?.largePark ? <><span {...stylex.props(s.num)}>{x.near.largePark.name}</span><span {...stylex.props(s.sub)}>{x.near.largePark.acres != null ? `${count(x.near.largePark.acres)} acres · ` : ""}{walk(x.near.largePark.m)}</span></> : x.near ? <span {...stylex.props(s.dim)}>None within 5 km</span> : null,
      dist: (x) => x.near?.largePark?.m ?? null },
  ];
  return (
    <div role="rowgroup" {...stylex.props(s.group)}>
      <div role="row" {...stylex.props(s.groupRow)}>
        <div role="rowheader" {...stylex.props(s.groupTitle)}>Schools and getting around</div>
        <div {...stylex.props(s.groupAside)}>DOE zones for 2024–25. School results are DOE's School Quality Reports: ELA and math on DOE's 1 to 4.5 scale, where 3 is proficient.</div>
      </div>
      {rows.map((r) => {
        const d = r.dist ? entities.map(r.dist) : [];
        // A distance gap counts when it is at least 150 m and a third of the longer walk.
        let win: number | null = null;
        if (entities.length === 2 && d[0] != null && d[1] != null) {
          const [a, b] = [d[0]!, d[1]!];
          if (Math.abs(a - b) >= 150 && Math.abs(a - b) >= Math.max(a, b) / 3) win = a < b ? 0 : 1;
        }
        return (
          <div role="row" key={r.label} {...stylex.props(s.row)}>
            <div role="rowheader" {...stylex.props(s.label)}><span>{r.label}</span>{r.note ? <span {...stylex.props(s.labelNote)}>{r.note}</span> : null}</div>
            {Array.from({ length: cols }, (_, i) => (
              <div role="cell" key={i} {...stylex.props(s.cell, win === i && s.cellWin)}>
                <div {...stylex.props(s.value)}>{entities[i] ? r.cell(entities[i]!) ?? <span {...stylex.props(s.dim)}>Not published here</span> : null}</div>
              </div>
            ))}
            <div role="cell" {...stylex.props(s.verdict)}>
              {win != null ? <span><span {...stylex.props(s.letterSm)}>{LETTERS[win]}</span> is closer<span {...stylex.props(s.dim)}> · {count(Math.abs(d[0]! - d[1]!))} m</span></span>
                : r.dist && d.every((x) => x != null) && entities.length === 2 ? <span {...stylex.props(s.dim)}>About the same</span>
                : r.dist ? <span {...stylex.props(s.dim)}>–</span>
                : entities.length === 2 && sameSchool(entities, r.label) ? <span {...stylex.props(s.dim)}>Same school</span> : <span {...stylex.props(s.dim)}>–</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const prof = (v: number) => v.toFixed(2).replace(/0$/, "");
const share = (v: number) => `${Math.round(v * 100)}%`;
/** A school's name and DOE's headline numbers beside the average of schools serving similar students. */
function SchoolLine({ sc, hs }: { sc: SchoolInfo; hs: boolean }) {
  const parts = hs
    ? ([["Graduated in 4 years", sc.m.grad_4yr, share], ["In college within 18 months", sc.m.college_18mo, share]] as const)
    : ([["ELA", sc.m.ela, prof], ["Math", sc.m.math, prof]] as const);
  const shown = parts.filter((p) => p[1]);
  return (
    <span {...stylex.props(s.school)}>
      <span {...stylex.props(s.schoolName)}>{sc.name}</span>
      <span {...stylex.props(s.sub)}>{sc.dbn}{sc.year ? ` · ${sc.year}` : ""}</span>
      {shown.length ? <span {...stylex.props(s.schoolM)}>{shown.map(([label, x, f], i) => (
        <span key={label}>{i ? " · " : ""}{label} <B>{f(x![0])}</B>{x![1] != null ? <span {...stylex.props(s.dim)}> (similar schools {f(x![1])})</span> : null}</span>
      ))}</span> : null}
    </span>
  );
}

function sameSchool(es: CompareEntity[], label: string) {
  const lv = (Object.keys(LEVEL) as (keyof typeof LEVEL)[]).find((k) => LEVEL[k] === label);
  const a = es[0]?.near?.schools.find((x) => x.level === lv)?.dbns.join(","), b = es[1]?.near?.schools.find((x) => x.level === lv)?.dbns.join(",");
  return !!a && a === b;
}

function Row({ r, cols }: { r: CompareRow; cols: number }) {
  const vd = rowVerdict(r.cells);
  const same = vd?.kind === "same-area";
  const win = vd ? better(vd, r.def.polarity) : null;
  return (
    <div role="row" {...stylex.props(s.row)}>
      <div role="rowheader" {...stylex.props(s.label)}>
        <span>{r.def.label}</span>
        {r.def.note ? <span {...stylex.props(s.labelNote)}>{r.def.note}</span> : null}
      </div>
      {same ? (
        <div role="cell" {...stylex.props(s.cell, s.span)} style={{ gridColumn: `span ${cols}` }}>
          <Value c={r.cells[0]!} label="Both" />
        </div>
      ) : (
        Array.from({ length: cols }, (_, i) => (
          <div role="cell" key={i} {...stylex.props(s.cell, win === i && s.cellWin)}>
            {r.cells[i] ? <Value c={r.cells[i]!} /> : i < r.cells.length ? <span {...stylex.props(s.dim)}>Not published here</span> : null}
          </div>
        ))
      )}
      <div role="cell" {...stylex.props(s.verdict)}><VerdictText vd={vd} win={win} polarity={r.def.polarity} /></div>
    </div>
  );
}

function Value({ c, label }: { c: Cell; label?: string }) {
  const main = c.per != null ? rate(c.per) : c.v != null ? count(c.v) : "–";
  return (
    <a href={c.href ?? undefined} {...stylex.props(s.value)}>
      <span {...stylex.props(s.num)}>{main}{c.per != null ? <span {...stylex.props(s.unit)}> per 1,000 {c.denom}</span> : null}</span>
      <span {...stylex.props(s.sub)}>
        {label ? `${label} · ` : ""}{c.per != null && c.v != null ? `${count(c.v)} · ` : ""}{c.window} · {c.grain === "lot" ? GRAIN_WORD.lot : `${GRAIN_WORD[c.grain]}${c.via ? ` (${c.area.name.replace(/^Tract /, "")})` : ""}`}
      </span>
      {c.pctile != null ? (
        <span aria-label={`Higher than ${Math.round(c.pctile)}% of ${c.grain === "tract" ? "tracts" : c.grain === "zip" ? "ZIP codes" : "neighborhoods"}`} {...stylex.props(s.rug)}>
          <i aria-hidden="true" {...stylex.props(s.mid)} />
          <i aria-hidden="true" {...stylex.props(s.tick)} style={{ left: `${Math.min(99, Math.max(1, c.pctile))}%` }} />
        </span>
      ) : null}
    </a>
  );
}

function VerdictText({ vd, win, polarity }: { vd: Verdict | null; win: number | null; polarity: CompareRow["def"]["polarity"] }) {
  if (!vd) return <span {...stylex.props(s.dim)}>–</span>;
  if (vd.kind === "same-area") return <span {...stylex.props(s.dim)}>Same area</span>;
  if (vd.kind === "none") return <span {...stylex.props(s.dim)}>None at either</span>;
  if (vd.kind === "few") return <span {...stylex.props(s.dim)}>Too few to tell ({vd.n})</span>;
  if (vd.kind === "even") return <span {...stylex.props(s.dim)}>No clear difference</span>;
  const gap = !Number.isFinite(vd.times) ? "none at the other" : vd.times >= 1.95 ? `${timesText(vd.times).replace(" times as many", "")}×` : timesText(vd.times).replace(" more", "");
  if (win == null) return <span>{LETTERS[vd.hi]} has more<span {...stylex.props(s.dim)}> · {gap}</span></span>;
  return <span><span {...stylex.props(s.letterSm)}>{LETTERS[win]}</span> {polarity === "better" ? "has more" : "has fewer"}<span {...stylex.props(s.dim)}> · {gap}</span></span>;
}

interface Hit { id: number; label: string; bin: string | null; tract: string | null }

/** Address typeahead from our own index; a pick becomes a lot through the BIN, or the tract when there is no BIN. */
function AddHome({ refs, m, compact = false }: { refs: EntityRef[]; m: string; compact?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (q.trim().length < 4) return setHits([]);
    const ctl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/v1/search?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ data: Hit[] }>) : { data: [] }))
        .then((j) => { setHits(j.data ?? []); setActive(0); })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [q]);
  const pick = async (h: Hit) => {
    setBusy(true);
    const bbl = h.bin ? await lotOfBin({ data: h.bin }).catch(() => null) : null;
    const ref: EntityRef | null = bbl ? { kind: "lot", id: bbl } : h.tract ? { kind: "tract", id: h.tract } : null;
    setBusy(false);
    if (!ref) return;
    setQ(""); setHits([]);
    const es = [...refs.filter((x) => entityStr(x) !== entityStr(ref)), ref].slice(0, MAX_ENTITIES);
    void navigate({ to: "/compare", search: { e: es.map(entityStr).join(","), m } });
  };
  return (
    <div {...stylex.props(s.add, compact && s.addCompact)}>
      {compact ? null : <div {...stylex.props(s.letterGhost)} aria-hidden="true">{LETTERS[refs.length]}</div>}
      <label {...stylex.props(s.addLabel)} htmlFor={compact ? "add-c" : "add"}>{compact ? "Add another" : refs.length ? "Compare with" : "First address"}</label>
      <input
        id={compact ? "add-c" : "add"} ref={input} value={q} autoComplete="off" spellCheck={false}
        placeholder="An address, like 350 5th Ave" aria-expanded={hits.length > 0} aria-controls={compact ? "add-c-list" : "add-list"} role="combobox"
        aria-activedescendant={hits[active] ? `hit-${hits[active]!.id}` : undefined}
        onChange={(ev) => setQ(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowDown") { ev.preventDefault(); setActive((a) => Math.min(hits.length - 1, a + 1)); }
          else if (ev.key === "ArrowUp") { ev.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          else if (ev.key === "Enter" && hits[active]) { ev.preventDefault(); void pick(hits[active]!); }
          else if (ev.key === "Escape") setHits([]);
        }}
        {...stylex.props(s.input)}
      />
      {busy ? <div {...stylex.props(s.dim)}>Finding the building…</div> : null}
      {hits.length ? (
        <ul role="listbox" id={compact ? "add-c-list" : "add-list"} {...stylex.props(s.hits)}>
          {hits.map((h, i) => (
            <li key={h.id} id={`hit-${h.id}`} role="option" aria-selected={i === active}
              onMouseDown={(ev) => { ev.preventDefault(); void pick(h); }} onMouseEnter={() => setActive(i)}
              {...stylex.props(s.hit, i === active && s.hitOn)}>{h.label}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel, color: color.fg, fontSize: t.md },
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px", borderBottom: `1px solid ${color.rule}`,
    position: "sticky", top: 0, zIndex: 3, backgroundColor: color.panel },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: "15px", color: color.fg, textDecoration: "none" },
  mark: { width: "10px", height: "10px", backgroundColor: color.fg, display: "block", boxShadow: `4px 4px 0 ${color.fg3}` },
  crumb: { color: color.fg2, fontSize: t.sm, flex: 1 },
  topLink: { color: color.fg2, textDecoration: "none", fontSize: t.sm, borderBottom: `1px solid ${color.rule2}`, ":hover": { color: color.fg } },
  main: { maxWidth: "1280px", marginInline: "auto", paddingInline: { default: "32px", [media.phone]: "16px" }, paddingBottom: "96px" },
  ident: { paddingTop: "36px", paddingBottom: "28px", maxWidth: "84ch" },
  kind: { fontSize: t.sm, color: color.fg3, letterSpacing: "0.02em" },
  h1: { marginTop: "8px", marginBottom: 0, fontSize: { default: "2rem", [media.phone]: t.xl }, lineHeight: t.lhTight, fontWeight: t.w600, letterSpacing: t.trackTitle, textWrap: "balance" },
  lede: { marginTop: "16px", marginBottom: 0, fontSize: "0.9375rem", lineHeight: t.lhLede, color: color.fg2, maxWidth: "76ch", textWrap: "pretty" },
  b: { color: color.fg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  table: { display: "grid", columnGap: "0", overflowX: { default: "visible", [media.phone]: "auto" } },
  headRow: { display: "contents" },
  corner: { borderBottom: `1px solid ${color.rule2}`, position: "sticky", top: layout.cmd, zIndex: 2, backgroundColor: color.panel },
  head: { borderBottom: `1px solid ${color.rule2}`, paddingBlock: "16px", paddingInline: "16px", position: "sticky", top: layout.cmd, zIndex: 2,
    backgroundColor: color.panel, minWidth: 0, borderLeft: `1px solid ${color.rule}` },
  verdictHead: { paddingInline: "12px" },
  ent: { display: "grid", gap: "4px", minWidth: 0 },
  entTop: { display: "flex", justifyContent: "space-between", alignItems: "center" },
  letter: { display: "inline-grid", placeItems: "center", width: "18px", height: "18px", fontSize: t.xs, fontWeight: t.w600, color: color.panel, backgroundColor: color.fg },
  letterGhost: { display: "inline-grid", placeItems: "center", width: "18px", height: "18px", fontSize: t.xs, fontWeight: t.w600, color: color.fg3, border: `1px dashed ${color.rule2}` },
  letterSm: { display: "inline-grid", placeItems: "center", width: "16px", height: "16px", fontSize: t.xs, fontWeight: t.w600, color: color.panel, backgroundColor: color.fg, marginRight: "4px" },
  remove: { fontSize: t.xs, color: color.fg3, textDecoration: "none", ":hover": { color: color.fg }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  entTitle: { fontSize: t.lg, fontWeight: t.w600, color: color.fg, textDecoration: "none", marginTop: "6px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
    ":hover": { textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px" } },
  fact: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  warn: { fontSize: t.sm, color: color.danger, lineHeight: t.lh },
  dim: { color: color.fg3 },
  a: { color: color.fg2, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: "3px", ":hover": { color: color.fg } },
  group: { display: "contents" },
  groupRow: { display: "contents" },
  groupTitle: { gridColumn: "1 / 2", paddingTop: "28px", paddingBottom: "10px", fontSize: t.sm, fontWeight: t.w500, color: color.fg, borderBottom: `1px solid ${color.rule}` },
  groupTitleFull: { gridColumn: "1 / -1" },
  groupAside: { gridColumn: "2 / -1", paddingTop: "28px", paddingBottom: "10px", paddingInline: "16px", fontSize: t.sm, color: color.fg3, borderBottom: `1px solid ${color.rule}`, textAlign: "right" },
  row: { display: "contents" },
  label: { display: "grid", gap: "2px", alignContent: "start", paddingBlock: "12px", paddingRight: "12px", borderBottom: `1px solid ${color.rule}`, color: color.fg2 },
  labelNote: { fontSize: t.xs, color: color.fg3, lineHeight: t.lh },
  cell: { paddingBlock: "10px", paddingInline: "16px", borderBottom: `1px solid ${color.rule}`, borderLeft: `1px solid ${color.rule}`, minWidth: 0 },
  cellWin: { boxShadow: `inset 2px 0 0 ${color.fg}` },
  span: { textAlign: "center" },
  value: { display: "grid", gap: "3px", color: color.fg, textDecoration: "none", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    opacity: { default: 1, ":hover": 0.86 }, transitionProperty: "opacity", transitionDuration: motion.fade, transitionTimingFunction: motion.easeOut },
  num: { fontSize: t.lg, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  unit: { fontSize: t.xs, fontWeight: t.w400, color: color.fg3 },
  sub: { fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  rug: { position: "relative", display: "block", height: "6px", marginTop: "4px", borderTop: `1px solid ${color.rule2}` },
  mid: { position: "absolute", left: "50%", top: "-4px", width: "1px", height: "7px", backgroundColor: color.fg3 },
  tick: { position: "absolute", top: "-5px", width: "2px", height: "9px", marginLeft: "-1px", backgroundColor: color.fg },
  verdict: { paddingBlock: "12px", paddingInline: "12px", borderBottom: `1px solid ${color.rule}`, borderLeft: `1px solid ${color.rule}`, fontSize: t.sm, color: color.fg, lineHeight: t.lh },
  notes: { display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [media.phone]: "1fr" }, gap: "40px", marginTop: "48px" },
  note: { minWidth: 0 },
  h2: { marginTop: 0, marginBottom: "10px", fontSize: t.sm, fontWeight: t.w500, color: color.fg },
  p: { marginTop: 0, marginBottom: "12px", fontSize: t.sm, color: color.fg3, lineHeight: t.lhLede },
  list: { margin: 0, marginBottom: "12px", paddingLeft: "16px", fontSize: t.sm, color: color.fg2, lineHeight: t.lhLede },
  action: { display: "inline-flex", alignItems: "center", minHeight: layout.hit, color: color.fg, textDecoration: "none", fontSize: t.md,
    borderBottom: `1px solid ${color.rule2}`, ":hover": { borderBottomColor: color.fg2 }, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  add: { position: "relative", display: "grid", gap: "6px", alignContent: "start" },
  addCompact: { gap: "4px" },
  addLabel: { fontSize: t.sm, color: color.fg3, marginTop: "6px" },
  input: { width: "100%", boxSizing: "border-box", height: layout.row, paddingInline: "10px", backgroundColor: color.raise, color: color.fg, fontSize: t.md,
    fontFamily: t.family, border: `1px solid ${color.rule2}`, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } },
  hits: { position: "absolute", top: "100%", left: 0, right: 0, zIndex: 4, listStyle: "none", margin: 0, marginTop: "4px", padding: "4px 0",
    backgroundColor: color.raise, border: `1px solid ${color.rule2}` },
  hit: { paddingBlock: "7px", paddingInline: "10px", cursor: "pointer", color: color.fg2, fontSize: t.md, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
  school: { display: "grid", gap: "2px", ":not(:first-child)": { marginTop: "8px" } },
  schoolName: { fontSize: t.md, fontWeight: t.w500, color: color.fg },
  schoolM: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  hitOn: { backgroundColor: color.rule, color: color.fg },
});
