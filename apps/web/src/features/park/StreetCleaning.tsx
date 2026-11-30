// "Street cleaning" on a building page: the curbs of the nearest blocks with their alternate side
// parking signs (the asp set). Each row opens the street cleaning map on that curb (ADR 0033), where
// the time and holidays say whether a car parked there is OK right now.
import { Panel } from "../dossier/stage/Workspace";
import { LinkList } from "../dossier/Page";
import { rulesText, sideWord, streetName } from "../../lib/asp";
import { curbMapHref } from "../../lib/parkAsk";
import type { AspNear } from "./data.server";

export default function StreetCleaning({ near }: { near: AspNear; at: [number, number] }) {
  const rows = near.blocks.flatMap((b) =>
    b.curbs.map((c) => ({
      // The middle of the curb's signs: the map opens close enough there to tell the two sides apart.
      href: curbMapHref(...mid(c.stretches[0]!.signs), 18),
      label: `${streetName(b.on)}, ${sideWord(c.side)}`,
      sub: `${streetName(b.from)} to ${streetName(b.to)}`,
      value: c.stretches.map((x) => rulesText(x.rules)).join("; "),
    })),
  );
  return (
    <Panel
      title="Street cleaning"
      aside="out front"
      id="street-cleaning"
      caption="Alternate side parking signs on the nearest curbs. Open one to see it on the map, colored for right now: tap a curb for how long a car can stay."
    >
      <LinkList rows={rows} />
    </Panel>
  );
}

const mid = (pts: readonly [number, number][]): [number, number] => {
  const a = pts[0]!;
  const b = pts.at(-1)!;
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
