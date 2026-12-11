// "Compare with another neighborhood" on a neighborhood's page and in its map panel: one tap opens a
// box for the second place, and the comparison runs as "Williamsburg vs Bushwick", the same question
// typed in the search box answers, so both ways in land on the same side-by-side answer (the
// map panel's CompareMost).
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m as msg } from "../../paraglide/messages.js";

/** `name`: the place compared ("Williamsburg"). `onCompare` runs the question it makes. */
export function ComparePlace({
  name,
  onCompare,
  sx,
}: {
  name: string;
  onCompare: (q: string) => void;
  sx?: stylex.StyleXStyles;
}) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState("");
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open]);
  if (!open)
    return (
      <div {...stylex.props(s.row, sx)}>
        <button type="button" onClick={() => setOpen(true)} {...stylex.props(s.btn, s.main)}>
          {msg.side_cmp_place_open()}
        </button>
      </div>
    );
  return (
    <form
      aria-label={msg.side_cmp_place_form({ name })}
      {...stylex.props(s.row, s.form, sx)}
      onSubmit={(e) => {
        e.preventDefault();
        const o = other.trim();
        if (o) onCompare(`${name} vs ${o}`);
      }}
    >
      <label {...stylex.props(s.label)}>
        <span {...stylex.props(s.lt)}>{msg.side_cmp_place_with({ name })}</span>
        <input
          ref={box}
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder={msg.side_cmp_place_hint()}
          enterKeyHint="go"
          autoComplete="off"
          spellCheck={false}
          {...stylex.props(s.input)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        />
      </label>
      <button type="submit" disabled={!other.trim()} {...stylex.props(s.btn, s.main)}>
        {msg.side_cmp_place_go()}
      </button>
    </form>
  );
}

const s = stylex.create({
  row: { display: "flex", flexWrap: "wrap", gap: "8px", marginTop: "14px" },
  form: { alignItems: "flex-end" },
  btn: { boxShadow: depth.lift, borderRadius: shape.round, cornerShape: "round",
    appearance: "none",
    display: "inline-flex",
    alignItems: "center",
    font: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    color: { default: color.fg, ":disabled": color.fg3 },
    textDecoration: "none",
    cursor: { default: "pointer", ":disabled": "default" },
    minHeight: { default: "32px", [media.phone]: layout.hit },
    paddingInline: "12px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: color.edge2,
    backgroundColor: { default: color.raise, [media.hover]: { default: color.raise, ":hover": color.select } },
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
  main: {},
  label: { display: "grid", gap: "4px", flexGrow: 1, flexBasis: "200px", minWidth: 0 },
  lt: { fontSize: t.sm, color: color.fg2 },
  input: {
    font: "inherit",
    fontSize: { default: t.sm, [media.phone]: t.md },
    color: color.fg,
    backgroundColor: color.well,
    minWidth: 0,
    minHeight: { default: "32px", [media.phone]: layout.hit },
    paddingInline: "10px",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: color.edge2,
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
});
