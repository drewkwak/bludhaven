// "← Back": one step back, the same as the browser's Back (each question, pick or page is one step;
// panning the map is not). Shown only when there is a step on this site to go back to.
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";

/** True when the entry before this one is on this site: a step taken here, or a page reached by a link here. */
export function canGoBack(): boolean {
  const i = (history.state as { __TSR_index?: number } | null)?.__TSR_index ?? 0;
  if (i > 0) return true;
  try {
    return !!document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1;
  } catch {
    return false;
  }
}

export function BackButton() {
  // Read again on every move of the router (a push, a Back): the index lives in history.state.
  const at = useRouterState({ select: (x) => x.location.href });
  const [can, setCan] = useState(false);
  useEffect(() => setCan(canGoBack()), [at]);
  if (!can) return null;
  return (
    <button type="button" onClick={() => history.back()} aria-label={m.app_back_label()} {...stylex.props(s.back)}>
      <span aria-hidden="true">←</span> {m.app_back()}
    </button>
  );
}

const s = stylex.create({
  back: {
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    minHeight: layout.touch,
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
});
