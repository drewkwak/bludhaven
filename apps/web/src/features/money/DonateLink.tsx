// The report pages' Donate pill (ADR 0030).
// Its own small file: every report page's top bar loads it, the asks themselves (Ask.tsx) only where they show.
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { part } from "@bludhaven/ui";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { localHref } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { DONATE_PATH, donateTitle } from "./config";
import { useMoney } from "./useMoney";

export function DonateLink({ sx }: { sx?: StyleXStyles }) {
  if (!useMoney().donate) return null;
  return (
    <a href={localHref(DONATE_PATH)} title={donateTitle()} {...stylex.props(part.btn, part.raised, s.pill, sx)}>
      {m.money_donate()}
    </a>
  );
}

const s = stylex.create({
  pill: { flexShrink: 0, paddingInline: space.s3 },
});
