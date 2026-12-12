// Stacked search panel (C14, ADR 0041): plates, layer stack, add-layer tray, scatter, picked card, and ranked rows.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { LAYER_INFO } from "@bludhaven/catalog";
import { addStep, count, dropStep, MAX_STEPS, type Chain, type ChainGrain, type ChainStep, type Keep, type MeasureRef } from "@bludhaven/schema";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { ink } from "@bludhaven/ui/tokens/ink";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { useAnswerMap, useRowHover } from "../../lib/answerPaint";
import type { Boot } from "../../lib/boot";
import { runChain, shownRows, type ChainOut, type ChainRow, type Link, type StepOut } from "../../lib/chain";
import { chainFrame, scopeBox } from "../../lib/chainBox";
import { chainLabel, loadChain, type ChainData } from "../../lib/chainLoad";
import { chainNote } from "../../lib/chainNote";
import { mapDigits, scatterOf } from "../../lib/chainScatter";
import { useAsync, type Places } from "../../lib/data";
import { localHref } from "../../lib/i18n";
import { lowerName } from "../../lib/lowerName";
import { placeShapes, type Shapes } from "../../lib/placeShapes";
import { upperFirst } from "../../lib/titleCase";
import { Body } from "../ask/Blocks";
import type { Nav } from "../shell/Workspace";
import { Answer, num, s } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

type Box = [number, number, number, number];
type PlateCls = "lit" | "gone" | "base" | "off";
interface Ready { grain: ChainGrain; out: ChainOut; labels: string[]; value: boolean[]; years: number[]; one: string; many: string; total: number; asked?: string }

const SHOWN = 12;
const PAGE: Record<string, string> = { zip: "/z/", nta: "/n/", tract: "/t/" };
const TILES: Record<ChainGrain, string> = { zip: "zip-2020", nta: "nta-2020", tract: "tract-2020" };
const ZIP_ONLY = new Set(["liquor", "cannabis", "ems", "fdny"]);
const NO_ZIP = new Set(["hpd", "evictions", "dob", "affordable"]);
const NEXT_KEEP: Partial<Record<Keep, Keep>> = { above: "below", below: "show", show: "above" };
const PICKS: { measure: MeasureRef; keep: Keep }[] = [
  { measure: { dataset: "rodents" }, keep: "above" },
  { measure: { dataset: "noise311" }, keep: "above" },
  { measure: { dataset: "evictions" }, keep: "above" },
  { measure: { dataset: "hpd" }, keep: "above" },
  { measure: { dataset: "311x", cat: "heat-hot-water" }, keep: "above" },
  { measure: { dataset: "nypd" }, keep: "above" },
  { measure: { dataset: "shootings" }, keep: "above" },
  { measure: { dataset: "acs", cat: "median_household_income" }, keep: "below" },
  { measure: { dataset: "rent" }, keep: "above" },
  { measure: { dataset: "trees" }, keep: "below" },
  { measure: { dataset: "collisions" }, keep: "above" },
];

const nameOf = (m: MeasureRef) => chainLabel(m) ?? LAYER_INFO[m.dataset]?.name ?? m.dataset;
const sameMeasure = (a: MeasureRef, b: MeasureRef) => a.dataset === b.dataset && (a.cat ?? "") === (b.cat ?? "");
const whole = (v: number) => (Number.isInteger(v) ? count(v) : num(v));
const unitOf = (st: StepOut | undefined, value: boolean | undefined) => msg.ch_unit({ norm: value === true ? "value" : (st?.norm ?? "raw") });
const cityOf = (v: number, value: boolean | undefined) => (value === true ? msg.ch_city_med({ v: num(v) }) : msg.ch_city({ v: num(v) }));
const ruleOf = (st: StepOut, value: boolean | undefined) =>
  st.keep === "show" ? unitOf(st, value) : value === true && (st.keep === "above" || st.keep === "below") ? msg.ch_cond_med({ keep: st.keep }) : msg.ch_cond({ keep: st.keep, v: st.value == null ? "" : whole(st.value) });
