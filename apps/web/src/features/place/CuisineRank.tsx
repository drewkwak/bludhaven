// "Which ZIP code has more Japanese restaurants than pizza places", "neighborhoods with the most
// taquerías": areas by their open restaurants of a cuisine (lib/cuisines), or the areas where one
// cuisine outnumbers another, biggest gap first. Each row opens its place.
import * as stylex from "@stylexjs/stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { getLocale } from "../../lib/i18n";
import {
  cityCount,
  cuisineOf,
  MIN_RESTAURANTS,
  placeCounts,
  rankCuisines,
  readCuisineCat,
  type CuisineAsk,
  type CuisineRanked,
  type CuisinesFile,
} from "../../lib/cuisines";
import type { Nav } from "../shell/Workspace";
import { Answer, s } from "./Answer";
import { useAnswerMap, useRowHover, type PaintInput } from "../../lib/answerPaint";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 15;
const COLS = "minmax(0,1fr) auto auto";
const st = stylex.create({ cols: { gridTemplateColumns: COLS } });
const cap = (t: string) => t.charAt(0).toLocaleUpperCase() + t.slice(1);

export function CuisineRank({
  cat,
  borough,
  boot,
  places,
  nav,
  ask,
}: {
  cat: string | undefined;
  borough?: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const x = readCuisineCat(cat);
  const file = useAsync(async () => {
    const man = await loadManifest(boot.root, boot.datasets, "restaurantlists");
    const path = man?.files?.cuisines;
    return path !== undefined ? await pubJson<CuisinesFile>(path).catch(() => null) : null;
  }, []).data;
  const ranked = file && x ? rankCuisines(file, x, borough) : undefined;
  const name = (id: string) => nameOf(x, id, places);
  const sub = (id: string) => (x?.grain === "zip" ? places?.nta[file?.zip_nta?.[id] ?? ""]?.[0] : undefined);
  useAnswerMap(file && x ? paintOf(file, x, wordsOf(x), borough) : null, [file, cat, borough]);
  const hover = useRowHover();
  const go = (id: string) =>
    x?.grain === "borough"
      ? nav({ focus: `borough:${id}`, query: undefined }, { push: true })
      : nav(
          { sel: [`${x?.grain ?? "nta"}:${id}`], level: x?.grain === "zip" ? "zip" : "nta", query: undefined },
          { push: true },
        );
  const words = x ? wordsOf(x) : undefined;
  return (
    <Answer
      label={msg.cu_label()}
      kick={msg.cu_kick()}
      headline={headlineOf(x, words, ranked, name)}
      lede={ledeOf(file, x, words)}
      note={
        file && ranked && ranked.rows.length > 0
          ? msg.cu_note({ since: file.since, min: String(MIN_RESTAURANTS) })
          : undefined
      }
      next={nextOf(x, words, ask)}
    >
      {x && ranked && ranked.rows.length > 0 ? (
        <Rows rows={ranked.rows.slice(0, SHOWN)} vs={x.order === "vs"} words={words} name={name} sub={sub} hover={hover} go={go} />
      ) : null}
    </Answer>
  );
}

type Words = { a: string; b: string; units: string };

function wordsOf(x: CuisineAsk): Words {
  const es = getLocale() === "es";
  const label = (k: string | undefined) => {
    const c = cuisineOf(k);
    if (!c) return "";
    return es ? c.es : c.en;
  };
  const units = { zip: msg.cu_units_zip, nta: msg.cu_units_nta, borough: msg.cu_units_borough }[x.grain]();
  return { a: label(x.a), b: label(x.b), units };
}

/** The map: the cuisine's restaurants by place, or A's share of A and B, at the list's level. */
function paintOf(file: CuisinesFile, x: CuisineAsk, w: Words, borough?: string): PaintInput | null {
  if (x.grain === "borough") return null;
  const one = x.grain === "zip" ? msg.cu_one_zip() : msg.cu_one_nta();
  const rows = placeCounts(file, x, borough);
  if (x.order === "vs") {
    const values = Object.fromEntries(rows.filter((r) => r.a + r.b > 0).map((r) => [r.id, Math.round((r.a / (r.a + r.b)) * 100)]));
    return { kind: "areas", level: x.grain, over: true, values, title: cap(msg.cu_map_title_vs({ a: w.a, b: w.b })), unit: msg.cu_map_unit_vs({ one }), high: msg.cu_map_high_vs({ a: w.a }), low: msg.cu_map_low_vs({ b: w.b }) };
  }
  const values = Object.fromEntries(rows.filter((r) => r.a > 0).map((r) => [r.id, r.a]));
  return { kind: "areas", level: x.grain, over: true, values, title: cap(msg.cu_map_title({ a: w.a })), unit: msg.cu_map_unit({ one }), high: msg.cu_map_high(), low: msg.cu_map_low() };
}

function nameOf(x: CuisineAsk | undefined, id: string, places: Places | undefined): string {
  if (x?.grain === "zip") return msg.cu_zip({ zip: id });
  if (x?.grain === "borough") return places?.borough[id]?.[0] ?? id;
  return places?.nta[id]?.[0] ?? id;
}

function headlineOf(
  x: CuisineAsk | undefined,
  w: Words | undefined,
  r: { rows: CuisineRanked[]; places: number } | undefined,
  name: (id: string) => string,
): string {
  if (!x || !w || !r) return msg.cu_label();
  const top = r.rows[0];
  if (x.order === "vs") {
    if (!top) return cap(msg.cu_headline_vs_none({ a: w.a, b: w.b, m: String(r.places), units: w.units }));
    return cap(
      msg.cu_headline_vs({
        a: w.a,
        b: w.b,
        n: String(r.rows.length),
        m: String(r.places),
        units: w.units,
        name: name(top.id),
        x: top.a.toLocaleString(),
        y: top.b.toLocaleString(),
      }),
    );
  }
  if (!top) return msg.cu_label();
  const tpl = x.order === "fewest" ? msg.cu_headline_fewest : msg.cu_headline_most;
  return tpl({ name: name(top.id), cuisine: w.a, n: top.a.toLocaleString() });
}

function ledeOf(file: CuisinesFile | null | undefined, x: CuisineAsk | undefined, w: Words | undefined): string {
  if (file === undefined) return msg.cu_reading();
  if (file === null || !x || !w) return msg.cu_unpublished();
  if (x.order === "vs")
    return msg.cu_lede_vs({
      a: w.a,
      b: w.b,
      x: cityCount(file, x.a).toLocaleString(),
      y: cityCount(file, x.b).toLocaleString(),
    });
  return msg.cu_lede({ cuisine: w.a, n: cityCount(file, x.a).toLocaleString() });
}

function nextOf(x: CuisineAsk | undefined, w: Words | undefined, ask: ((q: string) => void) | undefined) {
  if (!x || !w || !ask) return undefined;
  const units = { zip: "zip codes", nta: "neighborhoods", borough: "boroughs" }[x.grain];
  const a = cuisineOf(x.a)?.en ?? x.a;
  const b = cuisineOf(x.b)?.en;
  if (x.order === "vs" && b)
    return [
      {
        label: msg.cu_next_flip({ a: w.a, b: w.b }),
        go: () => ask(`${units} with more ${b} restaurants than ${a} restaurants`),
      },
      { label: msg.cu_next_most({ a: w.a }), go: () => ask(`${units} with the most ${a} restaurants`) },
    ];
  return undefined;
}

/** The ranked rows: the place, then the cuisine's count and all its restaurants, or the two cuisines' counts. */
function Rows({
  rows,
  vs,
  words,
  name,
  sub,
  hover,
  go,
}: {
  rows: CuisineRanked[];
  vs: boolean;
  words: Words | undefined;
  name: (id: string) => string;
  sub: (id: string) => string | undefined;
  hover: ReturnType<typeof useRowHover>;
  go: (id: string) => void;
}) {
  return (
    <>
      <div {...stylex.props(s.head, st.cols)} aria-hidden="true">
        <span />
        <span {...stylex.props(s.hcol)}>{vs ? cap(words?.a ?? "") : msg.cu_col_n()}</span>
        <span {...stylex.props(s.hcol)}>{vs ? cap(words?.b ?? "") : msg.cu_col_all()}</span>
      </div>
      <ol {...stylex.props(s.rows)}>
        {rows.map((r, i) => (
          <li key={r.id}>
            <button type="button" onClick={() => go(r.id)} {...hover(r.id)} {...stylex.props(s.row, s.button, st.cols)}>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name, i === 0 && s.strong)}>
                  {i + 1}. {name(r.id)}
                </span>
                {sub(r.id) !== undefined ? <span {...stylex.props(s.sub)}>{sub(r.id)}</span> : null}
              </span>
              <span {...stylex.props(s.val)}>{r.a.toLocaleString()}</span>
              <span {...stylex.props(s.val)}>{(vs ? r.b : r.all).toLocaleString()}</span>
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}
