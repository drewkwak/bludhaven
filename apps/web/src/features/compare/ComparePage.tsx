// /compare: homes (or any places) side by side, said in plain words before numbers. Each place gets a
// card with what stands out about it; each section says which way it leans; inside, only the measures
// that really differ are open, drawn as bars, and the ties fold away behind one line. Every value
// links to the records behind it: the building's monthly strip, or the map with that dataset on the
// area. Nothing animates on load; links answer hover with a quick fade.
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
import {
  highlights,
  outcome,
  sectionMark,
  type Highlight,
  type Mark,
} from "./digest";
import {
  femaOf,
  femaText,
  safer,
  stormOf,
  stormText,
  type Flood,
} from "./flood";
import { entityStr, MAX_ENTITIES, type EntityRef } from "./grammar";
import { timesText, type Cell, type Verdict } from "./resolve";
import type {
  CompareEntity,
  CompareRow,
  CompareView,
  SchoolInfo,
} from "./data.server";

const LETTERS = ["A", "B", "C", "D"];
const REGISTRY = "https://criminaljustice.ny.gov/sex-offender-registry-search";

const rate = (v: number) =>
  v >= 100
    ? count(v)
    : v >= 10
      ? v.toFixed(0)
      : v >= 1
        ? v.toFixed(1)
        : v === 0
          ? "0"
          : v.toFixed(2);
const GRAIN_PLURAL = {
  lot: "buildings",
  tract: "tracts",
  nta: "neighborhoods",
  zip: "ZIP codes",
} as const;
const lowerFirst = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const andList = (xs: string[]) =>
  xs.length <= 1
    ? xs.join("")
    : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** A section as the page draws it: preset rows, or the schools and distances from lotfacts. */
interface Section {
  title: string;
  aside?: string;
  rows: CompareRow[];
  near?: "schools" | "around" | "flood";
}