const ruleLine = (out: StepOut, value: boolean | undefined, one: string) =>
  out.keep === "show" ? `${msg.ch_cond({ keep: "show", v: "" })} · ${unitOf(out, value)}` : out.upgraded !== undefined ? msg.ch_upgraded_rule({ one, rule: ruleOf(out, value) }) : ruleOf(out, value);

function joins(chain: Chain, m: MeasureRef) {
  const ds = chain.steps.map((x) => x.measure.dataset);
  if (ZIP_ONLY.has(m.dataset)) return !ds.some((d) => NO_ZIP.has(d));
  if (NO_ZIP.has(m.dataset)) return !ds.some((d) => ZIP_ONLY.has(d));
  return true;
}

function ready(d: ChainData | undefined, sort: number, want: ChainGrain | undefined): Ready | undefined {
  if (!d?.ok) return undefined;
  const out = runChain({ grain: d.grain, areas: d.areas, steps: d.steps, sort, cityAreas: d.cityAreas });
  const asked = want !== undefined && want !== d.grain ? want : undefined;
  return {
    ...(asked ? { asked: msg.pl2_level_many({ level: asked }) } : {}),
    grain: d.grain, total: d.areas.length, out,
    labels: d.steps.map((x) => x.col.label), value: d.steps.map((x) => x.col.unit === "value"), years: d.steps.map((x) => x.col.year),
    one: msg.pl2_level_one({ level: d.grain }), many: msg.pl2_level_many({ level: d.grain }),
  };
}

function headlineOf(r: Ready): string | undefined {
  const { out, many, labels } = r, link = out.links[0];
  if (link) {
    const kind = (j: number) => (r.value[j] === true ? "value" : "count");
    return msg.ch_h_link({ word: link.word, a: lowerName(labels[0] ?? ""), b: lowerName(labels[link.step] ?? ""), n: count(link.n), many, dir: msg.ch_more_less({ dir: (link.rho ?? 0) >= 0 ? "up" : "down", kind: kind(link.step) }), up: msg.ch_more_less({ dir: "up", kind: kind(0) }) });
  }
  return out.kept < out.eligible ? msg.ch_h_set({ k: count(out.kept), n: count(out.eligible), many }) : undefined;
}

function ratioLine(r: Ready, link: Link): string {
  if (link.ratio == null) return "";
  const vals = { n: count(r.out.eligible), k: count(link.of), ratio: link.ratio.toFixed(1), b: lowerName(r.labels[link.step] ?? ""), many: r.many, above: count(link.above) };
  const rules = r.out.steps.flatMap((st, j) => (j !== link.step && st.keep !== "show" ? [{ st, j }] : []));
  const only = rules.length === 1 ? rules[0] : undefined;
  if (!only) return msg.ch_ratio_others(vals);
  const label = lowerName(r.labels[only.j] ?? "");
  const rule = only.st.keep === "none" || only.st.keep === "any" ? msg.ch_ratio_has({ keep: only.st.keep, label }) : `${label} ${ruleOf(only.st, r.value[only.j])}`;
  return msg.ch_ratio({ ...vals, rule });
}

