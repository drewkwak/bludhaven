// The profile (ADR 0015): "tell me everything about this tract". The standouts come first: the
// counts that fall in the top or bottom 5% of every area of the same kind and are clear of chance.
// Each one shows a percentile rail with the typical area marked. After that come the published
// findings for the place, and then every other dataset grouped by theme. Clicking any row maps that
// dataset with this place kept. No dataset has code of its own here.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count, findingPath, type Finding, type LayerId, type ViewSearch } from "@bludhaven/schema";
import { CATALOG, domainOfId, indexEntry, LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { buildProfile, STANDOUT_PCT, standingWords, typicalWords, type AroundRow, type ProfileItem, type ProfileLevel, type RankFile } from "../../lib/profile";
import { modeYear, yearCandidates, yearMoves } from "../../lib/yearMoves";
import { getFindings } from "../findings/fns";
import type { Nav } from "../shell/Workspace";
import { WorthKnowing } from "./WorthKnowing";
import { StudyLinks } from "../studies/StudyLinks";
import { localHref } from "../../lib/i18n";

const WORD: Record<ProfileLevel, string> = { tract: "tract", nta: "neighborhood", zip: "ZIP" };
const MINUS = "−";

export function ProfilePanel({ level, id, boot, places, nav }: { level: ProfileLevel; id: string; boot: Boot; places: Places | undefined; nav: Nav; search?: ViewSearch }) {
  const data = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "around");
    if (!m?.profiles) return null;
    const hasRank = !!(m.headline as { rank?: boolean } | undefined)?.rank;
    const [row, rank] = await Promise.all([
      pubJson<AroundRow>(`${m.profiles}${level}/${id}.json`).catch(() => ({}) as AroundRow),
      hasRank ? pubJson<RankFile>(`${m.profiles}rank/${level}/${id}.json`).catch(() => null) : Promise.resolve(null),
    ]);
    return { row, rank };
  }, [level, id]);
  const nta = level === "tract" ? places?.tract[id]?.[1] : level === "nta" ? id : undefined;
  const found = useAsync(boot.root.datasets.findings ? async () => {
    const r = await getFindings();
    const all: Finding[] = r.ok && r.v ? r.v.findings : [];
    return all.filter((f) => (f.level === "nta" && f.geo_id === nta) || (f.level === "zip" && level === "zip" && f.geo_id === id)).slice(0, 3);
  } : null, [nta, level, id]).data ?? [];

  const name = level === "tract" ? `${(places?.tract[id]?.[0] ?? `Tract ${id}`).replace("Census tract", "Tract")}${nta && places?.nta[nta] ? `, ${places.nta[nta]![0]}` : ""}`
    : level === "nta" ? places?.nta[id]?.[0] ?? `Neighborhood ${id}` : `ZIP ${id}`;
  const p = data.data ? buildProfile(data.data.row, data.data.rank, {
    name: (ds) => (LAYER_INFO[ds as LayerId] && boot.root.datasets[ds] ? LAYER_INFO[ds as LayerId]!.name : undefined),
    domain: domainOfId,
    domains: CATALOG,
    weight: (ds) => { const x = indexEntry(ds); return x?.archived ? 0 : (x?.tier ?? 1) === 1 ? 2 : 1; },
  }) : undefined;
  // The latest year's clearest moves, against the city's move in the same dataset (manifest headline).
  // "Latest" is the year most datasets end on: a few snapshot sets carry this calendar year.
  const latest = p ? modeYear([...p.standouts, ...p.groups.flatMap((g) => g.items)].map((x) => x.year)) : 0;
  const cands = p ? yearCandidates([...p.standouts, ...p.groups.flatMap((g) => g.items)].filter((x) => (indexEntry(x.ds)?.tier ?? 1) === 1 && !indexEntry(x.ds)?.archived), latest).slice(0, 12) : [];
  const moves = useAsync(cands.length ? async () => {
    const city = new Map<string, number | null>();
    await Promise.all(cands.map(async (x) => {
      const h = (await loadManifest(boot.root, boot.datasets, x.ds).catch(() => undefined))?.headline as { city?: { years: number[]; values: number[] } } | undefined;
      const ys = h?.city?.years ?? [], vs = h?.city?.values ?? [];
      const a = vs[ys.indexOf(x.year! - 1)], b = vs[ys.indexOf(x.year!)];
      city.set(x.ds, a && b != null && ys.includes(x.year! - 1) && ys.includes(x.year!) ? (b / a - 1) * 100 : null);
    }));
    return yearMoves(cands, (ds) => city.get(ds) ?? null);
  } : null, [level, id, cands.map((x) => x.ds).join()]).data ?? [];
  const pcs = (v: number) => `${v >= 0 ? "+" : MINUS}${Math.abs(Math.round(v))}%`;
  const here = `${level}:${id}`;
  const show = (ds: string) => (level === "tract"
    ? nav({ layers: [ds as LayerId, "boro"], sel: [here], level: "tract", rank: undefined, steps: [], cat: undefined, query: undefined }, { push: true })
    : nav({ layers: [ds as LayerId, "boro"], focus: here, sel: [], level: "tract", rank: undefined, steps: [], cat: undefined, query: undefined }, { push: true }));

  return (
    <section aria-label={`Everything about ${name}`} {...stylex.props(s.panel)}>
      <p {...stylex.props(s.kick)}>Everything here</p>
      <h2 {...stylex.props(s.title)}>{name}</h2>
      {p ? (
        <p {...stylex.props(s.lede)}>
          {p.standouts.length
            ? `${p.standouts.length === 1 ? "One count stands" : `${p.standouts.length} counts stand`} out against all ${count(p.areas)} ${WORD[level]}s${p.homes ? `, sized for its ${count(Math.round(p.homes))} homes` : ""}.`
            : `Nothing here is in the top or bottom ${STANDOUT_PCT}% of ${WORD[level]}s by more than chance${p.homes ? `, for its ${count(Math.round(p.homes))} homes` : ""}.`}
        </p>
      ) : <p {...stylex.props(s.lede)}>{data.loading ? "Reading every dataset for this place…" : "No datasets are indexed for this place yet."}</p>}

      {p?.standouts.length ? (
        <ul {...stylex.props(s.rows)} aria-label="Stands out">
          {p.standouts.map((x) => <Standout key={x.ds} x={x} level={level} onPick={() => show(x.ds)} />)}
        </ul>
      ) : null}

      {moves.length ? (
        <>
          <h3 {...stylex.props(s.h)}>Moved most in {moves[0]!.year}, against the city</h3>
          <ul {...stylex.props(s.rows)} aria-label={`Moved most in ${moves[0]!.year}`}>
            {moves.map((x) => (
              <li key={x.ds}>
                <button type="button" onClick={() => show(x.ds)} {...stylex.props(s.row)}>
                  <span {...stylex.props(s.name, s.strong)}>{LAYER_INFO[x.ds as LayerId]?.name ?? x.ds}</span>
                  <span {...stylex.props(s.val, s.strong)}>{pcs(x.pct)}</span>
                  <span {...stylex.props(s.sub, s.wide)}>{count(x.prev)} in {x.year - 1} → {count(x.n)} in {x.year}{x.city != null ? ` · the city ${pcs(x.city)}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {p ? <WorthKnowing level={level} id={id} name={name} boot={boot} nav={nav} skip={new Set(p.standouts.map((x) => x.ds))} /> : null}
      <StudyLinks nta={nta} zip={level === "zip" ? id : undefined} inset={false} />

      {found.length ? (
        <>
          <h3 {...stylex.props(s.h)}>Found in {level === "tract" ? "its neighborhood" : `this ${WORD[level]}`}</h3>
          <ul {...stylex.props(s.rows)}>
            {found.map((f) => (
              <li key={findingPath(f.id)} {...stylex.props(s.finding)}>
                <a href={localHref(findingPath(f.id))} {...stylex.props(s.fLink)}>{f.text}</a>
                <span {...stylex.props(s.sub)}>{f.caveat}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {p?.groups.map((g) => (
        <details key={g.domain} {...stylex.props(s.group)} open={g.items.length <= 4}>
          <summary {...stylex.props(s.sum)}><span>{g.name}</span><span {...stylex.props(s.sub)}>{g.items.length}</span></summary>
          <ul {...stylex.props(s.rows)}>
            {g.items.map((x) => (
              <li key={x.ds}>
                <button type="button" onClick={() => show(x.ds)} {...stylex.props(s.row)}>
                  <span {...stylex.props(s.name)}>{x.name}</span>
                  <span {...stylex.props(s.val)}>{count(x.n)}{x.approx ? "*" : ""}</span>
                  <span {...stylex.props(s.sub, s.wide)}>{[x.year, x.common && x.pct !== null ? standingWords(x, level) : null].filter(Boolean).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ))}
      {p?.groups.some((g) => g.items.some((x) => x.approx)) ? <p {...stylex.props(s.note)}>* Summed from the tracts whose center is in this ZIP.</p> : null}
      {p ? <p {...stylex.props(s.note)}>Latest full year, per home where there are homes. Standout: top or bottom 5%, beyond chance. Move: a year-on-year change beyond chance and 25%+ off the city's.</p> : null}
    </section>
  );
}

/** One standout: the count, the change on the year before, and a percentile rail with the typical place. */
function Standout({ x, level, onPick }: { x: ProfileItem; level: ProfileLevel; onPick: () => void }) {
  const ch = x.prev != null && x.prev > 0 ? Math.round(((x.n - x.prev) / x.prev) * 100) : null;
  return (
    <li>
      <button type="button" onClick={onPick} {...stylex.props(s.row, s.standout)}>
        <span {...stylex.props(s.name, s.strong)}>{x.name}</span>
        <span {...stylex.props(s.val, s.strong)}>{count(x.n)}</span>
        <span {...stylex.props(s.rail)} aria-hidden="true">
          <i {...stylex.props(s.mid)} />
          <i {...stylex.props(s.tick)} style={{ insetInlineStart: `${x.pct ?? 50}%` }} />
        </span>
        <span {...stylex.props(s.sub, s.wide)}>
          {standingWords(x, level)}. {typicalWords(x, level)}{ch !== null && x.year ? ` · ${ch > 0 ? "+" : ch < 0 ? MINUS : ""}${Math.abs(ch)}% on ${x.year - 1}` : ""}
        </span>
      </button>
    </li>
  );
}

const fadeIn = stylex.keyframes({ from: { opacity: 0 }, to: { opacity: 1 } });

const s = stylex.create({
  panel: { paddingTop: "14px", paddingInline: "20px", paddingBottom: "10px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule, animationName: fadeIn, animationDuration: motion.fade, animationTimingFunction: motion.easeOut },
  kick: { margin: 0, fontSize: t.sm, color: color.fg3, letterSpacing: "0.04em", textTransform: "uppercase" },
  title: { margin: "2px 0 6px", fontSize: t.md, fontWeight: t.w500, color: color.fg },
  lede: { margin: "0 0 10px", fontSize: t.sm, lineHeight: t.lh, color: color.fg2 },
  h: { margin: "14px 0 4px", fontSize: t.sm, fontWeight: t.w400, color: color.fg3 },
  rows: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
  row: {
    display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", columnGap: "8px", rowGap: "2px", alignItems: "baseline", width: "100%",
    borderWidth: 0, borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule, backgroundColor: { default: "transparent", ":hover": color.raise }, textAlign: "left", cursor: "pointer",
    paddingBlock: "7px 6px", paddingInline: "2px", minHeight: layout.hit, color: color.fg2,
    transitionProperty: "background-color", transitionDuration: motion.press, outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  standout: { paddingBlock: "9px 8px" },
  name: { fontSize: t.md, color: color.fg2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  strong: { color: color.fg, fontWeight: t.w500 },
  val: { fontSize: t.md, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  sub: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums", lineHeight: t.lh },
  wide: { gridColumn: "1 / 3" },
  rail: { gridColumn: "1 / 3", position: "relative", display: "block", height: "8px", marginBlock: "3px 1px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  mid: { position: "absolute", insetInlineStart: "50%", bottom: 0, height: "4px", width: "1px", backgroundColor: color.fg3 },
  tick: { position: "absolute", bottom: 0, height: "8px", width: "2px", marginInlineStart: "-1px", backgroundColor: color.fg },
  finding: { display: "grid", gap: "2px", paddingBlock: "8px", borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.rule },
  fLink: { fontSize: t.md, color: color.fg, textDecoration: "none" },
  group: { marginTop: "8px" },
  sum: { display: "flex", justifyContent: "space-between", cursor: "pointer", paddingBlock: "6px", fontSize: t.sm, color: color.fg2 },
  note: { margin: "8px 0 0", fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
