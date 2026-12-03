// "Who owns 1 Stuyvesant Oval?" and "what did this building last sell for?": the answer as a
// sentence first (QA, Nov 30: the building page made the reader find it), then the records behind
// it, with the page section one click away. The owner is PLUTO's owner of record, shown only where
// the owner-display rule allows (ADR 0011), and its landlord network (ADR 0013); a sale is a deed
// the Department of Finance recorded with a price.
import * as stylex from "@stylexjs/stylex";
import { count, usd } from "@bludhaven/schema";
import { blockOf, formatBbl, type BlockFile } from "@bludhaven/schema/building";
import type { Boot } from "../../lib/boot";
import { networkOfLot } from "../../lib/building";
import { addressesIn, namedBuilding } from "../../lib/addresses";
import { addressWords } from "../../lib/addressWords";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { sales } from "../dossier/card";
import { monthLong, prettyOwner } from "../dossier/format";
import { Answer, s } from "./Answer";
import { localHref } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

export type LotFactKind = "owner" | "sale";
const BORO = ["", "Manhattan", "Bronx", "Brooklyn", "Queens", "Staten Island"];
const COLS = "minmax(0,1fr) auto";
/** Below this much a home, on a lot with at least PARTIAL_HOMES homes, a deed isn't the whole building. */
const PARTIAL_PER_HOME = 20_000;
const PARTIAL_HOMES = 20;
const st = stylex.create({ wrap: { whiteSpace: "normal" } });

export function LotFact({
  bbl,
  kind,
  q = "",
  boot,
  ask,
}: {
  bbl: string;
  kind: LotFactKind;
  q?: string;
  boot: Boot;
  ask?: (q: string) => void;
}) {
  const d = useAsync(async () => {
    const m = await loadManifest(boot.root, boot.datasets, "buildings");
    const block = m?.files?.lots
      ? await pubJson<BlockFile>(`${m.files.lots}${blockOf(bbl)}.json`).catch(() => null)
      : null;
    const lot = block?.lots[bbl];
    if (!lot) return null;
    const network = kind === "owner" ? await networkOfLot(boot, bbl).catch(() => undefined) : undefined;
    return { lot, network };
  }, [bbl, kind]).data;
  const typed = addressesIn(q, 1)[0] ?? namedBuilding(q);
  const here = typed ? addressWords(typed) : d?.lot.a ? addressWords(d.lot.a) : msg.pl_lot({ bbl: formatBbl(bbl) });
  const where = `${here}, ${BORO[+bbl[0]!] ?? "NYC"}`;
  const page = `/b/${bbl}${typed ? `?${new URLSearchParams({ a: typed })}` : ""}#${kind === "owner" ? "network" : "sales"}`;
  const lot = d?.lot;

  if (kind === "owner") {
    const owner = lot?.o ? prettyOwner(lot.o) : undefined;
    const headline =
      d === undefined ? (
        msg.pl_fact_who_owns({ here })
      ) : !lot ? (
        msg.pl_fact_not_listed({ here })
      ) : owner ? (
        d.network ? msg.pl_fact_owned_network({ where, owner, network: prettyOwner(d.network.name) }) : msg.pl_fact_owned({ where, owner })
      ) : lot.oh === "small" ? (
        msg.pl_fact_small({ where })
      ) : (
        msg.pl_fact_no_owner({ where })
      );
    return (
      <Answer
        label={msg.pl_fact_owner_label()}
        kick={msg.pl_fact_owner_kick({ where })}
        headline={headline}
        lede={
          owner
            ? msg.pl_fact_owner_lede()
            : undefined
        }
        note={msg.pl_fact_owner_note()}
        next={[
          { label: msg.pl_fact_owner_page(), go: () => window.location.assign(localHref(page)) },
          ...(ask && d?.network
            ? [
                {
                  label: msg.pl_next_landlord_violations(),
                  go: () => ask("does this landlord have a lot of violations"),
                },
              ]
            : []),
        ]}
      />
    );
  }

  // A deed far below what the homes on the lot could sell for is part of the lot (a unit, an air
  // right) or a transfer, not the building changing hands (QA-132: $600,000 for Stuyvesant Town).
  const homes = lot?.u ?? 0;
  const partial = (x: { usd: number | null }) =>
    x.usd != null && homes >= PARTIAL_HOMES && x.usd / homes < PARTIAL_PER_HOME;
  const sold = lot ? sales(lot) : [];
  const whole = sold.filter((x) => !partial(x));
  const last = whole[0];
  const priced = whole.find((x) => x.usd != null);
  const parts = sold.length - whole.length;
  const headline =
    d === undefined ? (
      msg.pl_fact_last_sell({ here })
    ) : !lot ? (
      msg.pl_fact_not_listed({ here })
    ) : !last ? (
      parts ? msg.pl_fact_no_sale_parts({ count: parts, where, n: String(parts) }) : msg.pl_fact_no_sale({ where })
    ) : last.usd != null ? (
      last.n > 1 ? msg.pl_fact_sold_many({ where, month: monthLong(last.m), price: usd(last.usd), n: String(last.n) }) : msg.pl_fact_sold({ where, month: monthLong(last.m), price: usd(last.usd) })
    ) : priced ? (
      msg.pl_fact_no_price_last({ where, month: monthLong(last.m), price: usd(priced.usd!), when: monthLong(priced.m) })
    ) : (
      msg.pl_fact_no_price({ where, month: monthLong(last.m) })
    );
  return (
    <Answer
      label={msg.pl_fact_sale_label()}
      kick={msg.pl_fact_sale_kick({ where })}
      headline={headline}
      lede={
        parts
          ? msg.pl_fact_parts({ count: parts, n: count(parts), under: usd(PARTIAL_PER_HOME), homes: count(homes) })
          : sold.length > 1
            ? msg.pl_fact_sales_on_record({ n: count(sold.length) })
            : undefined
      }
      note={msg.pl_fact_sale_note()}
      next={[{ label: msg.pl_fact_sale_page(), go: () => window.location.assign(localHref(page)) }]}
    >
      {sold.length ? (
        <ol {...stylex.props(s.rows)} aria-label={msg.pl_fact_sales_aria()}>
          {sold.slice(0, 5).map((x) => (
            <li key={x.m} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name)}>{monthLong(x.m)}</span>
                {partial(x) ? (
                  <span {...stylex.props(s.sub, st.wrap)}>{msg.pl_fact_part()}</span>
                ) : x.n > 1 ? (
                  <span {...stylex.props(s.sub, st.wrap)}>{msg.pl_fact_month_sales({ n: String(x.n) })}</span>
                ) : null}
              </span>
              <span {...stylex.props(s.val, s.strong)}>{x.usd != null ? usd(x.usd) : msg.pl_fact_no_price_short()}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
