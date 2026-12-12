// Pier Watch on a building page: a weekly email when the city files something new at the lot.
// Phones get a line under the header (a button there would wrap under Share); wider screens get a
// button beside Share. Both open the same form, a sheet from the bottom on phones and a dialog
// elsewhere. The role and the Pro box are the demand test; neither changes what is sent.
// Shown only when email is on (Money.mail).
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { lazy, Suspense, useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { m } from "../../paraglide/messages.js";
import { useMoney } from "../money/useMoney";

// The form loads on first open, so building pages carry only the row and the button.
const WatchDialog = lazy(() => import("./Dialog"));

const Bell = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    aria-hidden="true"
  >
    <path d="M4 11V7a4 4 0 0 1 8 0v4l1 1.5H3L4 11Z" />
    <path d="M6.5 14a1.5 1.5 0 0 0 3 0" />
  </svg>
);

/** Read once per page load, since the row and the button both ask. */
let landed: boolean | undefined;
/** True on the page a confirmation link landed on (?mail=watch); the mark is then taken off the URL. */
function useJustConfirmed() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (landed === undefined) {
      const u = new URL(window.location.href);
      landed = u.searchParams.get("mail") === "watch";
      if (landed) {
        u.searchParams.delete("mail");
        history.replaceState(history.state, "", u.pathname + u.search + u.hash);
      }
    }
    setOn(landed);
  }, []);
  return on;
}

/** The phone's line under the header, opening the form. */
export function WatchRow({ bbl, place }: { bbl: string; place: string }) {
  const money = useMoney();
  const confirmed = useJustConfirmed();
  const [open, setOpen] = useState(false);
  if (!money.mail) return null;
  return (
    <div {...stylex.props(s.rowWrap)}>
      <p {...stylex.props(s.row)}>
        <span {...stylex.props(s.rowMark)}>
          <Bell />
        </span>
        {confirmed ? (
          <span>
            <b {...stylex.props(s.rowB)}>{m.watch_on_label()}</b> {m.watch_on_text()}
          </span>
        ) : (
          <span>
            <b {...stylex.props(s.rowB)}>{m.watch_row_label()}</b> {m.watch_row_text()}{" "}
            <button type="button" onClick={() => setOpen(true)} {...stylex.props(s.rowGo)}>
              {m.watch_row_go()} →
            </button>
          </span>
        )}
      </p>
      {open ? (
        <Suspense fallback={null}>
          <WatchDialog bbl={bbl} place={place} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </div>
  );
}

/** The wide screen's button beside Share. */
export function WatchButton({ bbl, place, style }: { bbl: string; place: string; style?: StyleXStyles }) {
  const money = useMoney();
  const confirmed = useJustConfirmed();
  const [open, setOpen] = useState(false);
  if (!money.mail) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-pressed={confirmed || undefined}
        {...stylex.props(style, s.btn, confirmed && s.btnOn)}
      >
        <Bell />
        {m.watch_button()}
      </button>
      {open ? (
        <Suspense fallback={null}>
          <WatchDialog bbl={bbl} place={place} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

const s = stylex.create({
  rowWrap: { display: { default: "block", [media.notPhone]: "none" }, paddingInline: space.s6 },
  row: {
    display: "grid",
    gridTemplateColumns: `${space.s5} minmax(0,1fr)`,
    columnGap: space.s2,
    margin: 0,
    paddingBlock: space.s3,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    fontSize: t.sm,
    lineHeight: t.lh,
    color: color.fg2,
  },
  rowMark: { color: color.fg, paddingTop: space.s0 },
  rowB: { color: color.fg, fontWeight: t.w600 },
  // One line of small text; an invisible margin around it makes a finger-sized target.
  rowGo: {
    position: "relative",
    "::after": { content: '""', position: "absolute", inset: `calc(-1 * ${space.s3}) calc(-1 * ${space.s2})` },
    display: "block",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    font: "inherit",
    color: color.fg,
    textAlign: "left",
    cursor: "pointer",
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    outline: { default: "none", ":focus-visible": `2px solid ${color.ice}` },
  },
  btn: { display: { default: "none", [media.notPhone]: "inline-flex" }, gap: space.s1 },
  btnOn: { backgroundColor: color.select },
});
