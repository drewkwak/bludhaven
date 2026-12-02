// One line on a building page: the nearest public restroom the city lists as open, the walk to
// it, and whether it's open now (once the page knows the time), linked to the Restrooms map.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { openState } from "@bludhaven/schema/restrooms";
import { walkMinutes } from "../../lib/subway";
import { stateText, toneOf, wallOf } from "../../lib/restrooms";
import { useNyNow } from "../park/now";
import type { RestroomNear } from "./data.server";
import { restroomMapHref } from "../../lib/restroomAsk";
import { localHref } from "../../lib/i18n";

export default function RestroomLine({ near }: { near: RestroomNear }) {
  const now = useNyNow();
  const { row, m } = near;
  const at = now ? wallOf(now) : null;
  const st = at ? openState(row, at) : null;
  const tone = st ? toneOf(st) : null;
  const href = `${restroomMapHref({ lon: row[0], lat: row[1], zoom: 16.5 })}#rr=${row[0]},${row[1]}`;
  return (
    <p {...stylex.props(s.line)}>
      <span {...stylex.props(s.k)}>Nearest public restroom:</span>{" "}
      <a href={localHref(href)} {...stylex.props(s.a)}>
        {row[2]}
      </a>
      <span {...stylex.props(s.k)}>, {walkMinutes(m)} min walk</span>
      {st && at ? (
        <span {...stylex.props(tone === 0 ? s.open : s.k)}> · {stateText(st, at).split(" · ")[0]}</span>
      ) : null}
    </p>
  );
}

const s = stylex.create({
  line: {
    margin: 0,
    paddingBlock: space.s2,
    paddingInline: space.s6,
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: t.lh,
  },
  k: { color: color.fg3 },
  open: { color: color.better },
  a: { color: color.ice, textDecoration: "underline", textDecorationColor: color.rule2, textUnderlineOffset: space.s0 },
});