export function ComparePage({
  v,
  e,
  m,
}: {
  v: CompareView | null;
  e: string;
  m: string;
}) {
  const entities = v?.entities ?? [];
  const refs = entities.map((x) => x.ref);
  const two = entities.length === 2;
  const href = (es: EntityRef[]) =>
    `/compare?e=${es.map(entityStr).join(",")}${m !== "home" ? `&m=@${m}` : ""}`;
  const title =
    entities.length >= 2
      ? entities.map((x) => x.title).join(" vs ")
      : entities.length === 1
        ? `${entities[0]!.title} vs …`
        : "Compare two homes";
  const titles = entities.map((x) => x.title);

  const sections: Section[] = v
    ? v.groups.map((g, k) => ({
        title: g.title,
        rows: g.rows,
        // Said once, on the first section with a building's own records.
        aside:
          v.lotWindow &&
          v.groups.findIndex((x) => x.rows.some((r) => r.cells.some((c) => c?.grain === "lot"))) === k
            ? `The building's own records over the ${v.lotWindow.replace("12 months", "12 months")}; area figures for the latest full year.`
            : undefined,
      }))
    : [];
  if (entities.some((x) => x.near)) {
    const at = Math.min(3, sections.length);
    sections.splice(
      at,
      0,
      {
        title: "Schools",
        near: "schools",
        rows: [],
        aside:
          "DOE zones for 2024–25 and its School Quality Reports. ELA and math are on DOE's 1 to 4.5 scale, where 3 is proficient.",
      },
      {
        title: "Getting around",
        near: "around",
        rows: [],
        aside: "Straight-line distance, about 80 m to a minute's walk.",
      },
    );
    if (entities.some((x) => x.near?.flood))
      sections.splice(at + 2, 0, {
        title: "Flood risk",
        near: "flood",
        rows: [],
        aside:
          "FEMA's flood insurance map at the building's point, and the city's stormwater maps: where heavy rain pools, today and with sea level rise.",
      });
  }
  const allRows = sections.flatMap((x) => x.rows);
  const marks = sections.map((x) =>
    x.near === "around"
      ? aroundMark(entities)
      : x.near === "flood"
        ? floodMark(entities)
        : x.near
          ? ({ kind: "none" } as Mark)
          : sectionMark(x.rows, entities.length),
  );
  const ties = allRows.filter((r) => !outcome(r).differs).length;
  const stands = two
    ? [0, 1].map((i) => standsOut(allRows, entities, titles, i))
    : [];

  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}>
          <i aria-hidden="true" {...stylex.props(s.mark)} />
          bludhaven
        </a>
        <span {...stylex.props(s.crumb)}>Compare</span>
        <a href="/" {...stylex.props(s.topLink)}>
          Search the city
        </a>
      </header>
      <main {...stylex.props(s.main)}>
        <section {...stylex.props(s.ident)}>
          <div {...stylex.props(s.kind)}>
            {v?.preset.title ?? "Choosing a home"}
          </div>
          <h1 {...stylex.props(s.h1)}>{title}</h1>
          <p {...stylex.props(s.lede)}>
            {two ? (
              <Lede
                sections={sections}
                marks={marks}
                entities={entities}
                ties={ties}
              />
            ) : entities.length > 2 ? (
              "Each column is one place. Which one reads better is only said for two at a time."
            ) : e ? (
              "Add a second address to see them side by side."
            ) : (
              "Pick two addresses. Every record the city publishes about each building and the blocks around it, side by side, with the records behind each number one click away."
            )}
          </p>
        </section>

        <section
          aria-label="The places"
          {...stylex.props(s.cards)}
          style={{
            gridTemplateColumns: `repeat(${Math.max(2, entities.length + (entities.length < 2 ? 1 : 0))}, minmax(0, 1fr))`,
          }}
        >
          {entities.map((x, i) => (
            <EntityCard
              key={x.key}
              x={x}
              letter={LETTERS[i]!}
              remove={href(refs.filter((_, j) => j !== i))}
              stands={two ? stands[i]! : null}
            />
          ))}
          {entities.length < 2 ? (
            <div {...stylex.props(s.card, s.cardAdd)}>
              <AddHome refs={refs} m={m} />
            </div>
          ) : null}
        </section>
        {entities.length >= 2 && entities.length < MAX_ENTITIES ? (
          <div {...stylex.props(s.addRow)}>
            <AddHome refs={refs} m={m} compact />
          </div>
        ) : null}

        {v && entities.length
          ? sections.map((sec, k) => (
              <SectionView
                key={sec.title}
                sec={sec}
                mark={marks[k]!}
                entities={entities}
              />
            ))
          : null}

        {entities.length ? (
          <section {...stylex.props(s.notes)} aria-label="Also check">
            <div {...stylex.props(s.note)}>
              <h2 {...stylex.props(s.h2)}>Sex offender registry</h2>
              <p {...stylex.props(s.p)}>
                New York publishes its registry of level 2 and level 3 offenders
                only through its own search, and the law limits passing that
                information on, so bludhaven does not copy it. Search by ZIP
                code
                {entities.some((x) => x.zip)
                  ? ` (${[...new Set(entities.map((x) => x.zip).filter(Boolean))].join(", ")})`
                  : ""}{" "}
                on the state's site.
              </p>
              <a
                href={REGISTRY}
                target="_blank"
                rel="noopener noreferrer"
                {...stylex.props(s.action)}
              >
                Search the New York State registry
              </a>
            </div>
            {v?.preset.notYet.length ? (
              <div {...stylex.props(s.note)}>
                <h2 {...stylex.props(s.h2)}>Not in the data yet</h2>
                <ul {...stylex.props(s.list)}>
                  {v.preset.notYet.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                <p {...stylex.props(s.p)}>
                  Each will appear here as its own row when it is published.
                </p>
              </div>
            ) : null}
            <div {...stylex.props(s.note)}>
              <h2 {...stylex.props(s.h2)}>How to read this</h2>
              <p {...stylex.props(s.p)}>
                A building's rows count its own records. Crime, crashes, noise
                and the rest are published for census tracts, so two homes in
                the same tract share them; those are per 1,000 residents, which
                overstates places where many people work or visit but few live.
                A measure is called different only when the gap is bigger than
                chance would give for counts this size (a 95% test); the rest
                are folded under each section. Bars are scaled per home or per
                resident, so a big building and a small one compare fairly.
              </p>
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

/** "B comes out ahead on the building and safety, A on getting around. 9 measures are too close to call." */
function Lede({
  sections,
  marks,
  entities,
  ties,
}: {
  sections: Section[];
  marks: Mark[];
  entities: CompareEntity[];
  ties: number;
}) {
  const ahead: string[][] = [[], []];
  const mixed: string[] = [];
  marks.forEach((mk, k) => {
    const name = lowerFirst(sections[k]!.title);
    if (mk.kind === "lean") ahead[mk.who]!.push(name);
    else if (mk.kind === "mixed") mixed.push(name);
  });
  const order = ahead[0]!.length >= ahead[1]!.length ? [0, 1] : [1, 0];
  const parts = order
    .filter((i) => ahead[i]!.length)
    .map((i, n) => (
      <span key={i}>
        {n ? "; " : ""}
        <B>{entities[i]!.title}</B> {n ? "on" : "comes out ahead on"}{" "}
        {andList(ahead[i]!)}
      </span>
    ));
  return (
    <>
      {parts.length ? (
        <>{parts}.</>
      ) : (
        <>Neither comes out clearly ahead on any section.</>
      )}
      {mixed.length ? (
        <>
          {" "}
          {capitalize(andList(mixed))} {mixed.length === 1 ? "is" : "are"}{" "}
          mixed.
        </>
      ) : null}
      {ties ? (
        <>
          {" "}
          {ties} {ties === 1 ? "measure is" : "measures are"} too close to call
          or shared, and folded away below.
        </>
      ) : null}
    </>
  );
}
const capitalize = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

const B = ({ children }: { children: ReactNode }) => (
  <b {...stylex.props(s.b)}>{children}</b>
);
const Letter = ({ l, ghost = false }: { l: string; ghost?: boolean }) => (
  <span aria-hidden="true" {...stylex.props(s.letter, ghost && s.letterGhost)}>
    {l}
  </span>
);

/** About 80 m a minute, rounded to whole minutes: a walk, not a promise. */
const minutes = (m: number) => Math.max(1, Math.round(m / 80));
const walk = (m: number) =>
  m < 40 ? "on the spot" : `${minutes(m)} min walk · ${count(m)} m`;
const AROUND = [
  {
    key: "station",
    label: "Nearest subway entrance",
    short: "The nearest subway entrance",
  },
  { key: "park", label: "Nearest park", short: "The nearest park" },
  {
    key: "largePark",
    label: "Nearest large park",
    short: "The nearest large park",
    note: "Ten acres or more.",
  },
] as const;
type AroundKey = (typeof AROUND)[number]["key"];
const dist = (x: CompareEntity, k: AroundKey) => x.near?.[k]?.m ?? null;
/** A distance gap counts when it is at least 150 m and a third of the longer walk. */
function closer(es: CompareEntity[], k: AroundKey): number | null {
  if (es.length !== 2) return null;
  const a = dist(es[0]!, k),
    b = dist(es[1]!, k);
  if (a == null || b == null) return null;
  return Math.abs(a - b) >= 150 && Math.abs(a - b) >= Math.max(a, b) / 3
    ? a < b
      ? 0
      : 1
    : null;
}
function aroundMark(es: CompareEntity[]): Mark {
  if (es.length !== 2 || !es.every((x) => x.near)) return { kind: "none" };
  const wins = [0, 0];
  for (const r of AROUND) {
    const w = closer(es, r.key);
    if (w != null) wins[w]!++;
  }
  const [a, b] = wins as [number, number];
  if (!a && !b) return { kind: "even" };
  if (a && b && Math.abs(a - b) <= 1) return { kind: "mixed" };
  return { kind: "lean", who: a > b ? 0 : 1, wins: Math.max(a, b), of: a + b };
}

/** What stands out for place i: the measures that differ, plus walks that are clearly longer or shorter. */
function standsOut(
  rows: CompareRow[],
  es: CompareEntity[],
  titles: string[],
  i: number,
): Highlight[] {
  const hs = highlights(rows, titles, i, { worse: 9, better: 9 });
  const j = 1 - i;
  for (const r of AROUND) {
    const w = closer(es, r.key);
    if (w == null) continue;
    const a = dist(es[i]!, r.key)!,
      b = dist(es[j]!, r.key)!;
    const text = `${r.short} is a ${minutes(a)} min walk, against ${minutes(b)} min at ${titles[j]}`;
    hs.push({
      tone: w === i ? "better" : "worse",
      text,
      href: null,
      weight: Math.max(a, b) / Math.max(40, Math.min(a, b)),
    });
  }
  const fa = es[i]!.near?.flood ?? null,
    fb = es[j]!.near?.flood ?? null;
  for (const f of FLOOD) {
    const w = safer(fa, fb, f.rank);
    if (w == null) continue;
    const mine = f.text(fa!).head,
      theirs = f.text(fb!).head;
    hs.push({
      tone: w === i ? "better" : "worse",
      text: `${f.label}: ${lowerFirst(mine)}; ${titles[j]}: ${lowerFirst(theirs)}`,
      href: null,
      weight: 50,
    });
  }
  const pick = (tone: Highlight["tone"], n: number) =>
    hs
      .filter((h) => h.tone === tone)
      .sort((x, y) => y.weight - x.weight)
      .slice(0, n);
  return [...pick("worse", 3), ...pick("better", 2)];
}

function EntityCard({
  x,
  letter,
  remove,
  stands,
}: {
  x: CompareEntity;
  letter: string;
  remove: string;
  stands: Highlight[] | null;
}) {
  const facts = x.lot
    ? [
        x.lot.year ? `Built ${x.lot.year}` : null,
        x.lot.homes != null
          ? `${count(x.lot.homes)} ${x.lot.homes === 1 ? "home" : "homes"}`
          : null,
        x.lot.kind,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  return (
    <article {...stylex.props(s.card)}>
      <div {...stylex.props(s.cardTop)}>
        <Letter l={letter} />
        <a
          href={remove}
          aria-label={`Remove ${x.title}`}
          {...stylex.props(s.remove)}
        >
          Remove
        </a>
      </div>
      <a href={x.href} {...stylex.props(s.cardTitle)}>
        {x.title}
      </a>
      <div {...stylex.props(s.fact)}>{x.where}</div>
      {facts ? <div {...stylex.props(s.fact)}>{facts}</div> : null}
      {x.lot ? (
        <div {...stylex.props(s.fact)}>
          {x.lot.network ? (
            <>
              Landlord network{" "}
              <a href={`/o/${x.lot.network.id}`} {...stylex.props(s.a)}>
                {x.lot.network.name}
              </a>
              , {count(x.lot.network.lots)} lots
            </>
          ) : x.lot.owner ? (
            <>Owner: {x.lot.owner}</>
          ) : x.lot.ownerHidden ? (
            <>Owner not shown for small homes</>
          ) : null}
        </div>
      ) : null}
      {x.rent ? (
        <div {...stylex.props(s.fact)}>
          Rent in the{" "}
          {x.rent.level === "nta"
            ? "neighborhood"
            : x.rent.level === "zip"
              ? "ZIP"
              : "tract"}
          : <B>{usd(x.rent.v, x.rent.m)}</B>
          {x.rent.m ? <> ± {usd(x.rent.m)}</> : null} · {x.rent.period}
          {x.rent.pctile != null
            ? ` · ${ordinal(Math.min(99, Math.max(1, x.rent.pctile)))} percentile`
            : ""}
        </div>
      ) : null}
      {x.missing ? <div {...stylex.props(s.warn)}>{x.missing}</div> : null}
      {stands ? (
        <div {...stylex.props(s.stands)}>
          <h2 {...stylex.props(s.standsTitle)}>What stands out</h2>
          {stands.length ? (
            <ul {...stylex.props(s.hl)}>
              {stands.map((h) => (
                <li
                  key={h.text}
                  {...stylex.props(
                    s.hlItem,
                    h.tone === "worse" ? s.hlWorse : s.hlBetter,
                  )}
                >
                  <span {...stylex.props(s.hlTone)}>
                    {h.tone === "worse" ? "Worse" : "Better"}
                  </span>
                  {h.href ? (
                    <a href={h.href} {...stylex.props(s.hlText, s.hlLink)}>
                      {h.text}
                    </a>
                  ) : (
                    <span {...stylex.props(s.hlText)}>{h.text}</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p {...stylex.props(s.fact)}>
              Nothing sets it apart: every gap is within chance.
            </p>
          )}
        </div>
      ) : null}
    </article>
  );
}

function MarkChip({ mark }: { mark: Mark }) {
  if (mark.kind === "none") return null;
  if (mark.kind === "lean")
    return (
      <span {...stylex.props(s.chip, s.chipLean)}>
        <Letter l={LETTERS[mark.who]!} /> better on {mark.wins} of {mark.of}
      </span>
    );
  return (
    <span {...stylex.props(s.chip)}>
      {mark.kind === "mixed" ? "Mixed" : "No clear difference"}
    </span>
  );
}

function SectionView({
  sec,
  mark,
  entities,
}: {
  sec: Section;
  mark: Mark;
  entities: CompareEntity[];
}) {
  const two = entities.length === 2;
  const open = sec.rows.filter((r) => !two || outcome(r).differs);
  const folded = two ? sec.rows.filter((r) => !outcome(r).differs) : [];
  return (
    <section {...stylex.props(s.section)} aria-label={sec.title}>
      <header {...stylex.props(s.secHead)}>
        <h2 {...stylex.props(s.secTitle)}>{sec.title}</h2>
        <MarkChip mark={mark} />
        {sec.aside ? <p {...stylex.props(s.secAside)}>{sec.aside}</p> : null}
      </header>
      {sec.near === "schools" ? (
        <SchoolRows entities={entities} />
      ) : sec.near === "around" ? (
        <AroundRows entities={entities} />
      ) : sec.near === "flood" ? (
        <FloodRows entities={entities} />
      ) : (
        <>
          {open.map((r) => (
            <MeasureRow key={r.def.id} r={r} entities={entities} />
          ))}
          {two && !open.length ? (
            <p {...stylex.props(s.quiet)}>
              No measure here differs by more than chance.
            </p>
          ) : null}
          {folded.length ? (
            <details {...stylex.props(s.fold)}>
              <summary {...stylex.props(s.foldSum)}>{foldText(folded)}</summary>
              {folded.map((r) => (
                <MeasureRow key={r.def.id} r={r} entities={entities} />
              ))}
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

/** "5 more: 3 too close to call, 2 the same area for both". */
function foldText(rows: CompareRow[]) {
  const n = { close: 0, shared: 0, none: 0, na: 0 };
  for (const r of rows) {
    const vd = outcome(r).vd;
    if (!vd) n.na++;
    else if (vd.kind === "same-area") n.shared++;
    else if (vd.kind === "none") n.none++;
    else n.close++;
  }
  const parts = [
    n.close ? `${n.close} too close to call` : "",
    n.shared ? `${n.shared} the same area for both` : "",
    n.none ? `${n.none} with none at either` : "",
    n.na ? `${n.na} shown without a better or worse` : "",
  ].filter(Boolean);
  return `${rows.length} more ${rows.length === 1 ? "measure" : "measures"}: ${andList(parts)}`;
}

function RowShell({
  label,
  note,
  verdict,
  children,
}: {
  label: string;
  note?: string;
  verdict?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div {...stylex.props(s.row)}>
      <div {...stylex.props(s.label)}>
        <span>{label}</span>
        {note ? <span {...stylex.props(s.labelNote)}>{note}</span> : null}
      </div>
      <div {...stylex.props(s.body)}>{children}</div>
      <div {...stylex.props(s.verdict)}>{verdict}</div>
    </div>
  );
}

/** One bar per place, scaled to the larger rate (or count, when there is no denominator). */
function MeasureRow({
  r,
  entities,
}: {
  r: CompareRow;
  entities: CompareEntity[];
}) {
  const o = outcome(r);
  const scale = (c: Cell | null) => (c ? (c.per ?? c.v ?? 0) : 0);
  const max = Math.max(...r.cells.map(scale), 0);
  const shared = o.vd?.kind === "same-area";
  const cells = shared ? [r.cells[0]!] : r.cells;
  return (
    <RowShell
      label={r.def.label}
      note={r.def.note}
      verdict={
        <VerdictText
          vd={o.vd}
          win={o.win}
          polarity={r.def.polarity}
          lot={r.cells[0]?.grain === "lot"}
        />
      }
    >
      {cells.map((c, i) => (
        <div key={i} {...stylex.props(s.bar)}>
          <Letter l={shared ? "AB" : LETTERS[i]!} ghost={shared} />
          <span {...stylex.props(s.track)}>
            {c && max > 0 ? (
              <i
                {...stylex.props(
                  s.fill,
                  o.win === i && s.fillWin,
                  o.win != null && o.win !== i && s.fillLose,
                )}
                style={{
                  width: `${Math.max(scale(c) > 0 ? 1.5 : 0, (scale(c) / max) * 100)}%`,
                }}
              />
            ) : null}
          </span>
          {c ? (
            <Value c={c} />
          ) : (
            <span {...stylex.props(s.na)}>
              {i < entities.length ? "Not published here" : ""}
            </span>
          )}
        </div>
      ))}
    </RowShell>
  );
}

function Value({ c }: { c: Cell }) {
  const lot = c.grain === "lot";
  const main =
    lot || c.per == null ? (c.v != null ? count(c.v) : "–") : rate(c.per);
  const unit = lot ? "" : c.per != null ? ` per 1,000 ${c.denom}` : "";
  const where = lot
    ? `${c.base ? `${count(c.base)} ${c.base === 1 ? "home" : "homes"}` : "This building"} · 12 months`
    : `${c.area.name}${c.per != null && c.v != null ? ` · ${count(c.v)} in ${c.window}` : ` · ${c.window}`}`;
  const tip =
    c.pctile != null
      ? `Higher than ${Math.round(c.pctile)}% of ${GRAIN_PLURAL[c.grain]}`
      : undefined;
  return (
    <a href={c.href ?? undefined} title={tip} {...stylex.props(s.value)}>
      <span {...stylex.props(s.num)}>
        {main}
        <span {...stylex.props(s.unit)}>{unit}</span>
      </span>
      <span {...stylex.props(s.sub)}>{where}</span>
    </a>
  );
}

function VerdictText({
  vd,
  win,
  polarity,
  lot,
}: {
  vd: Verdict | null;
  win: number | null;
  polarity: CompareRow["def"]["polarity"];
  lot: boolean;
}) {
  if (!vd) return null;
  if (vd.kind === "same-area")
    return <span {...stylex.props(s.soft)}>Same area for both</span>;
  if (vd.kind === "none")
    return <span {...stylex.props(s.soft)}>None at either</span>;
  if (vd.kind === "few")
    return <span {...stylex.props(s.soft)}>Too few to tell</span>;
  if (vd.kind === "even")
    return <span {...stylex.props(s.soft)}>Too close to call</span>;
  const gap = !Number.isFinite(vd.times)
    ? "none at the other"
    : vd.times >= 1.95
      ? `${timesText(vd.times).replace(" times as many", "")}× the rate`
      : `${timesText(vd.times)}`;
  const per = lot && Number.isFinite(vd.times) ? " per home" : "";
  if (win == null)
    return (
      <span>
        <Letter l={LETTERS[vd.hi]!} /> has more
        <span {...stylex.props(s.soft)}>
          {" "}
          · {gap}
          {per}
        </span>
      </span>
    );
  return (
    <span>
      <Letter l={LETTERS[win]!} />{" "}
      {polarity === "better" ? "has more" : "has fewer"}
      <span {...stylex.props(s.soft)}>
        {" "}
        ·{" "}
        {gap === "none at the other"
          ? `${LETTERS[vd.lo]} has none`
          : `${LETTERS[vd.hi]} has ${gap}${per}`}
      </span>
    </span>
  );
}

const FLOOD = [
  {
    key: "fema",
    label: "FEMA flood zone",
    rank: femaOf,
    text: (f: Flood) => femaText(f.fema),
  },
  {
    key: "storm",
    label: "Rainfall flooding",
    rank: stormOf,
    text: (f: Flood) => stormText(f.storm),
  },
] as const;
function floodMark(es: CompareEntity[]): Mark {
  if (es.length !== 2 || !es.every((x) => x.near?.flood))
    return { kind: "none" };
  const wins = [0, 0];
  for (const f of FLOOD) {
    const w = safer(es[0]!.near!.flood, es[1]!.near!.flood, f.rank);
    if (w != null) wins[w]!++;
  }
  const [a, b] = wins as [number, number];
  if (!a && !b) return { kind: "even" };
  if (a && b) return { kind: "mixed" };
  return { kind: "lean", who: a ? 0 : 1, wins: a + b, of: a + b };
}
/** FEMA's zone and the stormwater maps for each place, side by side; the safer one is named only when they differ. */
function FloodRows({ entities }: { entities: CompareEntity[] }) {
  return (
    <>
      {FLOOD.map((f) => {
        const fs = entities.map((x) => x.near?.flood ?? null);
        const w = entities.length === 2 ? safer(fs[0]!, fs[1]!, f.rank) : null;
        const same = entities.length === 2 && fs[0] && fs[1] && w == null;
        return (
          <RowShell
            key={f.key}
            label={f.label}
            verdict={
              w != null ? (
                <span>
                  <Letter l={LETTERS[w]!} /> is safer
                </span>
              ) : same ? (
                <span {...stylex.props(s.soft)}>The same for both</span>
              ) : null
            }
          >
            <div
              {...stylex.props(s.cols)}
              style={{
                gridTemplateColumns: `repeat(${entities.length}, minmax(0, 1fr))`,
              }}
            >
              {fs.map((x, i) => {
                const tx = x ? f.text(x) : null;
                return (
                  <div key={i} {...stylex.props(s.colCell)}>
                    <Letter l={LETTERS[i]!} />
                    <div {...stylex.props(s.colBody)}>
                      {tx ? (
                        <>
                          <span
                            {...stylex.props(
                              s.floodHead,
                              w != null && w !== i && s.floodBad,
                            )}
                          >
                            {tx.head}
                          </span>
                          <span {...stylex.props(s.floodSub)}>{tx.sub}</span>
                        </>
                      ) : (
                        <span {...stylex.props(s.na)}>Not published here</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </RowShell>
        );
      })}
    </>
  );
}

const LEVEL = {
  es: "Elementary school",
  ms: "Middle school",
  hs: "High school",
} as const;
/** The zoned school for each place, side by side, with DOE's headline results. */
function SchoolRows({ entities }: { entities: CompareEntity[] }) {
  return (
    <>
      {(["es", "ms", "hs"] as const).map((lv) => {
        const zs = entities.map((x) =>
          x.near?.schools.find((z) => z.level === lv),
        );
        const same =
          entities.length === 2 &&
          !!zs[0]?.dbns.length &&
          zs[0]!.dbns.join() === zs[1]?.dbns.join();
        return (
          <RowShell
            key={lv}
            label={`Zoned ${lowerFirst(LEVEL[lv])}`}
            note={
              lv === "hs"
                ? "Most high schools admit citywide; a zoned one is a guaranteed option, not the only one."
                : undefined
            }
            verdict={
              same ? (
                <span {...stylex.props(s.soft)}>Same school for both</span>
              ) : null
            }
          >
            <div
              {...stylex.props(s.cols)}
              style={{
                gridTemplateColumns: `repeat(${same ? 1 : entities.length}, minmax(0, 1fr))`,
              }}
            >
              {(same ? zs.slice(0, 1) : zs).map((z, i) => (
                <div key={i} {...stylex.props(s.colCell)}>
                  <Letter l={same ? "AB" : LETTERS[i]!} ghost={same} />
                  <div {...stylex.props(s.colBody)}>
                    {!entities[i]?.near ? (
                      <span {...stylex.props(s.na)}>Not published here</span>
                    ) : !z || !z.dbns.length ? (
                      <span {...stylex.props(s.soft)}>
                        {z?.remark ?? "No zoned school"}
                      </span>
                    ) : z.info.length ? (
                      z.info.map((sc) => (
                        <SchoolLine key={sc.dbn} sc={sc} hs={lv === "hs"} />
                      ))
                    ) : (
                      <span {...stylex.props(s.schoolName)}>
                        {z.dbns.join(", ")}
                      </span>
                    )}
                    {z?.remark && z.dbns.length ? (
                      <span {...stylex.props(s.sub)}>{z.remark}</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </RowShell>
        );
      })}
    </>
  );
}

/** Walks to the nearest subway entrance and parks, as bars where shorter is better. */
function AroundRows({ entities }: { entities: CompareEntity[] }) {
  return (
    <>
      {AROUND.map((r) => {
        const ds = entities.map((x) => dist(x, r.key));
        const max = Math.max(...ds.map((d) => d ?? 0), 0);
        const w = closer(entities, r.key);
        const both = entities.length === 2 && ds.every((d) => d != null);
        return (
          <RowShell
            key={r.key}
            label={r.label}
            note={"note" in r ? r.note : undefined}
            verdict={
              w != null ? (
                <span>
                  <Letter l={LETTERS[w]!} /> is closer
                  <span {...stylex.props(s.soft)}>
                    {" "}
                    · by {minutes(Math.abs(ds[0]! - ds[1]!))} min
                  </span>
                </span>
              ) : both ? (
                <span {...stylex.props(s.soft)}>About the same</span>
              ) : null
            }
          >
            {entities.map((x, i) => {
              const p = x.near?.[r.key];
              return (
                <div key={x.key} {...stylex.props(s.bar)}>
                  <Letter l={LETTERS[i]!} />
                  <span {...stylex.props(s.track)}>
                    {p && max > 0 ? (
                      <i
                        {...stylex.props(
                          s.fill,
                          w === i && s.fillWin,
                          w != null && w !== i && s.fillLose,
                        )}
                        style={{
                          width: `${Math.max(1.5, (p.m / max) * 100)}%`,
                        }}
                      />
                    ) : null}
                  </span>
                  {p ? (
                    <span {...stylex.props(s.value)}>
                      <span {...stylex.props(s.num)}>{walk(p.m)}</span>
                      <span {...stylex.props(s.sub)}>
                        {p.name}
                        {"routes" in p && p.routes ? ` · ${p.routes}` : ""}
                        {"acres" in p && p.acres != null
                          ? ` · ${count(p.acres)} acres`
                          : ""}
                      </span>
                    </span>
                  ) : (
                    <span {...stylex.props(s.na)}>
                      {x.near ? "None within 5 km" : "Not published here"}
                    </span>
                  )}
                </div>
              );
            })}
          </RowShell>
        );
      })}
    </>
  );
}

const prof = (v: number) => v.toFixed(2).replace(/0$/, "");
const share = (v: number) => `${Math.round(v * 100)}%`;
/** A school's name and DOE's headline numbers beside the average of schools serving similar students. */
function SchoolLine({ sc, hs }: { sc: SchoolInfo; hs: boolean }) {
  const parts = hs
    ? ([
        ["Graduated in 4 years", sc.m.grad_4yr, share],
        ["In college within 18 months", sc.m.college_18mo, share],
      ] as const)
    : ([
        ["ELA", sc.m.ela, prof],
        ["Math", sc.m.math, prof],
      ] as const);
  const shown = parts.filter((p) => p[1]);
  return (
    <span {...stylex.props(s.school)}>
      <span {...stylex.props(s.schoolName)}>{sc.name}</span>
      <span {...stylex.props(s.sub)}>
        {sc.dbn}
        {sc.year ? ` · ${sc.year}` : ""}
      </span>
      {shown.length ? (
        <span {...stylex.props(s.schoolM)}>
          {shown.map(([label, x, f], i) => (
            <span key={label}>
              {i ? " · " : ""}
              {label} <B>{f(x![0])}</B>
              {x![1] != null ? (
                <span {...stylex.props(s.dim)}>
                  {" "}
                  (similar schools {f(x![1])})
                </span>
              ) : null}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

interface Hit {
  id: number;
  label: string;
  bin: string | null;
  tract: string | null;
}

/** Address typeahead from our own index; a pick becomes a lot through the BIN, or the tract when there is no BIN. */
function AddHome({
  refs,
  m,
  compact = false,
}: {
  refs: EntityRef[];
  m: string;
  compact?: boolean;
}) {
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
        .then((r) =>
          r.ok ? (r.json() as Promise<{ data: Hit[] }>) : { data: [] },
        )
        .then((j) => {
          setHits(j.data ?? []);
          setActive(0);
        })
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q]);
  const pick = async (h: Hit) => {
    setBusy(true);
    const bbl = h.bin
      ? await lotOfBin({ data: h.bin }).catch(() => null)
      : null;
    const ref: EntityRef | null = bbl
      ? { kind: "lot", id: bbl }
      : h.tract
        ? { kind: "tract", id: h.tract }
        : null;
    setBusy(false);
    if (!ref) return;
    setQ("");
    setHits([]);
    const es = [
      ...refs.filter((x) => entityStr(x) !== entityStr(ref)),
      ref,
    ].slice(0, MAX_ENTITIES);
    void navigate({
      to: "/compare",
      search: { e: es.map(entityStr).join(","), m },
    });
  };
  return (
    <div {...stylex.props(s.add, compact && s.addCompact)}>
      {compact ? null : (
        <div {...stylex.props(s.letter, s.letterGhost)} aria-hidden="true">
          {LETTERS[refs.length]}
        </div>
      )}
      <label {...stylex.props(s.addLabel)} htmlFor={compact ? "add-c" : "add"}>
        {compact
          ? "Add another"
          : refs.length
            ? "Compare with"
            : "First address"}
      </label>
      <input
        id={compact ? "add-c" : "add"}
        ref={input}
        value={q}
        autoComplete="off"
        spellCheck={false}
        placeholder="An address, like 350 5th Ave"
        aria-expanded={hits.length > 0}
        aria-controls={compact ? "add-c-list" : "add-list"}
        role="combobox"
        aria-activedescendant={
          hits[active] ? `hit-${hits[active]!.id}` : undefined
        }
        onChange={(ev) => setQ(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowDown") {
            ev.preventDefault();
            setActive((a) => Math.min(hits.length - 1, a + 1));
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (ev.key === "Enter" && hits[active]) {
            ev.preventDefault();
            void pick(hits[active]!);
          } else if (ev.key === "Escape") setHits([]);
        }}
        {...stylex.props(s.input)}
      />
      {busy ? <div {...stylex.props(s.dim)}>Finding the building…</div> : null}
      {hits.length ? (
        <ul
          role="listbox"
          id={compact ? "add-c-list" : "add-list"}
          {...stylex.props(s.hits)}
        >
          {hits.map((h, i) => (
            <li
              key={h.id}
              id={`hit-${h.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(ev) => {
                ev.preventDefault();
                void pick(h);
              }}
              onMouseEnter={() => setActive(i)}
              {...stylex.props(s.hit, i === active && s.hitOn)}
            >
              {h.label}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// Legibility: readable text is fg or fg2 at t.md or larger; fg3 is kept for rules and quiet marks.
const s = stylex.create({
  page: {
    height: "100%",
    overflow: "auto",
    backgroundColor: color.panel,
    color: color.fg,
    fontSize: t.md,
    lineHeight: t.lh,
  },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    gap: "24px",
    paddingInline: "16px",
    borderBottom: `1px solid ${color.rule}`,
    position: "sticky",
    top: 0,
    zIndex: 3,
    backgroundColor: color.panel,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontWeight: t.w600,
    fontSize: t.lg,
    color: color.fg,
    textDecoration: "none",
  },
  mark: {
    width: "10px",
    height: "10px",
    backgroundColor: color.fg,
    display: "block",
    boxShadow: `4px 4px 0 ${color.fg3}`,
  },
  crumb: { color: color.fg2, fontSize: t.md, flex: 1 },
  topLink: {
    color: color.fg2,
    textDecoration: "none",
    fontSize: t.md,
    borderBottom: `1px solid ${color.rule2}`,
    ":hover": { color: color.fg },
  },
  main: {
    maxWidth: "1180px",
    marginInline: "auto",
    paddingInline: { default: "32px", [media.phone]: "16px" },
    paddingBottom: "96px",
  },
  ident: { paddingTop: "36px", paddingBottom: "24px", maxWidth: "84ch" },
  kind: { fontSize: t.md, color: color.fg2 },
  h1: {
    marginTop: "8px",
    marginBottom: 0,
    fontSize: { default: "2rem", [media.phone]: t.xl },
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    textWrap: "balance",
  },
  lede: {
    marginTop: "16px",
    marginBottom: 0,
    fontSize: t.lg,
    lineHeight: t.lhLede,
    color: color.fg,
    maxWidth: "76ch",
    textWrap: "pretty",
  },
  b: {
    color: color.fg,
    fontWeight: t.w600,
    fontVariantNumeric: "tabular-nums",
  },
  a: {
    color: color.fg,
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    ":hover": { textDecorationColor: color.fg2 },
  },

  cards: { display: "grid", gap: "16px" },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    minWidth: 0,
    padding: "20px",
    border: `1px solid ${color.rule2}`,
    backgroundColor: color.void,
  },
  cardAdd: { borderStyle: "dashed", backgroundColor: "transparent" },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardTitle: {
    fontSize: t.xl,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    lineHeight: t.lhTight,
    color: color.fg,
    textDecoration: "none",
    marginTop: "6px",
    ":hover": {
      textDecoration: "underline",
      textDecorationColor: color.rule2,
      textUnderlineOffset: "4px",
    },
  },
  fact: { fontSize: t.md, color: color.fg2, lineHeight: t.lh, margin: 0 },
  warn: { fontSize: t.md, color: color.danger, lineHeight: t.lh },
  remove: {
    fontSize: t.sm,
    color: color.fg2,
    textDecoration: "none",
    ":hover": { color: color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  stands: {
    marginTop: "14px",
    paddingTop: "14px",
    borderTop: `1px solid ${color.rule}`,
  },
  standsTitle: {
    margin: 0,
    marginBottom: "10px",
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.fg,
  },
  hl: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gap: "10px",
  },
  hlItem: {
    display: "grid",
    gridTemplateColumns: "56px minmax(0, 1fr)",
    gap: "10px",
    alignItems: "baseline",
    paddingLeft: "10px",
    borderLeft: "2px solid",
  },
  hlWorse: { borderLeftColor: color.danger },
  hlBetter: { borderLeftColor: color.fg },
  hlTone: { fontSize: t.sm, fontWeight: t.w500, color: color.fg2 },
  hlText: {
    fontSize: t.md,
    color: color.fg,
    lineHeight: t.lhLede,
    textWrap: "pretty",
  },
  hlLink: {
    textDecoration: "none",
    ":hover": {
      textDecoration: "underline",
      textDecorationColor: color.rule2,
      textUnderlineOffset: "3px",
    },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  addRow: { marginTop: "12px", maxWidth: "420px" },

  letter: {
    display: "inline-grid",
    placeItems: "center",
    minWidth: "20px",
    height: "20px",
    paddingInline: "3px",
    boxSizing: "border-box",
    fontSize: t.sm,
    fontWeight: t.w600,
    color: color.panel,
    backgroundColor: color.fg,
    verticalAlign: "middle",
    flexShrink: 0,
  },
  letterGhost: {
    color: color.fg,
    backgroundColor: "transparent",
    border: `1px solid ${color.rule2}`,
  },

  section: { marginTop: "40px" },
  secHead: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "8px 14px",
    paddingBottom: "12px",
    borderBottom: `1px solid ${color.rule2}`,
  },
  secTitle: {
    margin: 0,
    fontSize: t.xl,
    fontWeight: t.w600,
    letterSpacing: t.trackTitle,
    color: color.fg,
  },
  secAside: {
    flexBasis: "100%",
    margin: 0,
    fontSize: t.md,
    color: color.fg2,
    lineHeight: t.lh,
  },
  chip: {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    height: "26px",
    paddingInline: "10px",
    fontSize: t.md,
    color: color.fg2,
    border: `1px solid ${color.rule2}`,
  },
  chipLean: { color: color.fg, paddingLeft: "3px" },

  row: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(160px, 220px) minmax(0, 1fr) minmax(150px, 210px)",
      [media.phone]: "1fr",
    },
    columnGap: "24px",
    rowGap: "8px",
    paddingBlock: "16px",
    borderBottom: `1px solid ${color.rule}`,
  },
  label: {
    display: "grid",
    gap: "4px",
    alignContent: "start",
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.fg,
  },
  labelNote: {
    fontSize: t.sm,
    fontWeight: t.w400,
    color: color.fg2,
    lineHeight: t.lh,
  },
  body: { display: "grid", gap: "10px", minWidth: 0 },
  verdict: {
    fontSize: t.md,
    color: color.fg,
    lineHeight: t.lh,
    alignSelf: "start",
  },
  soft: { color: color.fg2 },
  quiet: { margin: 0, paddingBlock: "14px", fontSize: t.md, color: color.fg2 },

  bar: {
    display: "grid",
    gridTemplateColumns: "auto minmax(60px, 1fr) minmax(0, 46%)",
    alignItems: "center",
    columnGap: "12px",
  },
  track: { position: "relative", height: "8px", backgroundColor: color.rule },
  fill: {
    position: "absolute",
    insetBlock: 0,
    left: 0,
    backgroundColor: color.fg2,
  },
  fillWin: { backgroundColor: color.fg },
  fillLose: { backgroundColor: color.danger },
  na: { fontSize: t.md, color: color.fg2 },
  value: {
    display: "grid",
    gap: "2px",
    minWidth: 0,
    color: color.fg,
    textDecoration: "none",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    opacity: { default: 1, ":hover": 0.8 },
    transitionProperty: "opacity",
    transitionDuration: motion.fade,
    transitionTimingFunction: motion.easeOut,
  },
  num: {
    fontSize: t.lg,
    fontWeight: t.w600,
    fontVariantNumeric: "tabular-nums",
  },
  unit: { fontSize: t.md, fontWeight: t.w400, color: color.fg2 },
  sub: {
    fontSize: t.sm,
    color: color.fg2,
    fontVariantNumeric: "tabular-nums",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },

  fold: { borderBottom: `1px solid ${color.rule}` },
  foldSum: {
    cursor: "pointer",
    paddingBlock: "14px",
    fontSize: t.md,
    color: color.fg2,
    listStylePosition: "inside",
    ":hover": { color: color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },

  cols: { display: "grid", gap: "16px" },
  colCell: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr)",
    columnGap: "12px",
    alignItems: "start",
  },
  colBody: { display: "grid", gap: "4px", minWidth: 0 },
  school: {
    display: "grid",
    gap: "2px",
    ":not(:first-child)": { marginTop: "8px" },
  },
  schoolName: { fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  schoolM: { fontSize: t.md, color: color.fg2, lineHeight: t.lh },
  dim: { color: color.fg2 },
  floodHead: { fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  floodBad: { color: color.danger },
  floodSub: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },

  notes: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(3, minmax(0, 1fr))",
      [media.phone]: "1fr",
    },
    gap: "40px",
    marginTop: "56px",
    paddingTop: "24px",
    borderTop: `1px solid ${color.rule2}`,
  },
  note: { minWidth: 0 },
  h2: {
    marginTop: 0,
    marginBottom: "10px",
    fontSize: t.lg,
    fontWeight: t.w600,
    color: color.fg,
  },
  p: {
    marginTop: 0,
    marginBottom: "12px",
    fontSize: t.md,
    color: color.fg2,
    lineHeight: t.lhLede,
  },
  list: {
    margin: 0,
    marginBottom: "12px",
    paddingLeft: "16px",
    fontSize: t.md,
    color: color.fg,
    lineHeight: t.lhLede,
  },
  action: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: layout.hit,
    color: color.fg,
    textDecoration: "none",
    fontSize: t.md,
    borderBottom: `1px solid ${color.rule2}`,
    ":hover": { borderBottomColor: color.fg2 },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },

  add: {
    position: "relative",
    display: "grid",
    gap: "8px",
    alignContent: "start",
  },
  addCompact: { gap: "6px" },
  addLabel: { fontSize: t.md, color: color.fg2, marginTop: "6px" },
  input: {
    width: "100%",
    boxSizing: "border-box",
    height: layout.row,
    paddingInline: "12px",
    backgroundColor: color.raise,
    color: color.fg,
    fontSize: t.lg,
    fontFamily: t.family,
    border: `1px solid ${color.rule2}`,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  hits: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    zIndex: 4,
    listStyle: "none",
    margin: 0,
    marginTop: "4px",
    padding: "4px 0",
    backgroundColor: color.raise,
    border: `1px solid ${color.rule2}`,
  },
  hit: {
    paddingBlock: "8px",
    paddingInline: "12px",
    cursor: "pointer",
    color: color.fg2,
    fontSize: t.md,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  hitOn: { backgroundColor: color.rule, color: color.fg },
});
