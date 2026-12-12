// "Where do Dominicans live", "immigrants in Jackson Heights": where New Yorkers born abroad were
// born (the birthplace set, ACS B05006). For a country: how many New Yorkers were born there, the
// neighborhoods where most of them live (the map shades each by its share of residents), and the
// city's count year by year. For everyone born abroad: the countries, citywide or in the place
// asked about. Counts of people only; estimates too thin to read are left out (lib/birthplace).
import * as stylex from "@stylexjs/stylex";
import { count, type EntityRef } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { useAnswerMap } from "../../lib/answerPaint";
import { intlLocale } from "../../lib/i18n";
import {
  countriesIn,
  COUNTRIES,
  countryIn,
  countryName,
  hoodsOf,
  indexOf,
  seriesOf,
  sumRows,
  type BirthplaceSet,
  type BirthRow,
  type Hood,
} from "../../lib/birthplace";
import type { Nav } from "../shell/Workspace";
import { Answer, s, type Next } from "./Answer";
import { CountryItem, countrySub, H3, HereRow, HoodRows, pc, st, Years } from "./BirthplaceRows";
import { m as msg } from "../../paraglide/messages.js";
import { listSep } from "../../lib/andList";

const SHOWN = 12;
/** A borough's FIPS to the two letters its NTA ids start with. */
const NTA_BORO: Record<string, string> = { "36005": "BX", "36047": "BK", "36061": "MN", "36081": "QN", "36085": "SI" };
/** Rounded as the margins allow: "399,000", not "399,232". */
function about(n: number): string {
  if (n >= 10_000) return count(Math.round(n / 1000) * 1000);
  return count(n >= 1000 ? Math.round(n / 100) * 100 : n);
}

/** Where the question is: a borough, neighborhoods, or the city; its row and its 2015–2019 row. */
interface Where {
  boro?: string;
  ntas: string[];
  name?: string;
  here?: BirthRow;
  hereThen?: BirthRow;
}
function whereOf(set: BirthplaceSet, at: EntityRef[], places: Places | undefined): Where {
  const boro = at.find((e) => e.kind === "borough")?.id;
  const ntas = at.filter((e) => e.kind === "nta").map((e) => e.id);
  if (boro !== undefined)
    return {
      boro,
      ntas,
      name: places?.borough[boro]?.[0],
      here: set.borough[boro],
      hereThen: set.earlier?.borough[boro],
    };
  if (!ntas.length) return { ntas };
  const first = ntas[0] ?? "";
  return {
    ntas,
    name: places?.nta[first]?.[0],
    here: sumRows(ntas.map((id) => set.nta[id])),
    hereThen: sumRows(ntas.map((id) => set.earlier?.nta[id])),
  };
}

export function Birthplace({
  cat,
  at,
  boot,
  places,
  nav,
  ask,
}: {
  cat: string;
  at: EntityRef[];
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const set = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "birthplace");
    return m?.files?.set === undefined ? null : pubJson<BirthplaceSet>(m.files.set);
  }, []).data;
  const ci = set && cat !== "all" ? indexOf(set, cat) : undefined;
  const w: Where = set ? whereOf(set, at, places) : { ntas: [] };
  const hoods = set
    ? hoodsOf(
        set,
        ci ?? "all",
        w.boro === undefined ? undefined : (id) => id.startsWith(NTA_BORO[w.boro ?? ""] ?? "--"),
      )
    : [];
  const country = set && ci !== undefined ? countryIn(set, ci, intlLocale()) : "";
  const box = boxOf(w, places, ci, hoods);
  useBirthMap(set ?? undefined, { ci, country, hoods, box, key: `${cat}:${w.boro ?? w.ntas.join("+")}` });
  if (set === undefined) return <Answer label={msg.bp_label()} kick={msg.bp_label()} lede={msg.bp_reading()} />;
  if (set === null) return <Answer label={msg.bp_label()} kick={msg.bp_label()} lede={msg.bp_unpublished()} />;
  const next = ask ? nextOf(set, ci, w.name, ask) : undefined;
  const pick = (id: string) =>
    nav({ sel: [`nta:${id}`], level: "nta", rank: undefined, steps: [], query: undefined }, { push: true });
  const hoodName = (id: string) => places?.nta[id]?.[0] ?? id;
  if (ci !== undefined)
    return (
      <OneCountry set={set} ci={ci} country={country} w={w} hoods={hoods} hoodName={hoodName} pick={pick} next={next} />
    );
  return <AllCountries set={set} w={w} missing={cat !== "all"} ask={ask} next={next} />;
}

