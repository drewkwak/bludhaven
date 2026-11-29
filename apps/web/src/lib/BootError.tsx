import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";

/**
 * The first view when the published data can't be read. A deployed site says so calmly and keeps
 * the details out of sight; in development it says how to build the data and shows the error.
 */
export function BootError({
  error,
  missing = false,
}: {
  error: string;
  missing?: boolean;
}) {
  if (!import.meta.env.DEV)
    return (
      <div {...stylex.props(s.box)} role="status">
        <p {...stylex.props(s.h)}>
          {missing
            ? "The data is on its way."
            : "The data couldn't be loaded just now."}
        </p>
        <p>
          {missing
            ? "New York City's datasets are being published. Check back shortly."
            : "Try again in a moment."}
        </p>
      </div>
    );
  return (
    <div {...stylex.props(s.box)}>
      <p {...stylex.props(s.h)}>
        {missing
          ? "Nothing is published yet."
          : "The published data could not be read."}
      </p>
      <p>
        Run <code>bun pipeline all</code> to build it locally, then reload.
      </p>
      <pre {...stylex.props(s.pre)}>{error}</pre>
    </div>
  );
}
const s = stylex.create({
  box: {
    display: "grid",
    placeContent: "center",
    height: "100%",
    color: color.fg2,
    paddingInline: "24px",
    maxWidth: "640px",
    marginInline: "auto",
  },
  h: { color: color.fg, fontWeight: t.w500 },
  pre: { whiteSpace: "pre-wrap", color: color.fg3, fontSize: t.sm },
});
