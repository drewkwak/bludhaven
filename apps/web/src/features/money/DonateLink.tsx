// The report pages' Donate pill (ADR 0030), with a status dot so it reads as an action, not a heading.
// Its own small file: every report page's top bar loads it, the asks themselves (Ask.tsx) only where they show.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { DONATE_PATH, donateTitle } from "./config";
import { useMoney } from "./useMoney";

export function DonateLink({ sx }: { sx?: StyleXStyles }) {
  if (!useMoney().donate) return null;
  return (
    <a href={localHref(DONATE_PATH)} title={donateTitle()} {...stylex.props(part.btn, part.raised, s.pill, sx)}>
      <i aria-hidden="true" {...stylex.props(s.dot)} />
      {m.money_donate()}
    </a>
  );
}

const s = stylex.create({
  pill: { flexShrink: 0, gap: space.s2, paddingInline: space.s3 },
  dot: {
    width: space.s2,
    height: space.s2,
    borderRadius: shape.round,
    cornerShape: "round",
    backgroundColor: color.better,
  },
});