type BirthMap = { ci: number | undefined; country: string; hoods: Hood[]; box?: Box; key: string };
type Box = [number, number, number, number];

/** The bounds around some neighborhoods, widened by `pad` of their size on each side. */
function around(bbox: NonNullable<Places["bbox"]>, ids: string[], pad: number): Box | undefined {
  const boxes = ids.map((id) => bbox[`nta:${id}`]).filter((b) => b !== undefined);
  if (!boxes.length) return undefined;
  const [x0, y0, x1, y1] = boxes.reduce<Box>(
    (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const dx = (x1 - x0) * pad;
  const dy = (y1 - y0) * pad;
  return [x0 - dx, y0 - dy, x1 + dx, y1 + dy];
}

/**
 * Where the map frames the answer: a borough as it is; neighborhoods with their neighbors around
 * them; for one country citywide, the neighborhoods where most live, so the darkest places are in view.
 */
function boxOf(w: Where, places: Places | undefined, ci: number | undefined, top: Hood[]): Box | undefined {
  const bbox = places?.bbox;
  if (!bbox) return undefined;
  if (w.boro !== undefined) return bbox[`borough:${w.boro}`];
  if (w.ntas.length) return around(bbox, w.ntas, 1);
  if (ci === undefined || top.length === 0) return undefined;
  const most = [...top].sort((a, b) => b.n - a.n).slice(0, 8);
  return around(bbox, most.map((h) => h.id), 0.25);
}

/** Cuts that halve down from the highest share, so the few places where most live stand out. */
function halvingBreaks(values: number[]): number[] {
  const top = Math.max(0, ...values);
  const out: number[] = [];
  for (const d of [32, 16, 8, 4, 2]) {
    const b = Math.round((top / d) * 10) / 10;
    if (b > 0 && b > (out[out.length - 1] ?? 0)) out.push(b);
  }
  return out;
}

/** The map: each listed neighborhood shaded by its share of residents born in the country (or abroad). */
function useBirthMap(set: BirthplaceSet | undefined, { ci, country, hoods, box, key }: BirthMap) {
  useAnswerMap(
    set && hoods.length
      ? {
          kind: "areas",
          level: "nta",
          values: Object.fromEntries(hoods.map((h) => [h.id, Math.round(h.pct * 10) / 10])),
          over: true,
          title: ci === undefined ? msg.bp_map_title_all() : msg.bp_map_title_country({ country }),
          unit: msg.bp_map_unit({ years: set.years }),
          high: msg.bp_map_high(),
          low: msg.bp_map_low(),
          digits: 1,
          ...(ci === undefined ? {} : { breaks: halvingBreaks(hoods.map((h) => h.pct)) }),
          ...(box ? { box } : {}),
          fitKey: key,
        }
      : null,
    [set, key, ci],
  );
}

/** The next questions: everyone born abroad, and the city's biggest countries not asked about. */
function nextOf(
  set: BirthplaceSet,
  ci: number | undefined,
  place: string | undefined,
  ask: (q: string) => void,
): Next[] {
  const loc = intlLocale();
  const all =
    ci === undefined
      ? []
      : [
          {
            label: msg.bp_next_all(),
            go: () => ask(place === undefined ? msg.bp_ask_all() : msg.bp_ask_in({ place })),
          },
        ];
  const others = countriesIn(set, set.city.nyc)
    .filter((c) => c.i !== ci && COUNTRIES.some((x) => x.key === c.key))
    .slice(0, ci === undefined ? 3 : 2)
    .map((c) => {
      const country = countryIn(set, c.i, loc);
      return { label: countryName(set, c.i, loc), go: () => ask(msg.bp_ask_country({ country })) };
    });
  return [...all, ...others];
}

function OneCountry({
  set,
  ci,
  country,
  w,
  hoods,
  hoodName,
  pick,
  next,
}: {
  set: BirthplaceSet;
  ci: number;
  country: string;
  w: Where;
  hoods: Hood[];
  hoodName: (id: string) => string;
  pick: (id: string) => void;
  next?: Next[];
}) {
  const v = set.city.nyc.c[ci];
  const ranked = countriesIn(set, set.city.nyc);
  const rank = ranked.findIndex((c) => c.i === ci) + 1;
  const lede = [
    rank > 0 ? msg.bp_rank({ rank: String(rank), total: String(ranked.length) }) : "",
    hoods.length
      ? msg.bp_most_in({
          list: hoods
            .slice(0, 3)
            .map((h) => hoodName(h.id))
            .join(listSep()),
        })
      : "",
  ]
    .filter(Boolean)
    .join(" ");
  const title = w.boro !== undefined && w.name !== undefined ? msg.bp_hoods_in({ place: w.name }) : msg.bp_hoods();
  return (
    <Answer
      label={msg.bp_label()}
      kick={msg.bp_kick_country({ country, years: set.years })}
      headline={v?.[0] == null ? undefined : msg.bp_headline_country({ n: about(v[0]), country })}
      lede={lede}
      note={msg.bp_note({ years: set.years })}
      next={next}
    >
      {w.here && w.name !== undefined ? <HereRow row={w.here} ci={ci} name={w.name} /> : null}
      <HoodRows
        set={set}
        hoods={hoods.slice(0, SHOWN)}
        scale={railScale(hoods.map((h) => h.n))}
        title={title}
        hoodName={hoodName}
        pick={pick}
      />
      <Years rows={seriesOf(set, ci)} />
    </Answer>
  );
}

function AllCountries({
  set,
  w,
  missing,
  ask,
  next,
}: {
  set: BirthplaceSet;
  w: Where;
  missing: boolean;
  ask?: (q: string) => void;
  next?: Next[];
}) {
  const loc = intlLocale();
  const placed = w.here !== undefined && w.name !== undefined;
  const row = w.here ?? set.city.nyc;
  const fb = row.fb[0] ?? 0,
    pop = row.pop[0] ?? 0;
  const share = pc(pop > 0 ? (fb / pop) * 100 : 0);
  const list = countriesIn(set, row, placed ? w.hereThen : set.earlier?.city.nyc)
    .filter((c) => c.sure !== "thin")
    .slice(0, placed ? 10 : 15);
  const cityShare = new Map(countriesIn(set, set.city.nyc).map((c) => [c.i, c.pct]));
  const scale = railScale(list.map((c) => c.n));
  const headline = placed
    ? msg.bp_headline_place({ pct: share, place: w.name ?? "" })
    : msg.bp_headline_all({ n: about(fb), pct: share });
  const top = list
    .slice(0, 3)
    .map((c) => countryIn(set, c.i, loc))
    .join(listSep());
  const lede = [missing ? msg.bp_not_counted() : "", list.length ? msg.bp_top_countries({ list: top }) : ""]
    .filter(Boolean)
    .join(" ");
  const askOf = (name: string) =>
    placed ? `${msg.bp_ask_country({ country: name })} ${w.name ?? ""}` : msg.bp_ask_country({ country: name });
  return (
    <Answer
      label={msg.bp_label()}
      kick={msg.bp_kick_all({ years: set.years })}
      headline={headline}
      lede={lede}
      note={msg.bp_note({ years: set.years })}
      next={next}
    >
      <H3 left={placed ? msg.bp_countries_here() : msg.bp_countries()} right={set.years} />
      <ol {...stylex.props(s.rows, st.gap)}>
        {list.map((c, k) => {
          const name = countryName(set, c.i, loc);
          const canAsk = ask !== undefined && COUNTRIES.some((x) => x.key === c.key);
          const sub = countrySub(set, c, placed ? (cityShare.get(c.i) ?? 0) : undefined);
          return (
            <CountryItem
              key={c.key}
              name={name}
              sub={sub}
              n={c.n}
              scale={scale}
              top={k === 0}
              go={canAsk ? () => ask(askOf(countryIn(set, c.i, loc))) : undefined}
            />
          );
        })}
      </ol>
      {placed ? null : <Years rows={seriesOf(set, "all")} />}
    </Answer>
  );
}
