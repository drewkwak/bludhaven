// "Are there rats on this street?" (usefulness Q12): the Health Department's rodent inspections on
// the building's tax block over the last three years: the building's own, then every other lot
// inspected, those where rats were found first and nearest first, each opening that lot's records.
import * as stylex from "@stylexjs/stylex";
import { count } from "@bludhaven/schema";
import { blockOf, formatBbl, monthIndex, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { blockRats, type RatRow } from "../../lib/blockRats";
import { monthName } from "../../lib/blockWork";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { Answer, s } from "./Answer";
import { titleCase } from "./failing";
import { laneHref } from "../dossier/links";
import { useLotRing } from "./lotRing";
import { addressesIn, namedBuilding } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";
import { rentsHomes, useLotHomes } from "./lotHomes";

const MONTHS = 36;
const COLS = "minmax(0,1fr) 52px 44px";
const st = stylex.create({ end: { textAlign: "end" }, h: { margin: "14px 0 4px" } });
const addr = (r: Pick<RatRow, "a" | "bbl">) => (r.a ? titleCase(r.a) : msg.pl_lot_title({ bbl: formatBbl(r.bbl) }));
const lots = (n: number) => msg.pl_rats_lots({ count: n, n: count(n) });
const otherLots = (n: number) => msg.pl_rats_other_lots({ count: n, n: count(n) });
const away = (m: number | null) => (m == null ? msg.pl_rats_on_block() : msg.pl_rats_away({ m: String(Math.round(m / 5) * 5) }));

export function BlockRats({ bbl, q = "", boot, ask }: { bbl: string; q?: string; boot: Boot; ask?: (q: string) => void }) {
  const homes = useLotHomes(boot, bbl);
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    if (!m?.files?.lots) return null;
    const block = await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null);
    if (!block) return null;
    const now = new Date();
    const to = monthIndex(now.getFullYear(), now.getMonth() + 1);
    return blockRats(block.lots, bbl, to - (MONTHS - 1), to);
  }, [bbl]).data;
  // The building as asked ("350 5th Ave"), not the tax lot's first address ("338 5th Avenue").
  const typed = addressesIn(q, 1)[0] ?? namedBuilding(q);
  const here = typed ? addressWords(typed) : d?.here?.a ? titleCase(d.here.a) : msg.pl_lot({ bbl: formatBbl(bbl) });
  useLotRing(boot, bbl, d !== undefined ? msg.pl_rats_ring({ here }) : undefined);
  const block = Number(bbl.slice(1, 6));
  const others = d?.rows.filter((r) => r.rats > 0) ?? [];
  const mine = d?.here && d.here.rats > 0 ? d.here : undefined;
  const headline = !d ? msg.pl_rats_around({ here })
    : mine ? (others.length
      ? msg.pl_rats_found_others({ count: mine.rats, n: count(mine.rats), here, month: monthName(mine.lastRats), others: otherLots(others.length) })
      : msg.pl_rats_found({ count: mine.rats, n: count(mine.rats), here, month: monthName(mine.lastRats) }))
    : others.length ? msg.pl_rats_none_here({ here, lots: lots(others.length), nearest: addr(others[0]!), away: away(others[0]!.m), month: monthName(others[0]!.lastRats) })
    : d.inspected ? <>{msg.pl_rats_none_around({ here })} {d.here?.inspections ? msg.pl_rats_checked_with({ lots: lots(d.inspected) }) : msg.pl_rats_checked_without({ lots: otherLots(d.inspected) })}</>
    : msg.pl_rats_no_inspection({ block: String(block), here });
  return (
    <Answer
      label={msg.pl_rats_label()}
      kick={msg.pl_rats_kick({ block: String(block) })}
      headline={headline}
      lede={d === undefined ? msg.pl_rats_loading() : d === null ? msg.pl_block_missing()
        : msg.pl_rats_lede({ months: String(MONTHS), lots: lots(d.lots), inspected: count(d.inspected), rats: count(d.withRats) })}
      note={d ? msg.pl_rats_note() : undefined}
      next={ask ? [...(rentsHomes(homes) ? [{ label: msg.pl_next_good_building(), go: () => ask("is this a good building to rent in") }] : []), { label: msg.pl_rats_next_construction(), go: () => ask("is there construction planned next door") }] : undefined}
    >
      {d ? (
        <>
          {d.here ? (
            <a href={localHref(laneHref(bbl, "rodent"))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}><span {...stylex.props(s.name, s.strong)}>{here}</span><span {...stylex.props(s.sub)}>{d.here.lastRats >= 0 ? msg.pl_rats_here_rats({ month: monthName(d.here.lastRats) }) : d.here.last >= 0 ? msg.pl_rats_checked({ month: monthName(d.here.last) }) : msg.pl_rats_here_never({ years: String(MONTHS / 12) })}</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(d.here.inspections)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_rats_col_checks()}</span></span>
              <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, d.here.rats > 0 && s.strong)}>{count(d.here.rats)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_rats_col_rats()}</span></span>
            </a>
          ) : null}
          {d.rows.length ? (
            <>
              <p {...stylex.props(s.kick, st.h)}>{msg.pl_rats_on_the_block()}</p>
              <ol {...stylex.props(s.rows)}>
                {d.rows.slice(0, 12).map((r) => (
                  <li key={r.bbl}>
                    <a href={localHref(laneHref(r.bbl, "rodent"))} {...stylex.props(s.row, s.anchor)} style={{ gridTemplateColumns: COLS }}>
                      <span {...stylex.props(s.who)}>
                        <span {...stylex.props(s.name, r.rats > 0 && s.strong)}>{addr(r)}</span>
                        <span {...stylex.props(s.sub)}>{r.rats > 0 ? msg.pl_rats_row_rats({ away: away(r.m), month: monthName(r.lastRats) }) : msg.pl_rats_row_checked({ away: away(r.m), month: monthName(r.last) })}</span>
                      </span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val)}>{count(r.inspections)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_rats_col_checks()}</span></span>
                      <span {...stylex.props(s.cell)}><span {...stylex.props(s.val, r.rats > 0 && s.strong)}>{count(r.rats)}</span><span {...stylex.props(s.sub, st.end)}>{msg.pl_rats_col_rats()}</span></span>
                    </a>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </>
      ) : null}
    </Answer>
  );
}