function ledeOf(d: ChainData | undefined, r: Ready | undefined, chain: Chain): string | undefined {
  if (d === undefined) return msg.ch_reading();
  if (!d.ok) return d.why === "levels" ? msg.ch_levels() : msg.ch_missing({ label: lowerName(LAYER_INFO[chain.steps[d.step ?? 0]?.measure.dataset ?? ""]?.name ?? chain.steps[d.step ?? 0]?.measure.dataset ?? "") });
  if (!r) return undefined;
  const level = r.asked ? (r.out.steps.length === 1 ? msg.ch_level_note_one : msg.ch_level_note)({ asked: r.asked, many: r.many }) : "";
  const finding = !r.out.kept ? (() => {
    const at = r.out.steps.findIndex((st) => st.left === 0), label = r.labels[at];
    if (at < 0 || label === undefined) return msg.ch_empty({ one: r.one });
    return r.out.steps.length === 1 ? msg.ch_empty_one({ one: r.one, n: count(r.out.eligible), many: r.many, label: lowerName(label) }) : msg.ch_empty_at({ one: r.one, n: String(at + 1), label: lowerName(label) });
  })() : (() => {
    const link = r.out.links[0];
    if (!link) return "";
    const ll = link.word === "too_few" ? "" : (r.out.kept < r.out.eligible ? msg.ch_link_lede : msg.ch_link_lede_all)({ word: upperFirst(msg.ch_word({ word: link.word })), n: count(link.n), many: r.many, k: count(r.out.kept) });
    return [ll, ratioLine(r, link)].filter(Boolean).join(" ");
  })();
  return [chainNote(chain), level, finding].filter(Boolean).join(" ") || undefined;
}

function notesOf(r: Ready, boroName: (fips: string) => string): string | undefined {
  const { out, labels, one, many } = r, link = out.links[0], small = Math.max(0, r.total - out.eligible);
  return [
    link && link.word !== "too_few" && link.boros.length ? msg.ch_boros({ list: link.boros.map((x) => msg.ch_boro_item({ boro: boroName(x.boro), word: msg.ch_word_short({ word: x.word }) })).join(", ") }) : "",
    ...out.steps.map((st, j) => (st.upgraded ? msg.ch_upgraded({ one, label: lowerName(labels[j] ?? "") }) : "")),
    small === 1 ? msg.ch_small_one({ one }) : small ? msg.ch_small({ c: count(small), many }) : "",
    out.sameSource && link ? msg.ch_same({ a: labels[0] ?? "", b: lowerName(labels[link.step] ?? "") }) : "",
  ].filter(Boolean).join(" ") || undefined;
}

function Plate({ shapes, cls, top, up, k }: { shapes: Shapes | null | undefined; cls: (id: string) => PlateCls; top: boolean; up: boolean; k: number }) {
  const uid = useId().replace(/:/g, ""), side = Math.max(shapes?.w ?? 200, shapes?.h ?? 200);
  const paths = shapes ? (() => {
    const by = shapes.clips.map(() => ({ lit: "", gone: "", base: "", off: "" }));
    for (const part of shapes.parts) { const b = by[part.clip]; if (b) b[cls(part.id)] += part.d; }
    return by;
  })() : [];
  return (
    <span aria-hidden="true" {...stylex.props(st.cell)}>
      <span {...stylex.props(st.plate)} style={{ animationDelay: `calc(${k} * 3 * ${motion.stagger})` }}>
        <span {...stylex.props(st.lift, up && st.up)}>
          <span {...stylex.props(st.slab, st.slab2, top && st.slabTop)} />
          <span {...stylex.props(st.slab, st.slab1, top && st.slabTop)} />
          <span {...stylex.props(st.face, top && st.faceTop)}>
            {shapes ? (
              <svg viewBox={`0 0 ${side} ${side}`} {...stylex.props(st.svg)}>
                <defs>{shapes.clips.map((c, i) => <clipPath key={i} id={`${uid}c${i}`}><rect x={c.x} y={c.y} width={c.s} height={c.s} /></clipPath>)}</defs>
                {paths.map((c, i) => (
                  <g key={i} clipPath={`url(#${uid}c${i})`}>
                    <path d={c.off} {...stylex.props(st.off)} />
                    <path d={c.base} {...stylex.props(st.base)} style={{ fill: ink.count[2] }} />
                    <path d={c.gone} {...stylex.props(st.gone)} />
                    <path d={c.lit} {...stylex.props(st.lit, top && st.litTop)} style={top ? undefined : { fill: ink.count[4], stroke: ink.count[6] }} />
                  </g>
                ))}
              </svg>
            ) : null}
          </span>
        </span>
      </span>
    </span>
  );
}

