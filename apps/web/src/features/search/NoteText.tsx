// A search note with its suggestions as links: `Try "noise in bushwick".` runs that search on a tap,
// so a reader never retypes what the note offers.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { RUN_EVENT } from "../brief/Brief";
import { tryParts } from "../../lib/noteTries";

const s = stylex.create({
  try: {
    display: "inline",
    borderWidth: 0,
    padding: 0,
    backgroundColor: "transparent",
    font: "inherit",
    color: { default: color.ice, [media.hover]: { default: color.ice, ":hover": color.fg } },
    textDecoration: "underline",
    cursor: "pointer",
  },
});

export function NoteText({ note }: { note: string }) {
  return (
    <>
      {tryParts(note).map((p, i) =>
        typeof p === "string" ? (
          p
        ) : (
          <button
            key={i}
            type="button"
            {...stylex.props(s.try)}
            onClick={() => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: p.q }))}
          >
            “{p.q}”
          </button>
        ),
      )}
    </>
  );
}
