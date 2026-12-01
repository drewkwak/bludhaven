// "Where did the murders happen in Bed-Stuy?": every murder (or shooting) NYPD
// recorded in the place, as numbered marks on the map that light with their rows, and here by year
// and most recent first. At NYPD's generalized locations, by month; no victim or suspect details
// exist in the set, so none are worded.
import * as stylex from "@stylexjs/stylex";
import { count, type EntityRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import {
  incidentsIn,
  monthOf,
  perYear,
  placeOf,
  WORDS,
  type Violence as Kind,
  type ViolenceFile,
} from "../../lib/crime";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { ntasOf, placeName } from "./CrimeKinds";
import { useAnswerMap, useMarkRow } from "../../lib/answerPaint";
import { AnswerMarks } from "../../lib/answerMap";
import { useContext, useEffect, useState } from "react";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) auto";
/** The most incidents drawn as marks, newest first. */
const MARKED = 300;

/** The violence set's incidents of one kind in the place asked about (about 2 MB, read on demand). */
export async function violenceIn(boot: Boot, t: Kind, ntas: string[] | undefined) {
  const m = await loadManifest(boot.root, boot.datasets, "violence");
  if (!m?.files?.index) return null;
  const f = await pubJson<ViolenceFile>(m.files.index);
  return { from: f.from, rows: incidentsIn(f.incidents, t, ntas) };
}

export function Violence({
  t,
  at,
  boot,
  places,
  ask,
}: {
  t: Kind;
  at: EntityRef[];
  boot: Boot;
  places: Places | undefined;
  ask?: (q: string) => void;
}) {
  const ntas = ntasOf(at, places);
  const name = placeName(at, places);
  const w = WORDS[t];
  const d = useAsync(() => violenceIn(boot, t, ntas), [t, ntas?.join()]).data;
  const top = d?.rows[0];
  const last = top?.m.slice(0, 4);
  const years = d && last ? perYear(d.rows, d.from, Number(last)) : [];
  const other: Kind = t === "murder" ? "shooting" : "murder";
  // Each one a numbered mark, newest first as in the list; the list shows them all on request.
  const [all, setAll] = useState(false);
  const marked = d ? d.rows.slice(0, MARKED) : [];
  useAnswerMap(d && marked.length ? {
    kind: "marks",
    marks: marked.map((r) => ({ lon: r.x, lat: r.y })),
    title: w.title,
    unit: `${count(marked.length)}${marked.length < d.rows.length ? ` most recent of ${count(d.rows.length)}` : ""} in ${name} since ${d.from}`,
  } : null, [d, name]);
  const mk = useMarkRow();
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => {
    if (picked && picked.i >= SHOWN) setAll(true);
  }, [picked]);
  const listed = d ? (all ? marked : d.rows.slice(0, SHOWN)) : [];
  return (
    <Answer
      label={`${w.title} in ${name}`}
      kick={`Records · ${w.many} NYPD recorded · ${name}`}
      headline={
        d && top ? (
          <>
            {count(d.rows.length)} {d.rows.length === 1 ? `${w.one} was` : `${w.many} were`} recorded in {name} since{" "}
            {d.from}; the most recent in {monthOf(top.m)}, {placeOf(top).toLowerCase()}.
          </>
        ) : d ? (
          <>
            No {w.one} was recorded in {name} since {d.from}.
          </>
        ) : (
          `${w.title} in ${name}`
        )
      }
      lede={
        d === undefined ? (
          `Reading NYPD's ${w.one} locations…`
        ) : d === null ? (
          `${w.title} by location aren't published yet.`
        ) : (
          <>
            Each numbered dot on the map is one, at the location NYPD publishes. NYPD moves each to the middle of its block or
            the nearest intersection, so a dot marks the block, not the building.{" "}
            {years.length
              ? `By year: ${years.map((y) => `${y.year} ${count(y.n)}`).join(", ")}${Number(last) === new Date().getFullYear() ? " (so far)" : ""}.`
              : ""}
          </>
        )
      }
      note={
        d
          ? t === "shooting"
            ? "NYPD shooting incidents by month. Fatal ones also count as murders."
            : "Murder and non-negligent manslaughter as NYPD records it, by month."
          : undefined
      }
      next={
        ask
          ? [
              {
                label: `Where were the ${WORDS[other].many}?`,
                go: () => ask(`where did the ${WORDS[other].many} happen in ${name}`),
              },
              { label: `What kinds of crime in ${name}?`, go: () => ask(`what kinds of crime in ${name}`) },
            ]
          : undefined
      }
    >
      {d?.rows.length ? (
        <ol aria-label={`Most recent ${w.many}`} {...stylex.props(s.rows)}>
          {listed.map((r, i) => (
            <li key={`${r.m}:${i}`}>
              <button type="button" {...mk.row(i)} {...stylex.props(s.row, s.button, mk.lit === i && s.lit)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n, mk.lit === i && s.nLit)}>{i + 1}</span>
                <span {...stylex.props(s.name)}>
                  {placeOf(r)}
                  {!ntas && r.nta ? ` · ${places?.nta[r.nta]?.[0] ?? ""}` : ""}
                </span>
                <span {...stylex.props(s.val)}>{monthOf(r.m)}</span>
              </button>
              {mk.open === i ? (
                <div {...stylex.props(s.record)}>
                  <p {...stylex.props(s.recordLine)}>
                    {monthOf(r.m)}{t === "shooting" ? (r.f ? ", fatal" : ", not fatal") : ""}{r.v && r.v > 1 ? `, ${count(r.v)} people shot` : ""}.
                  </p>
                  <p {...stylex.props(s.recordLine)}>
                    {[placeOf(r), r.nta ? places?.nta[r.nta]?.[0] : undefined, r.pct ? `NYPD precinct ${r.pct}` : undefined, r.tract && places?.tract[r.tract] ? places.tract[r.tract]![0] : undefined].filter(Boolean).join(" · ")}
                  </p>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {marked.length > SHOWN ? <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>{all ? "Show fewer" : `Show all ${count(marked.length)}`}</button> : null}
    </Answer>
  );
}