function AddLayer({ chain, nav }: { chain: Chain; nav: Nav }) {
  const [open, setOpen] = useState(false);
  const picks = PICKS.filter((p) => !chain.steps.some((x) => sameMeasure(x.measure, p.measure)) && joins(chain, p.measure));
  const add = (p: (typeof PICKS)[number]) => { setOpen(false); nav({ chain: addStep(chain, { measure: p.measure, norm: "d", keep: p.keep }) }, { push: true }); };
  return (
    <div {...stylex.props(st.add)}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} {...stylex.props(st.addBtn, open && st.addOpen)}>
        {msg.ch_add_layer()}
        <svg viewBox="0 0 10 6" aria-hidden="true" {...stylex.props(st.chev, open && st.chevOpen)}>
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <div {...stylex.props(st.tray)}>
          <div role="group" aria-label={msg.ch_add_layer()} {...stylex.props(st.picks)}>
            {picks.map((p) => <button key={`${p.measure.dataset}.${p.measure.cat ?? ""}`} type="button" onClick={() => add(p)} {...stylex.props(st.pickBtn)}>{nameOf(p.measure)}</button>)}
          </div>
          <p {...stylex.props(st.hint)}>{msg.ch_add_hint()}</p>
        </div>
      ) : null}
    </div>
  );
}

function Layers({ chain, r, nav, where, shapes }: { chain: Chain; r: Ready | undefined; nav: Nav; where?: string; shapes?: Shapes | null }) {
  const by = useMemo(() => new Map(r?.out.rows.map((x) => [x.id, { through: x.through, every: x.vals.every((v) => v != null) }])), [r]);
  const paint = (j: number) => (id: string): PlateCls => {
    const a = by.get(id);
    if (!a) return "off";
    if (j < 0) return a.every ? "base" : "off";
    return a.through > j ? "lit" : j > 0 && a.through === j ? "gone" : "off";
  };
  const n = chain.steps.length, total = r?.total ?? 0, small = r ? total - r.out.eligible : 0;
  return (
    <section aria-label={msg.ch_layers()} {...stylex.props(st.box)}>
      {r ? <p {...stylex.props(st.pass)}>{r.out.steps.every((x) => x.keep === "show") ? msg.ch_no_cut({ n: count(r.out.eligible), many: r.many }) : msg.ch_pass({ c: count(r.out.kept), n: count(r.out.eligible), many: r.many })}</p> : null}
      {n < MAX_STEPS ? <AddLayer chain={chain} nav={nav} /> : null}
      <ol {...stylex.props(st.list)}>
        {chain.steps.map((step, j) => {
          const out = r?.out.steps.at(j), label = r?.labels.at(j) ?? nameOf(step.measure), value = r?.value.at(j);
          const share = out !== undefined && total > 0 ? Math.round((out.left / total) * 100) : 0;
          const swap = () => {
            const nextStep: ChainStep = { measure: step.measure, norm: step.norm, keep: NEXT_KEEP[out?.upgraded ?? step.keep] ?? "above" };
            nav({ chain: { ...chain, steps: chain.steps.map((x, i) => (i === j ? nextStep : x)) } }, { push: true });
          };
          return (
            <li key={`${j}-${step.measure.dataset}-${step.measure.cat ?? ""}`} {...stylex.props(st.row)} style={{ zIndex: j + 2 }}>
              <Plate shapes={shapes} cls={paint(j)} top={j === n - 1} up={chain.sort === j} k={j + 1} />
              <span aria-hidden="true" {...stylex.props(st.num, chain.sort === j && st.on)}>{j + 1}</span>
              <div {...stylex.props(st.main)}>
                <button type="button" onClick={() => nav({ chain: { ...chain, sort: j } })} aria-pressed={chain.sort === j} title={msg.ch_sort({ label: lowerName(label) })} {...stylex.props(st.name)}>{label}</button>
                {out ? <button type="button" onClick={swap} title={msg.ch_rule_change()} {...stylex.props(st.rule)}>{ruleLine(out, value, r?.one ?? "")}</button> : null}
                <span aria-hidden="true" {...stylex.props(st.track)}><span {...stylex.props(st.fill)} style={{ width: `${share}%` }} /></span>
              </div>
              <span {...stylex.props(st.n)} title={out ? msg.ch_left({ c: count(out.left), many: r?.many ?? "" }) : undefined}>{out ? count(out.left) : ""}</span>
              <button type="button" aria-label={msg.ch_remove({ label: lowerName(label) })} onClick={() => nav({ chain: dropStep(chain, j) }, { push: true })} {...stylex.props(st.x)}>×</button>
            </li>
          );
        }).reverse()}
        <li {...stylex.props(st.row, st.startRow)}>
          <Plate shapes={shapes} cls={paint(-1)} top={false} up={false} k={0} />
          <span />
          <div {...stylex.props(st.main)}>
            {r ? <span {...stylex.props(st.start)}>{where ? msg.ch_stack_in({ many: r.many, place: where }) : msg.ch_stack_all({ many: r.many })}</span> : null}
            {small > 0 ? <span {...stylex.props(st.small)}>{small === 1 ? msg.ch_too_small_one() : msg.ch_too_small({ c: count(small) })}</span> : null}
          </div>
          <span {...stylex.props(st.n)}>{r ? count(total) : ""}</span>
          <span />
        </li>
      </ol>
    </section>
  );
}

