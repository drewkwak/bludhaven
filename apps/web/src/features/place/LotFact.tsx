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
  const here = typed ? addressWords(typed) : d?.lot.a ? addressWords(d.lot.a) : `lot ${formatBbl(bbl)}`;
  const where = `${here}, ${BORO[+bbl[0]!] ?? "NYC"}`;
  const page = `/b/${bbl}${typed ? `?${new URLSearchParams({ a: typed })}` : ""}#${kind === "owner" ? "network" : "sales"}`;
  const lot = d?.lot;

  if (kind === "owner") {
    const owner = lot?.o ? prettyOwner(lot.o) : undefined;
    const headline =
      d === undefined ? (
        `Who owns ${here}?`
      ) : !lot ? (
        `The city's records don't list ${here}.`
      ) : owner ? (
        <>
          {where} is owned by {owner}
          {d.network ? (
            <>, part of a landlord network the city's registrations tie together, {prettyOwner(d.network.name)}</>
          ) : null}
          .
        </>
      ) : lot.oh === "small" ? (
        <>{where} is a one- or two-family home, so its owner, usually a person, isn't shown.</>
      ) : (
        <>The city's tax records list no owner for {where}.</>
      );
    return (
      <Answer
        label="Who owns it"
        kick={`Owner · ${where} · PLUTO owner of record`}
        headline={headline}
        lede={
          owner
            ? "The owner of record is the name on the city's tax lot, often an LLC set up for the one building. The network joins owner names that share a business address or officers in their HPD registrations, so it shows who is behind the LLC."
            : undefined
        }
        note="Owner of record from the city's PLUTO tax lots; networks from HPD building registrations. People's names are never shown, and a link between names can be wrong: the network page shows the evidence for each lot."
        next={[
          { label: "The owner on the building page", go: () => window.location.assign(page) },
          ...(ask && d?.network
            ? [
                {
                  label: "Does this landlord have a lot of violations?",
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
      `What did ${here} last sell for?`
    ) : !lot ? (
      `The city's records don't list ${here}.`
    ) : !last ? (
      <>
        No sale of the whole of {where} with a price is on record
        {parts ? `; the ${parts === 1 ? "deed on file looks" : `${parts} deeds on file look`} like a part of it or a transfer` : ""}.
      </>
    ) : last.usd != null ? (
      <>
        {where} last sold in {monthLong(last.m)} for {usd(last.usd)}
        {last.n > 1 ? `, across ${last.n} sales that month` : ""}.
      </>
    ) : (
      <>
        {where} last changed hands in {monthLong(last.m)}, with no price recorded
        {priced ? (
          <>
            ; the last price on record is {usd(priced.usd!)}, in {monthLong(priced.m)}
          </>
        ) : null}
        .
      </>
    );
  return (
    <Answer
      label="Last sale"
      kick={`Sales · ${where} · Department of Finance deeds`}
      headline={headline}
      lede={
        parts
          ? `${parts === 1 ? "One deed" : `${count(parts)} deeds`} below came in under ${usd(PARTIAL_PER_HOME)} a home on a lot with ${count(homes)} homes, so ${parts === 1 ? "it is" : "they are"} most likely a part of the lot or a transfer, not the building selling.`
          : sold.length > 1
            ? `${count(sold.length)} sales are on record; the latest are below.`
            : undefined
      }
      note="Deeds the Department of Finance recorded with a price over $10,000. A sale of several lots shows its whole price on each one, so a complex's price is for all of it; two sales in one month show their total."
      next={[{ label: "Sales on the building page", go: () => window.location.assign(page) }]}
    >
      {sold.length ? (
        <ol {...stylex.props(s.rows)} aria-label="Sales on record, newest first">
          {sold.slice(0, 5).map((x) => (
            <li key={x.m} {...stylex.props(s.row)} style={{ gridTemplateColumns: COLS }}>
              <span {...stylex.props(s.who)}>
                <span {...stylex.props(s.name)}>{monthLong(x.m)}</span>
                {partial(x) ? (
                  <span {...stylex.props(s.sub, st.wrap)}>part of the lot or a transfer</span>
                ) : x.n > 1 ? (
                  <span {...stylex.props(s.sub, st.wrap)}>{x.n} sales that month</span>
                ) : null}
              </span>
              <span {...stylex.props(s.val, s.strong)}>{x.usd != null ? usd(x.usd) : "no price"}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </Answer>
  );
}
