// "Buildings with the most open violations" (usefulness Q38): the citywide lots with the most open
// HPD violations, by count or per home, from the buildings set's top file. Each row opens the
// building's report card at its records; class C (immediately hazardous) is counted beside, and the
// owner: the landlord network the lot belongs to (ADR 0013), else the owner of record where the
// owner-display rule allows it (ADR 0011). Networks holding several of the listed buildings are named.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { blockOf, type BlockFile } from "@bludhaven/schema/building";
import { networkOfLot } from "../../lib/building";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { railScale } from "../../lib/rail";
import { boroughOfBbl, toLot, type TopLots as TopFile } from "../../lib/topLots";
import { Answer, num, Rail, s } from "./Answer";
import { prettyOwner } from "../dossier/format";
import { day, titleCase } from "./failing";
import { laneHref } from "../dossier/links";

const SHOWN = 15;
const COLS = "20px minmax(0,1fr) 112px";

export function TopLots({ perHome, boot, ask }: { perHome: boolean; boot: Boot; ask?: (q: string) => void }) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const f = m?.files?.top;
    if (!f) return null;
    const file = await pubJson<TopFile>(f);
    const rows = (perHome ? file.perHome : file.most).map(toLot);
    const h = m.headline as { measures?: { key: string; asOf?: string | null }[] } | undefined;
    const asOf = h?.measures?.find((x) => x.key === "hpdviol.open")?.asOf ?? null;
    return { rows, minUnits: file.minUnits, asOf, scale: railScale(rows.map((r) => (perHome ? r.perHome ?? 0 : r.open))) };
  }, [perHome]).data;
  const shown = d?.rows.slice(0, SHOWN) ?? [];
  const top = shown[0];
  // Owners after the list: the network a lot belongs to, else its owner of record.
  const owners = useAsync(shown.length ? async () => {
    const bm = await loadManifest(boot.root, boot.datasets, "buildings");
    const blocks = new Map<string, Promise<BlockFile | null>>();
    const block = (bbl: string) => { const k = blockOf(bbl); if (!blocks.has(k)) blocks.set(k, bm?.files?.lots ? pubJson<BlockFile>(`${bm.files.lots}${k}.json`).catch(() => null) : Promise.resolve(null)); return blocks.get(k)!; };
    return new Map(await Promise.all(shown.map(async (r) => {
      const net = await networkOfLot(boot, r.bbl).catch(() => undefined);
      const o = net ? undefined : (await block(r.bbl))?.lots[r.bbl]?.o;
      return [r.bbl, net ? { id: net.id, name: prettyOwner(net.name) } : o ? { name: prettyOwner(o) } : undefined] as const;
    })));
  } : null, [shown.map((r) => r.bbl).join()]).data;
  // A network that holds several of the listed buildings.
  const repeat = owners ? [...owners.values()].reduce((m, o) => (o && "id" in o ? m.set(o.id!, { name: o.name, n: (m.get(o.id!)?.n ?? 0) + 1 }) : m), new Map<string, { name: string; n: number }>()) : undefined;
  const most = repeat ? [...repeat.entries()].sort((a, b) => b[1].n - a[1].n)[0] : undefined;
  const v = (r: (typeof shown)[number]) => (perHome ? r.perHome ?? 0 : r.open);
  const addr = (r: (typeof shown)[number]) => (r.address ? titleCase(r.address) : `Lot ${r.bbl}`);
  return (
    <Answer
      label="Buildings with the most open violations"
      kick={`Rank · open HPD violations${perHome ? " per home" : ""} · buildings${d?.asOf ? ` · as of ${day(d.asOf.slice(0, 10))}` : ""}`}
      headline={top && d ? (
        perHome
          ? <>{addr(top)} in {boroughOfBbl(top.bbl)} has the most open housing-code violations for its size: {num(top.perHome ?? 0)} per home, {count(top.open)} across {count(top.units ?? 0)} homes.</>
          : <>{addr(top)} in {boroughOfBbl(top.bbl)} has the most open housing-code violations in the city: {count(top.open)}, {count(top.openC)} of them class C, immediately hazardous.</>
      ) : "Buildings with the most open violations"}
      lede={d === undefined ? "Reading the city's open HPD violations…" : d === null ? "The citywide building list isn't published yet; each building's own report card has its open violations."
        : `Open means HPD has not recorded the condition as corrected. ${perHome ? `Per home, among buildings with at least ${d.minUnits} homes, so one bad unit in a two-family house doesn't lead.` : "By count, so the largest buildings lead; ask per home to compare buildings of any size."} Each row opens the building's report card.`}
      note={d ? "A violation can stay open after the repair when no one certifies it, so open counts run high in buildings whose owners don't file. Class C is HPD's immediately hazardous class: no heat, lead paint, rats, broken locks." : undefined}
      next={ask ? [
        perHome ? { label: "By count instead", go: () => ask("buildings with the most open violations") } : { label: "Per home instead", go: () => ask("buildings with the most open violations per home") },
        { label: "Worst landlords", go: () => ask("which landlords have the most violations") },
      ] : undefined}
    >
      {shown.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.bbl}>
              <a href={laneHref(r.bbl, "hpdviol")} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{addr(r)}</span>
                  <span {...stylex.props(s.sub)}>{[boroughOfBbl(r.bbl).replace(/^the /, ""), r.units ? `${count(r.units)} homes` : null, `${count(r.openC)} class C`].filter(Boolean).join(" · ")}</span>
                  {owners?.get(r.bbl) ? <span {...stylex.props(s.sub)}>{"id" in owners.get(r.bbl)! ? "Network" : "Owner"}: {owners.get(r.bbl)!.name}</span> : null}
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{perHome ? `${num(v(r))} per home` : `${count(r.open)} open`}</span>
                  <Rail scale={d.scale} value={v(r)} strong={i === 0} title={`${count(r.open)} open HPD violations${r.units ? ` across ${count(r.units)} homes` : ""}`} />
                </span>
              </a>
            </li>
          ))}
        </ol>
      ) : null}
      {most && most[1].n > 1 ? <p {...stylex.props(s.note)}>{most[1].n} of these {shown.length} buildings belong to one landlord network, <a href={`/o/${most[0]}`} {...stylex.props(s.link)}>{most[1].name}</a>.</p> : null}
    </Answer>
  );
}
