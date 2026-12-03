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
import { day, lotName } from "./failing";
import { laneHref } from "../dossier/links";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

const SHOWN = 15;
/** Stands in for the network's link, so its sentence stays one message and splits around it. */
const MARK = "\u0001";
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
  const addr = (r: (typeof shown)[number]) => lotName(r.address, r.bbl);
  return (
    <Answer
      label={msg.pl2_tl_title()}
      kick={msg.pl2_tl_kick({ per: perHome ? "yes" : "no", dated: d?.asOf ? "yes" : "no", date: d?.asOf ? day(d.asOf.slice(0, 10)) : "" })}
      headline={top && d ? (
        perHome
          ? msg.pl2_tl_headline_per({ address: addr(top), borough: boroughOfBbl(top.bbl), rate: num(top.perHome ?? 0), open: count(top.open), units: count(top.units ?? 0) })
          : msg.pl2_tl_headline({ address: addr(top), borough: boroughOfBbl(top.bbl), open: count(top.open), openC: count(top.openC) })
      ) : msg.pl2_tl_title()}
      lede={d === undefined ? msg.pl2_tl_reading() : d === null ? msg.pl2_tl_unpublished()
        : msg.pl2_tl_lede({ per: perHome ? "yes" : "no", min: String(d.minUnits) })}
      note={d ? msg.pl2_tl_note() : undefined}
      next={ask ? [
        perHome ? { label: msg.pl2_tl_by_count(), go: () => ask("buildings with the most open violations") } : { label: msg.pl2_tl_per_home(), go: () => ask("buildings with the most open violations per home") },
        { label: msg.pl2_tl_worst(), go: () => ask("which landlords have the most violations") },
      ] : undefined}
    >
      {shown.length && d ? (
        <ol {...stylex.props(s.rows)}>
          {shown.map((r, i) => (
            <li key={r.bbl}>
              <a href={localHref(laneHref(r.bbl, "hpdviol"))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                <span {...stylex.props(s.n)}>{i + 1}</span>
                <span {...stylex.props(s.who)}>
                  <span {...stylex.props(s.name, i === 0 && s.strong)}>{addr(r)}</span>
                  <span {...stylex.props(s.sub)}>{[boroughOfBbl(r.bbl).replace(/^the /, ""), r.units ? msg.pl2_homes({ count: r.units, n: count(r.units) }) : null, msg.pl2_tl_class_c({ n: count(r.openC) })].filter(Boolean).join(" · ")}</span>
                  {owners?.get(r.bbl) ? <span {...stylex.props(s.sub)}>{"id" in owners.get(r.bbl)! ? msg.pl2_tl_network({ name: owners.get(r.bbl)!.name }) : msg.pl2_tl_owner({ name: owners.get(r.bbl)!.name })}</span> : null}
                </span>
                <span {...stylex.props(s.cell)}>
                  <span {...stylex.props(s.val, i === 0 && s.strong)}>{perHome ? msg.pl2_tl_per_val({ rate: num(v(r)) }) : msg.pl2_tl_open_val({ n: count(r.open) })}</span>
                  <Rail scale={d.scale} value={v(r)} strong={i === 0} title={msg.pl2_tl_rail({ open: count(r.open), dwell: r.units ? "yes" : "no", units: count(r.units ?? 0) })} />
                </span>
              </a>
            </li>
          ))}
        </ol>
      ) : null}
      {most && most[1].n > 1 ? <p {...stylex.props(s.note)}>{(([a, b]) => <>{a}<a href={localHref(`/o/${most[0]}`)} {...stylex.props(s.link)}>{most[1].name}</a>{b}</>)(msg.pl2_tl_network_note({ n: String(most[1].n), total: String(shown.length), name: MARK }).split(MARK))}</p> : null}
    </Answer>
  );
}