function Picked({ r, id, nav }: { r: Ready; id: string; nav: Nav }) {
  const row = r.out.rows.find((x) => x.id === id);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [id]);
  if (!row) return null;
  const name = r.grain === "zip" ? msg.pl2_zip({ id }) : row.name;
  return (
    <section ref={ref} {...stylex.props(st.pick)} aria-label={name}>
      <div {...stylex.props(st.pickHead)}>
        <strong {...stylex.props(s.strong)}>{name}</strong>
        <button type="button" onClick={() => nav({ sel: [] }, { push: true })} {...stylex.props(st.pickX)} aria-label={msg.app_close()}>×</button>
      </div>
      <dl {...stylex.props(st.pickList)}>
        {r.labels.map((label, j) => {
          const stepOut = r.out.steps[j], v = row.vals[j];
          return (
            <div key={j} {...stylex.props(st.pickRow)}>
              <dt>{`${label} · ${unitOf(stepOut, r.value[j])}`}</dt>
              <dd {...stylex.props(s.val)}>{v == null ? "–" : num(v)}{stepOut?.city == null ? null : <span {...stylex.props(st.cond)}>{` · ${cityOf(stepOut.city, r.value[j])}`}</span>}</dd>
            </div>
          );
        })}
      </dl>
      <a href={localHref(`${PAGE[r.grain] ?? "/n/"}${id}`)} {...stylex.props(s.more)}>{msg.ch_open({ name })}</a>
    </section>
  );
}

