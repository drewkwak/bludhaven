import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

export function BootError({ error }: { error: string }) {
  return (
    <div {...stylex.props(s.box)}>
      <p {...stylex.props(s.h)}>The published data could not be read.</p>
      <p>Run <code>bun pipeline all</code> to build it locally, then reload.</p>
      <pre {...stylex.props(s.pre)}>{error}</pre>
    </div>
  );
}
const s = stylex.create({
  box: { display: "grid", placeContent: "center", height: "100%", color: color.fg2, paddingInline: "24px", maxWidth: "640px", marginInline: "auto" },
  h: { color: color.fg, fontWeight: t.w500 },
  pre: { whiteSpace: "pre-wrap", color: color.fg3, fontSize: t.sm },
});
