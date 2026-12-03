// A kind of place in an area ("laundromats in Astoria", "libraries near Grand Central"), from
// lib/kindPlaces: each place a numbered dot on the map, a row here, and its card under the row when
// picked. A row and its dot light each other; picking a row takes the map to it.
import * as stylex from "@stylexjs/stylex";
import { count, type EntityRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { parseQuestion } from "../../lib/parse";
import { areaOf, inArea, kindMatch, kindPlaces, NEAR_M, type Area } from "../../lib/kindPlaces";
import { loadNames, namedPlaceOf } from "../../lib/namedPlaces";
import { useAnswerMap, useMarkRow } from "../../lib/answerPaint";
import { AnswerMarks } from "../../lib/answerMap";
import { useContext, useEffect, useState } from "react";
import { Answer, s } from "./Answer";
import { groupName } from "../../lib/ntaName";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 12;
/** The most places drawn as dots. */
const MARKED = 300;
const COLS = "20px minmax(0,1fr)";

export function KindPlaces({
  q,
  at,
  boot,
  places,
}: {
  q: string;
  at: EntityRef[];
  boot: Boot;
  places: Places | undefined;
}) {
  const d = useAsync(async () => {
    if (!places) return undefined;
    const m = await kindMatch(q, boot);
    if (!m) return null;
    // A spot the question names: an address, or a place known by its name ("near Grand Central").
    let spot: { at: [number, number]; name: string } | undefined;
    const p = parseQuestion(q, places).place;
    if (p?.kind === "address") spot = { at: p.center, name: p.name };
    else if (!at.some((e) => e.kind !== "city")) {
      const names = await loadNames(boot).catch(() => undefined);
      const n = names ? namedPlaceOf(q, names) : undefined;
      if (n) spot = { at: [n.place.x, n.place.y], name: n.name };
    }
    // A neighborhood of several parts travels as its first part (a records query holds one entity):
    // the question names the whole of it ("Astoria" is four).
    const whole =
      p?.kind === "nta" && at.some((e) => e.kind === "nta" && p.id.split("+").includes(e.id))
        ? [{ kind: "nta", id: p.id }]
        : at;
    const area = areaOf(whole, places, spot?.at);
    const rows = area ? inArea(await kindPlaces(m, boot), area, places) : [];
    return { m, area, spot, rows };
  }, [q, at.map((e) => `${e.kind}:${e.id}`).join(), !!places]).data;
  const { where, bare } = !d?.area ? { where: msg.pl_kind_citywide(), bare: msg.pl_kind_citywide() } : whereOf(d.area, places, d.spot?.name);
  const rows = d?.rows ?? [];
  const marked = rows.slice(0, MARKED);
  const label = d?.m.label ?? msg.pl_kind_places();
  const [all, setAll] = useState(false);
  const shown = all ? marked : marked.slice(0, SHOWN);
  useAnswerMap(
    marked.length
      ? {
          kind: "marks",
          marks: marked.map((r) => ({ lon: r.lon, lat: r.lat })),
          title: label,
          unit: msg.pl_kind_unit({ n: count(marked.length), where }),
        }
      : null,
    [d, where],
  );
  const mk = useMarkRow();
  const picked = useContext(AnswerMarks).picked;
  useEffect(() => {
    if (picked && picked.i >= SHOWN) setAll(true);
  }, [picked]);
  const lower = label.toLowerCase();
  return (
    <Answer
      label={label}
      kick={msg.pl_kind_kick({ what: lower, where: bare })}
      headline={
        !d
          ? label
          : !d.area
            ? msg.pl_kind_name_one({ label })
            : rows.length
              ? msg.pl_kind_count({ label, n: count(rows.length), where })
              : msg.pl_kind_none({ what: lower, where })
      }
      lede={
        d === undefined
          ? msg.pl_kind_loading()
          : d === null
            ? msg.pl_kind_missing()
            : [
                d.m.gap,
                rows.length > MARKED ? msg.pl_kind_first({ n: count(MARKED) }) : undefined,
                d.area?.kind === "near" ? msg.pl_kind_nearest() : undefined,
              ]
                .filter(Boolean)
                .join(" ") || undefined
      }
      note={
        d
          ? d.m.source === "dcwp"
            ? msg.pl_kind_note_dcwp()
            : d.m.source === "facility"
              ? msg.pl_kind_note_facility()
              : msg.pl_kind_note_names()
          : undefined
      }
    >
      {shown.length ? (
        <ol aria-label={label} {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.id}>
              <button
                type="button"
                {...mk.row(i)}
                {...stylex.props(s.row, s.button, mk.lit === i && s.lit)}
                style={{ gridTemplateColumns: COLS }}
              >
                <span {...stylex.props(s.n, mk.lit === i && s.nLit)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{r.name}</span>
                  {r.sub ? <span {...stylex.props(s.sub)}>{r.sub}</span> : null}
                </span>
              </button>
              {mk.open === i ? (
                <div {...stylex.props(s.record)}>
                  {[...r.lines, hoodOf(r.tract, places)].filter(Boolean).map((l) => (
                    <p key={l} {...stylex.props(s.recordLine)}>
                      {l}
                    </p>
                  ))}
                  {r.link ? (
                    <a href={localHref(r.link.href)} {...stylex.props(s.recordLine, s.link)}>
                      {r.link.label}
                    </a>
                  ) : r.tract ? (
                    <a href={localHref(`/t/${r.tract}`)} {...stylex.props(s.recordLine, s.link)}>
                      {msg.pl_kind_blocks()}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {marked.length > SHOWN ? (
        <button type="button" onClick={() => setAll(!all)} {...stylex.props(s.more)}>
          {all ? msg.pl_show_fewer() : msg.pl_show_all({ n: count(marked.length) })}
        </button>
      ) : null}
    </Answer>
  );
}

/**
 * The area as words with its preposition ("in Astoria", "within 800 m of Grand Central"), and bare
 * for the kicker ("Astoria").
 */
function whereOf(a: Area, places: Places | undefined, spot?: string): { where: string; bare: string } {
  if (a.kind === "near") {
    const near = msg.pl_kind_near({ m: String(NEAR_M), spot: spot ?? msg.pl_kind_the_spot() });
    return { where: near, bare: near };
  }
  const name = a.kind === "borough" ? a.name : a.kind === "tract" ? places?.tract[a.id]?.[0] ?? a.id : groupName(a.ids.map((id) => places?.nta[id]?.[0] ?? id));
  return { where: msg.pl_kind_in({ name }), bare: name };
}

/** "Lower East Side, Manhattan": the neighborhood a place's tract is in. */
function hoodOf(tract: string | undefined, places: Places | undefined): string | undefined {
  const t = tract ? places?.tract[tract] : undefined;
  const n = t ? places?.nta[t[1]]?.[0] : undefined;
  return n && t ? `${n}, ${t[2]}` : undefined;
}