function Rows({ r, rows, go }: { r: Ready; rows: ChainRow[]; go: (id: string) => void }) {
  const [all, setAll] = useState(false), hover = useRowHover();
  const wide = r.labels.length >= 3;
  const grid = wide ? `repeat(${r.labels.length}, minmax(0, 1fr))` : `minmax(0, 1fr) repeat(${r.labels.length}, minmax(56px, 88px))`;
  const name = (row: ChainRow) => (r.grain === "zip" ? msg.pl2_zip({ id: row.id }) : row.name);
  const { out } = r;
  return (
    <>
      <div {...stylex.props(s.head)} aria-hidden="true" style={{ gridTemplateColumns: grid }}>
        {wide ? null : <span />}
        {r.labels.map((label, j) => <span key={j} {...stylex.props(s.hcol, s.end, st.wrap)}>{`${label} · ${unitOf(out.steps[j], r.value[j])}`}</span>)}
      </div>
      <ol {...stylex.props(s.rows)}>
        {rows.slice(0, all ? undefined : SHOWN).map((row, i) => (
          <li key={row.id}>
            <button type="button" onClick={() => go(row.id)} {...hover(row.id)} {...stylex.props(s.row, s.button)} style={{ gridTemplateColumns: grid }}>
              <span {...stylex.props(s.name, st.wrap, i === 0 && s.strong, wide && st.span)}>{`${i + 1}. ${name(row)}`}</span>
              {row.vals.map((v, j) => {
                const city = out.steps[j]?.city;
                return <span key={j} {...stylex.props(s.val)} title={city == null ? undefined : cityOf(city, r.value[j])}>{v == null ? "–" : num(v)}</span>;
              })}
            </button>
          </li>
        ))}
      </ol>
      {!all && rows.length > SHOWN ? <button type="button" onClick={() => setAll(true)} {...stylex.props(s.more)}>{msg.ch_show_all({ n: count(rows.length) })}</button> : null}
      {out.kept > 0 && out.kept < out.eligible ? <p {...stylex.props(s.n)}>{msg.ch_rest({ c: count(out.eligible - out.kept), many: r.many })}</p> : null}
    </>
  );
}

export function ChainPanel({ chain, boot, places, nav, sel }: { chain: Chain; boot: Boot; places: Places | undefined; nav: Nav; sel?: string }) {
  const d = useAsync(async () => (places ? loadChain(boot, chain, places) : undefined), [JSON.stringify(chain.steps), chain.grain, JSON.stringify(chain.scope), !!places]).data;
  const want = chain.scope.kind === "nta" ? undefined : chain.grain;
  const r = useMemo(() => ready(d, chain.sort, want), [d, chain.sort, want]);
  const rows = r ? shownRows(r.out, chain.sort) : [];
  const box = scopeBox(chain, places), grain = r?.grain ?? "nta";
  const { view, frame } = chainFrame({ chain, box, places, ready: r, grain, sel });
  const first = chain.steps[0]?.measure;
  const blank = d === undefined || rows.length > 0 || !first ? undefined : { level: r?.grain ?? chain.grain ?? "nta", title: r?.labels[0] ?? chainLabel(first) ?? first.dataset };
  const sort = chain.sort, label = r?.labels[sort], stepOut = r?.out.steps[sort], framed = view ? { box: view, fitKey: frame } : {};
  useAnswerMap(r && label && stepOut && rows.length ? {
    kind: "areas", level: r.grain, values: Object.fromEntries(rows.map((row) => [row.id, row.vals[sort] ?? 0])), title: label,
    unit: (r.out.kept ? msg.ch_map_unit : msg.ch_map_unit_all)({ unit: unitOf(stepOut, r.value[sort]), year: String(r.years[sort] ?? ""), many: r.many }),
    high: msg.pl_map_higher(), low: msg.pl_map_lower(), digits: mapDigits(stepOut.norm === "raw" || r.value[sort] === true, rows.map((row) => row.vals[sort])), money: r.value[sort] === true, over: true, ...framed,
  } : blank ? { kind: "areas", values: {}, unit: msg.ch_map_none(), high: "", low: "", over: true, ...blank, ...framed } : null, [r, sort, blank?.level, blank?.title, view?.join(), frame]);

  const shapeIds = useMemo(() => r?.out.rows.map((x) => x.id) ?? [], [r?.out]);
  const tiles = r?.out.grain ? boot.datasets.geo?.tiles?.[TILES[r.out.grain]] : undefined;
  const tileBox: Box | undefined = tiles?.bounds?.length === 4 ? [tiles.bounds[0]!, tiles.bounds[1]!, tiles.bounds[2]!, tiles.bounds[3]!] : undefined;
  const atBox = box ?? tileBox;
  const shapes = useAsync(tiles && atBox && shapeIds.length ? () => placeShapes(tiles, atBox, new Set(shapeIds), 200) : null, [r?.out.grain, shapeIds.length, atBox?.join()]).data;
  const go = (id: string) => nav({ sel: [`${grain}:${id}`], level: grain }, { push: true });
  const scatter = r ? scatterOf(r, r.out.links[0]) : undefined;
  const lede = ledeOf(d, r, chain);
  const kick = msg.ch_kick({ level: grain });
  return (
    <Answer label={msg.ch_label()} kick={r?.asked ? msg.ch_kick_fell({ kick, asked: r.asked }) : kick} note={r ? notesOf(r, (f) => places?.borough[f]?.[0] ?? f) : undefined}>
      <Layers chain={chain} r={r} nav={nav} where={chain.scope.kind === "borough" ? places?.borough[chain.scope.id]?.[0] : undefined} shapes={shapes} />
      {r ? <h2 {...stylex.props(s.headline)}>{headlineOf(r)}</h2> : null}
      {lede ? <p {...stylex.props(s.lede)}>{lede}</p> : null}
      {r && sel?.startsWith(`${r.grain}:`) ? <Picked r={r} id={sel.slice(r.grain.length + 1)} nav={nav} /> : null}
      {scatter ? <Body data={scatter} onHover={() => undefined} onPick={go} /> : null}
      {r && rows.length ? <Rows r={r} rows={rows} go={go} /> : null}
    </Answer>
  );
}

