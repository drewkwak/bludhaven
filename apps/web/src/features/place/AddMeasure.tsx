// "+ Add a measure" under a single measure mapped in a place: picking one keeps the place and lines
// the two up side by side (ADR 0028). Loaded only when a place and a dataset are on the map.
import * as stylex from "@stylexjs/stylex";
import { useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { MeasureRef } from "@bludhaven/schema";
import { canonical, defOf, loadPickable, refKey, relateQuery } from "../../lib/measures";
import { useAsync } from "../../lib/data";
import type { Nav } from "../shell/Workspace";
import { s as as } from "./Answer";
import { mark311 } from "../../lib/pill311";
import { m as msg } from "../../paraglide/messages.js";
import { Rich } from "../../lib/rich";

/**
 * `at`: where the pair is shown, when it isn't the focus already (a selected tract's neighborhood).
 * With no `current` (rent on the map, which is not a count), a pick maps that measure in the place,
 * over the rent, and "+ Add a measure" there lines up a second.
 */
export function AddMeasure({
  current: shown,
  place,
  nav,
  at,
  kinds,
}: {
  current?: MeasureRef;
  place: string;
  nav: Nav;
  at?: Parameters<Nav>[0];
  /** The map's measure has a category picker (311 by type), so with none picked it means all kinds. */
  kinds?: boolean;
}) {
  const pick = useAsync(loadPickable, []).data ?? [];
  // The map's "bedbugs" lines up as the units with bedbugs, so the picker offers no second bedbugs.
  // All 311 requests are not the one 311 preset (noise), so a measure with kinds is left as it is.
  const current = shown ? (kinds && !shown.cat ? shown : canonical(shown, pick)) : undefined;
  // HPD keeps its capitals; other record names read lowercase inside the sentence.
  const label = current ? (defOf(current, pick).label.toLowerCase().startsWith("hpd") ? defOf(current, pick).label : defOf(current, pick).label.toLowerCase()) : "";
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const have = current ? refKey(current) : "";
  return (
    <section aria-label={msg.pl_add_label()} {...stylex.props(s.wrap)}>
      {/* The place goes in the line under the button, which can wrap: in the button a long name (a
          combined neighborhood like "The Battery-Governors Island-…") wrapped its pill to two
          lines. Its spoken name keeps the place. */}
      <button ref={toggle} type="button" aria-expanded={open} aria-label={msg.pl_add_to({ place })} onClick={() => setOpen(!open)} {...stylex.props(s.add)}>
        <span aria-hidden="true" {...stylex.props(s.plus)}>
          +
        </span>{" "}
        {msg.pl_add_label()}
      </button>
      <p {...stylex.props(s.hint)}>
        {current ? (
          <Rich parts={(msg.pl_add_see).parts({
            what: label,
            place,
          })} tags={{ m: () => mark311(label) }} />
        ) : (
          msg.pl_add_hint({ place })
        )}
      </p>
      {open ? (
        <div
          role="group"
          aria-label={msg.pl_add_list()}
          // Escape closes the list only; marked handled so the command line keeps the place (QA-120).
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            setOpen(false);
            toggle.current?.focus();
          }}
          {...stylex.props(as.next)}
        >
          {pick
            .filter((m) => !current || (refKey(m.ref) !== have && m.ref.dataset !== current.dataset))
            .map((m) => (
              <button
                key={refKey(m.ref)}
                type="button"
                onClick={() =>
                  nav(
                    current
                      ? { ...at, query: relateQuery([current, m.ref]) }
                      : { ...at, layers: [m.ref.dataset, "boro"], cat: m.ref.cat, query: undefined },
                    { push: true },
                  )
                }
                {...stylex.props(as.chip)}
              >
                {m.label}
              </button>
            ))}
        </div>
      ) : null}
    </section>
  );
}

const s = stylex.create({
  wrap: {
    paddingBlock: space.s3,
    paddingInline: space.s5,
    borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule,
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
  },
  add: {
    font: "inherit",
    fontSize: t.md,
    color: color.fg,
    cursor: "pointer",
    textAlign: "start",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px",
    borderStyle: "dashed",
    borderColor: color.edge2,
    // One line, as wide as its words (a pill is only ever one line).
    alignSelf: "flex-start",
    whiteSpace: "nowrap",
    paddingBlock: 0,
    paddingInline: space.s3,
    minHeight: layout.touch,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  plus: { color: color.ice, fontSize: t.lg, marginInlineEnd: space.s1 },
  hint: { margin: 0, fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
});
