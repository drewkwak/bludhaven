// "Street cleaning" on a building page: the curbs of the nearest blocks with their alternate side
// parking signs (the asp set). Each row opens /park on that curb, where the time and holidays say
// whether a car parked there is OK right now.
import { Panel } from "../dossier/stage/Workspace";
import { LinkList } from "../dossier/Page";
import { rulesText, sideWord, streetName } from "../../lib/asp";
import type { AspNear } from "./data.server";

export default function StreetCleaning({ near, at }: { near: AspNear; at: [number, number] }) {
  const q = `${at[0].toFixed(5)},${at[1].toFixed(5)}`;
  const rows = near.blocks.flatMap((b) =>
    b.curbs.map((c) => ({
      href: `/park?at=${q}&o=${c.stretches[0]!.order}`,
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
      caption="Alternate side parking signs on the nearest curbs. Open a side to see if a car there is OK right now, with holidays."
    >
      <LinkList rows={rows} />
    </Panel>
  );
}
