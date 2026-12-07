// "Which subway station has the most crimes", "safest subway line": NYPD's major felonies in the
// subway, by station complex or by line (lib/subwayCrime), counted or per million rides. Each
// station opens on the Subway map.
import * as stylex from "@stylexjs/stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { localHref } from "../../lib/i18n";
import { subwayMapHref } from "../../lib/tripAsk";
import { rankSubwayCrime, readCat, systemRate, type Ranked, type SubwayCrimeSet } from "../../lib/subwayCrime";
import { Answer, num, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

const COLS = "minmax(0,1fr) auto auto";
const st = stylex.create({ cols: { gridTemplateColumns: COLS } });

export function SubwayCrime({ cat, boot, ask }: { cat: string | undefined; boot: Boot; ask?: (q: string) => void }) {
  const { grain, order, kind } = readCat(cat);
  const set = useAsync(async () => {
    const man = await loadManifest(boot.root, boot.datasets, "subwaycrime");
    const index = man?.files?.index;
    return index !== undefined ? await pubJson<SubwayCrimeSet>(index).catch(() => null) : null;
  }, []).data;
  const rows = set ? rankSubwayCrime(set, { grain, order, kind }) : [];
  const what = kind === "violent" ? msg.sc_violent() : msg.sc_major();
  const any = grain === "line" ? msg.sc_any_line() : msg.sc_any_station();
  const nameOf = (r: Ranked) => (grain === "line" ? msg.sc_line_name({ route: r.name }) : r.name);
  const top = rows[0];
  const year = String(set?.year ?? "");
  const headline = (() => {
    if (!top) return msg.sc_label();
    if (order === "count")
      return msg.sc_headline_count({ name: nameOf(top), n: top.n.toLocaleString(), what, year, any });
    const tpl = order === "low" ? msg.sc_headline_low : msg.sc_headline_rate;
    return tpl({ name: nameOf(top), rate: num(top.rate), what, year, any });
  })();
  const lede = (() => {
    if (set === undefined) return msg.sc_reading();
    if (set === null) return msg.sc_unpublished();
    return msg.sc_lede({ rate: num(systemRate(set, kind)) });
  })();
  const say = (words: string) => ask?.(words);
  const next =
    ask && top
      ? [
          order === "count"
            ? { label: msg.sc_next_rate(), go: () => say(`most dangerous subway ${grain}s per rider`) }
            : { label: msg.sc_next_count(), go: () => say(`which subway ${grain} has the most crimes`) },
          order === "low"
            ? { label: msg.sc_next_rate(), go: () => say(`most dangerous subway ${grain}s per rider`) }
            : { label: msg.sc_next_safest(), go: () => say(`safest subway ${grain}s`) },
          grain === "line"
            ? { label: msg.sc_next_stations(), go: () => say("which subway station has the most crimes") }
            : { label: msg.sc_next_lines(), go: () => say("safest subway line") },
        ]
      : undefined;
  return (
    <Answer
      label={msg.sc_label()}
      kick={msg.sc_kick({ year })}
      headline={headline}
      lede={lede}
      note={rows.length ? msg.sc_note() : undefined}
      next={next}
    >
      {rows.length ? <Rows rows={rows} line={grain === "line"} nameOf={nameOf} /> : null}
    </Answer>
  );
}

/** The ranked rows: name and routes, the count, the rate. A station opens on the Subway map. */
function Rows({ rows, line, nameOf }: { rows: Ranked[]; line: boolean; nameOf: (r: Ranked) => string }) {
  return (
    <>
      <div {...stylex.props(s.head, st.cols)} aria-hidden="true">
        <span />
        <span {...stylex.props(s.hcol)}>{msg.sc_col_n()}</span>
        <span {...stylex.props(s.hcol)}>{msg.sc_col_rate()}</span>
      </div>
      <ol {...stylex.props(s.rows)}>
        {rows.map((r, i) => {
          const cells = (
            <>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.strong)}>
                  {i + 1}. {nameOf(r)}
                </span>
                {line ? null : <span {...stylex.props(s.sub)}>{r.routes}</span>}
              </span>
              <span {...stylex.props(s.val)}>{r.n.toLocaleString()}</span>
              <span {...stylex.props(s.val)}>{num(r.rate)}</span>
            </>
          );
          return (
            <li key={r.key}>
              {r.at ? (
                <a
                  href={localHref(subwayMapHref(r.at[0], r.at[1], 16))}
                  {...stylex.props(s.row, s.button, s.anchor, st.cols)}
                >
                  {cells}
                </a>
              ) : (
                <div {...stylex.props(s.row, st.cols)}>{cells}</div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
