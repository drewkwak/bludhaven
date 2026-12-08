// One small line drawing per kind of row, shared by every list under the search box, so rows can
// be told apart without reading them.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";

export type IconKind = "recent" | "address" | "sun" | "place" | "map" | "help" | "compare" | "shop" | "landlord" | "auto" | "ask";

/** The drawing for one kind of row. */
export function KindIcon({ kind }: { kind: IconKind }) {
  // A key: the landlord's.
  if (kind === "landlord")
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.icon)}>
        <circle cx="5.5" cy="8" r="2.75" />
        <path d="M8.25 8h6M12 8v2.25M14.25 8v1.75" />
      </svg>
    );
  // A dot: anything. A speech bubble: a question.
  if (kind === "auto" || kind === "ask")
    return (
      <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.icon)}>
        {kind === "auto" ? <circle cx="8" cy="8" r="1.75" /> : <path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z" />}
      </svg>
    );
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.icon)}>
      {kind === "recent" ? (
        <>
          <circle cx="8" cy="8" r="6" />
          <path d="M8 4.75V8l2.25 1.5" />
        </>
      ) : kind === "address" ? (
        <path d="M3.5 13.5v-9l5-2v11M8.5 6.5l4 1.5v5.5M2 13.5h12M5.5 6.5v.01M5.5 9v.01M5.5 11.5v.01" />
      ) : kind === "sun" ? (
        <>
          <circle cx="8" cy="8" r="2.75" />
          <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5" />
          <path d="M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1" />
        </>
      ) : kind === "place" ? (
        <>
          <path d="M8 14s-4.5-4.1-4.5-7.5a4.5 4.5 0 0 1 9 0C12.5 9.9 8 14 8 14z" />
          <circle cx="8" cy="6.5" r="1.5" />
        </>
      ) : kind === "map" ? (
        <path d="M2 4l4-1.5 4 1.5 4-1.5v9.5l-4 1.5-4-1.5-4 1.5zM6 2.5v9.5M10 4v9.5" />
      ) : kind === "shop" ? (
        <path d="M2.5 6.5l1-4h9l1 4M2.5 6.5h11M3.5 6.5v7h9v-7M6.5 13.5v-4h3v4" />

      ) : kind === "help" ? (
        <path d="M8 13.5S2 10 2 6a3 3 0 0 1 6-1 3 3 0 0 1 6 1c0 4-6 7.5-6 7.5z" />
      ) : (
        <path d="M2.5 13.5v-6h4v6M9.5 13.5v-11h4v11M1.5 13.5h13" />
      )}
    </svg>
  );
}

const s = stylex.create({
  icon: {
    flexShrink: 0,
    width: space.s4,
    height: space.s4,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.25,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    color: color.fg3,
  },
});
