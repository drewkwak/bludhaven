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
  type Violence as Kind,
  type ViolenceFile,
} from "../../lib/crime";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { ntasOf, placeName } from "./CrimeKinds";
import { useAnswerMap, useMarkRow } from "../../lib/answerPaint";
import { AnswerMarks } from "../../lib/answerMap";
import { useContext, useEffect, useState } from "react";
import { m as msg } from "../../paraglide/messages.js";
import { clauseSep } from "../../lib/andList";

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
  const title = msg.pl2_vi_title({ t });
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
    title,
    unit: msg.pl2_vi_map_unit({ subset: marked.length < d.rows.length ? "yes" : "no", n: count(marked.length), total: count(d.rows.length), name, from: String(d.from) }),
  } : null, [d, name]);
  const mk = useMarkRow();
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => {
    if (picked && picked.i >= SHOWN) setAll(true);
  }, [picked]);
  const listed = d ? (all ? marked : d.rows.slice(0, SHOWN)) : [];
  return (
    <Answer
      label={msg.pl2_vi_label({ t, name })}
      kick={msg.pl2_vi_kick({ t, name })}
      headline={
        d && top
          ? msg.pl2_vi_headline({ t, count: d.rows.length, n: count(d.rows.length), name, from: String(d.from), month: monthOf(top.m), place: placeOf(top).toLowerCase() })
          : d
            ? msg.pl2_vi_none({ t, name, from: String(d.from) })
            : msg.pl2_vi_label({ t, name })
      }
      lede={
        d === undefined
          ? msg.pl2_vi_reading({ t })
          : d === null
            ? msg.pl2_vi_unpublished({ t })
            : [
                msg.pl2_vi_lede(),
                ...(years.length
                  ? [msg.pl2_vi_by_year({ list: years.map((y) => `${y.year} ${count(y.n)}`).join(clauseSep()), partial: Number(last) === new Date().getFullYear() ? "yes" : "no" })]
                  : []),
              ].join(" ")
      }
      note={d ? msg.pl2_vi_note({ t }) : undefined}
      next={
        ask
          ? [
              {
                label: msg.pl2_vi_where_other({ t: other }),
                go: () => ask(`where did the ${other === "murder" ? "murders" : "shootings"} happen in ${name}`),
              },
              { label: msg.pl2_vi_kinds({ name }), go: () => ask(`what kinds of crime in ${name}`) },
            ]
          : undefined
      }
    >
      {d?.rows.length ? (
        <ol aria-label={msg.pl2_vi_recent({ t })} {...stylex.props(s.rows)}>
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
                    {msg.pl2_vi_record({ month: monthOf(r.m), fatal: t === "shooting" ? (r.f ? "yes" : "no") : "none", shot: r.v && r.v > 1 ? "yes" : "no", n: count(r.v ?? 0) })}
                  </p>
                  <p {...stylex.props(s.recordLine)}>
                    {[placeOf(r), r.nta ? places?.nta[r.nta]?.[0] : undefined, r.pct ? msg.pl2_vi_precinct({ pct: String(r.pct) }) : undefined, r.tract && places?.tract[r.tract] ? places.tract[r.tract]![0] : undefined].filter(Boolean).join(" · ")}
                  </p>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {marked.length > SHOWN ? <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>{all ? msg.pl2_show_fewer() : msg.pl2_show_all({ n: count(marked.length) })}</button> : null}
    </Answer>
  );
}
