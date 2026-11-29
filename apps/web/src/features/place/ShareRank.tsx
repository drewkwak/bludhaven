// A share of a category, ranked (usefulness Q35, "where are street trees dying?"): for one dataset,
// the part of each place's count that falls in the asked categories, from the dataset's own category
// cubes, against the city's share. Any dataset with categories works; the words come from
// lib/share.ts or the category labels. Rows map the place.
import * as stylex from "@stylexjs/stylex";
import { count, type LayerId } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { eventFrame } from "../../lib/eventFrame";
import { railScale } from "../../lib/rail";
import { pct, SHARE_WORDS, shareKey, shareRows } from "../../lib/share";
import type { Nav } from "../shell/Workspace";
import { Answer, Rail, s } from "./Answer";
import { WorthKnowing } from "./WorthKnowing";

const SHOWN = 12;
const COLS = "20px minmax(0,1fr) 112px";
const MIN = { nta: 300, tract: 50, zip: 300 } as const;
const WORD = {
  nta: "neighborhoods",
  tract: "tracts",
  zip: "ZIP codes",
} as const;
type Level = keyof typeof MIN;

export function ShareRank({
  dataset,
  cats,
  q = "",
  boot,
  places,
  nav,
  ask,
}: {
  dataset: string;
  cats: string[];
  q?: string;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  ask?: (q: string) => void;
}) {
  const level: Level = /\btracts?\b/i.test(q)
    ? "tract"
    : /\bzip/i.test(q)
      ? "zip"
      : "nta";
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, dataset);
    if (!m) return null;
    const [all, ...parts] = await Promise.all(
      [undefined, ...cats].map((c) => eventFrame(m, 9999, c, undefined, level)),
    );
    if (
      !all ||
      all.level !== level ||
      parts.some((p) => !p || p.level !== level)
    )
      return null;
    const val = (f: NonNullable<typeof all>) =>
      f.frame.areas.map((a) => a.value);
    const rows = shareRows(
      all.frame.ids,
      val(all),
      parts.map((p) => val(p!)),
      MIN[level],
    );
    const h = m.headline as
      | {
          city?: { values?: number[] };
          cityByCategory?: Record<string, number[]>;
        }
      | undefined;
    const cityAll = h?.city?.values?.at(-1);
    const cityPart = cats.reduce(
      (a, c) => a + (h?.cityByCategory?.[c]?.at(-1) ?? 0),
      0,
    );
    const labels = cats.map(
      (c) => all.categories.find((x) => x.key === c)?.label ?? c,
    );
    return {
      rows,
      period: all.period,
      city: cityAll ? cityPart / cityAll : undefined,
      labels,
      scale: railScale(rows.map((r) => r.share)),
    };
  }, [dataset, cats.join(","), level]).data;
  const words = SHARE_WORDS[shareKey(dataset, cats)] ?? {
    what: `${dataset} records`,
    part: d ? `marked ${d.labels.join(" or ").toLowerCase()}` : "",
  };
  const name = (id: string) =>
    (level === "nta"
      ? places?.nta[id]?.[0]
      : level === "zip"
        ? `ZIP ${id}`
        : places?.tract[id]?.[0].replace("Census tract", "Tract")) ?? id;
  const go = (id: string) =>
    nav(
      {
        layers: [dataset as LayerId, "boro"],
        sel: [`${level}:${id}`],
        level,
        rank: undefined,
        steps: [],
        cat: cats[0],
        query: undefined,
      },
      { push: true },
    );
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  const times = top && d?.city ? top.share / d.city : undefined;
  const dying = cats.includes("poor");
  return (
    <Answer
      label={`Share of ${words.what}`}
      kick={`Rank · share ${words.part} · ${WORD[level]}${d ? ` · ${d.period}` : ""}`}
      headline={
        top && d ? (
          <>
            {name(top.id)} has the highest share of {words.what} {words.part}:{" "}
            {pct(top.share)}, {count(top.n)} of {count(top.total)}
            {d.city != null
              ? `, against ${pct(d.city)} across the city${times && times >= 1.5 ? ` (${times.toFixed(1)}×)` : ""}`
              : ""}
            .
          </>
        ) : (
          `Where the most ${words.what} are ${words.part}`
        )
      }
      lede={
        d === undefined
          ? `Reading ${words.what}…`
          : d === null
            ? `${words.what[0]!.toUpperCase()}${words.what.slice(1)} by category aren't published at this level.`
            : `The share of each ${level === "nta" ? "neighborhood" : level === "zip" ? "ZIP code" : "tract"}'s ${words.what} ${words.part}, among ${d.rows.length} ${WORD[level]} with at least ${MIN[level]}. Each rail is every one of them: the notch is the median.`
      }
      note={
        words.note ??
        (d
          ? "A share depends on what was counted: places with few records swing more, so small ones are left out."
          : undefined)
      }
      next={
        top && ask
          ? [
              { label: `Map ${name(top.id)}`, go: () => go(top.id) },
              dying
                ? {
                    label: "Healthiest trees instead",
                    go: () => ask(`where are street trees healthiest`),
                  }
                : {
                    label: "Where trees are dying",
                    go: () => ask(`where are street trees dying`),
                  },
              {
                label:
                  level === "tract" ? "By neighborhood" : "By census tract",
                go: () =>
                  ask(
                    `where are street trees ${dying ? "dying" : "healthiest"}${level === "tract" ? "" : " by tract"}`,
                  ),
              },
            ]
          : undefined
      }
    >
      {shown.length && d ? (
        <>
          <ol {...stylex.props(s.rows)}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => go(r.id)}
                  {...stylex.props(s.row, s.button)}
                  style={{ gridTemplateColumns: COLS }}
                >
                  <span {...stylex.props(s.n)}>{i + 1}</span>
                  <span {...stylex.props(s.who)}>
                    <span {...stylex.props(s.name, i === 0 && s.strong)}>
                      {name(r.id)}
                    </span>
                    <span {...stylex.props(s.sub)}>
                      {count(r.n)} of {count(r.total)}
                    </span>
                  </span>
                  <span {...stylex.props(s.cell)}>
                    <span {...stylex.props(s.val, i === 0 && s.strong)}>
                      {pct(r.share)}
                    </span>
                    <Rail
                      scale={d.scale}
                      value={r.share}
                      strong={i === 0}
                      title={`${pct(r.share)} of ${words.what} ${words.part}`}
                    />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {top ? (
            <WorthKnowing
              level={level}
              id={top.id}
              name={name(top.id)}
              boot={boot}
              nav={nav}
              skip={new Set(cats.map((c) => `${dataset}.${c}`).concat(dataset))}
              lead={`Also true of ${name(top.id)}:`}
            />
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
