import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../paraglide/messages.js";

/**
 * The first view when the published data can't be read. A deployed site says so calmly and keeps
 * the details out of sight; in development it says how to build the data and shows the error.
 */
export function BootError({ error, missing = false }: { error: string; missing?: boolean }) {
  if (!import.meta.env.DEV)
    return (
      <main {...stylex.props(s.box)} role="status">
        <h1 {...stylex.props(s.h)}>{missing ? m.app_boot_missing_title() : m.app_boot_error_title()}</h1>
        <p>{missing ? m.app_boot_missing_body() : m.app_boot_error_body()}</p>
      </main>
    );
  return (
    <main {...stylex.props(s.box)}>
      <h1 {...stylex.props(s.h)}>{missing ? "Nothing is published yet." : "The published data could not be read."}</h1>
      <p>Run <code>bun pipeline all</code> to build it locally, then reload.</p>
      <pre {...stylex.props(s.pre)}>{error}</pre>
    </main>
  );
}
const s = stylex.create({
  box: { display: "grid", placeContent: "center", height: "100%", color: color.fg2, paddingInline: "24px", maxWidth: "640px", marginInline: "auto" },
  h: { color: color.fg, fontWeight: t.w500, fontSize: "inherit", marginBlock: "1em" },
  pre: { whiteSpace: "pre-wrap", color: color.fg3, fontSize: t.sm },
});