const TILT = "rotateX(58deg) rotateZ(-45deg)";
const drop = stylex.keyframes({ from: { opacity: 0, transform: `translateY(-36px) ${TILT}` }, to: { opacity: 1, transform: TILT } });
const btn = { font: "inherit", color: "inherit", borderWidth: 0, cursor: "pointer", textAlign: "start", outline: { default: null, ":focus-visible": `1px solid ${color.ice}` } } as const;

const st = stylex.create({
  cond: { color: color.fg3 },
  wrap: { whiteSpace: "normal", overflow: "visible", textWrap: "balance" },
  span: { gridColumn: "1 / -1" },
  pick: { marginBottom: "12px", paddingBlock: "8px", paddingInline: "10px", borderWidth: "1px", borderStyle: "solid", borderColor: color.ice, borderRadius: shape.radius },
  pickHead: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" },
  pickList: { margin: 0, display: "grid", rowGap: "4px", fontSize: t.sm, color: color.fg2 },
  pickRow: { display: "flex", justifyContent: "space-between", gap: "10px", margin: 0 },
  pickX: { ...btn, color: { default: color.fg3, ":hover": color.fg }, backgroundColor: { default: "transparent", ":hover": color.raise }, paddingInline: "8px" },
  box: { marginBottom: "12px", paddingBlock: "10px", paddingInline: "12px", backgroundColor: color.well, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.radiusMd },
  start: { fontSize: t.sm, color: color.fg2 },
  startRow: { zIndex: 1 },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: { display: "grid", position: "relative", gridTemplateColumns: "auto auto 1fr auto auto", alignItems: "center", columnGap: "10px", minHeight: { default: "64px", [media.phone]: "54px" }, paddingBlock: "6px" },
  on: { backgroundColor: color.solid, borderColor: color.solid, color: color.onSolid },
  num: { display: "inline-grid", placeItems: "center", width: layout.hit, height: layout.hit, borderRadius: shape.round, borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, fontSize: t.sm, fontWeight: t.w600, color: color.fg },
  main: { display: "grid", rowGap: "2px", minWidth: 0 },
  name: { ...btn, backgroundColor: "transparent", padding: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg, "::before": { insetBlockEnd: 0 } },
  rule: { ...btn, justifySelf: "start", backgroundColor: "transparent", padding: 0, fontSize: t.sm, color: { default: color.fg2, ":hover": color.fg }, textDecorationLine: "underline", textDecorationStyle: "dotted", textUnderlineOffset: "3px", "::before": { insetBlockStart: 0 } },
  track: { display: "block", height: "4px", marginTop: "4px", borderRadius: shape.round, backgroundColor: color.rule, overflow: "hidden" },
  fill: { display: "block", height: "100%", backgroundColor: color.fg3 },
  n: { fontSize: t.md, fontWeight: t.w600, color: color.fg, fontVariantNumeric: "tabular-nums", textAlign: "end" },
  x: { ...btn, color: { default: color.fg3, ":hover": color.fg }, backgroundColor: { default: "transparent", ":hover": color.raise }, minWidth: layout.hit, minHeight: layout.hit, borderRadius: shape.round, textAlign: "center" },
  pass: { margin: 0, paddingBottom: "8px", fontSize: t.md, fontWeight: t.w600, color: color.fg, borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.edge },
  small: { fontSize: t.sm, color: color.fg3 },
  add: { paddingTop: "8px", paddingBottom: "14px" },
  addBtn: { ...btn, backgroundColor: { default: "transparent", ":hover": color.raise }, paddingBlock: "5px", paddingInline: "10px", minHeight: layout.hit, borderWidth: "1px", borderStyle: "dashed", borderColor: color.rule2, borderRadius: shape.round, fontSize: t.sm, color: color.fg },
  addOpen: { borderStyle: "solid", borderColor: color.edge2, backgroundColor: { default: color.raise, ":hover": color.raise } },
  chev: { display: "inline-block", width: "0.7em", height: "0.45em", marginInlineStart: "8px", verticalAlign: "middle", transitionProperty: "transform", transitionDuration: motion.press, transitionTimingFunction: motion.easeOut },
  chevOpen: { transform: "rotate(180deg)" },
  tray: { marginTop: "8px", padding: "8px", backgroundColor: color.well, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.radiusMd },
  picks: { display: "flex", flexWrap: "wrap", gap: "6px" },
  pickBtn: { ...btn, backgroundColor: { default: color.panel, ":hover": color.raise }, paddingBlock: "4px", paddingInline: "10px", minHeight: layout.hit, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, borderRadius: shape.round, fontSize: t.sm, color: color.fg2 },
  hint: { margin: 0, paddingTop: "6px", fontSize: t.sm, color: color.fg3 },
  cell: { position: "relative", display: "block", alignSelf: "stretch", width: { default: "164px", [media.phone]: "96px" }, "--ps": { default: "116px", [media.phone]: "68px" } },
  plate: { position: "absolute", left: "50%", top: "50%", width: "var(--ps)", height: "var(--ps)", marginTop: "calc(var(--ps) / -2)", marginLeft: "calc(var(--ps) / -2)", transformStyle: "preserve-3d", transform: TILT, animationName: drop, animationDuration: motion.sheet, animationTimingFunction: motion.easeOut, animationFillMode: "both" },
  lift: { position: "absolute", inset: 0, transformStyle: "preserve-3d", transitionProperty: "transform", transitionDuration: motion.relief, transitionTimingFunction: motion.easeOut },
  up: { transform: "translateZ(8px)" },
  slab: { position: "absolute", inset: 0, borderRadius: "10%", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule, backgroundColor: color.well },
  slab1: { transform: "translateZ(-3px)", backgroundColor: color.raise },
  slab2: { transform: "translateZ(-6px)" },
  slabTop: { borderColor: color.ice, opacity: 0.55 },
  face: { position: "absolute", inset: 0, overflow: "hidden", borderRadius: "10%", borderWidth: "1px", borderStyle: "solid", borderColor: color.rule2, backgroundColor: color.panel },
  faceTop: { borderColor: color.ice, boxShadow: `0 0 18px ${color.ice}` },
  svg: { display: "block", width: "100%", height: "100%" },
  off: { fill: color.raise, stroke: color.rule, strokeWidth: 0.4 },
  base: { stroke: color.rule2, strokeWidth: 0.4 },
  gone: { fill: "none", stroke: color.typical, strokeWidth: 0.8, strokeOpacity: 0.8 },
  lit: { strokeWidth: 0.4 },
  litTop: { fill: color.ice, stroke: color.fg },
});
