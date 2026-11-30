// "Where did the murders happen in Bed-Stuy?" (Andrew, Nov 30): every murder (or shooting) NYPD
// recorded in the place, as dots on the map (features/shell/Workspace draws them) and here by year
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

const SHOWN = 12;
const COLS = "minmax(0,1fr) auto";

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
            Each dot on the map is one, at the location NYPD publishes. NYPD moves each to the middle of its block or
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
            ? "Shooting incidents NYPD recorded, by month. A fatal shooting is usually also counted as a murder."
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
          {d.rows.slice(0, SHOWN).map((r, i) => (
            <li key={`${r.m}:${i}`} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.name)}>
                {placeOf(r)}
                {!ntas && r.nta ? ` · ${places?.nta[r.nta]?.[0] ?? ""}` : ""}
              </span>
              <span {...stylex.props(s.val)}>{monthOf(r.m)}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
