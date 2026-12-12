// Pier Watch on a building page: a weekly email when the city files something new at the lot.
// Phones get a line under the header (a button there would wrap under Share); wider screens get a
// button beside Share. Both open the same form, a sheet from the bottom on phones and a dialog
// elsewhere. The role and the Pro box are the demand test; neither changes what is sent.
// Shown only when email is on (Money.mail).
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import type { StyleXStyles } from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { getLocale, locales, NATIVE_NAME, type Locale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { useMoney } from "../money/useMoney";
import { MAIL_PATH, mailReplyOf, maskEmail, type MailReply, type Role } from "../mail/shape";

const ROLES: [Exclude<Role, "">, () => string][] = [
  ["owner", m.watch_role_owner],
  ["tenant", m.watch_role_tenant],
  ["manager", m.watch_role_manager],
  ["other", m.watch_role_other],
];
const ERROR: Record<Exclude<MailReply, { ok: true }>["reason"], () => string> = {
  email: m.watch_err_email,
  disposable: m.watch_err_disposable,
  topic: m.watch_err_topic,
  limit: m.watch_err_limit,
  off: m.watch_err_off,
};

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
      {open ? <WatchDialog bbl={bbl} place={place} onClose={() => setOpen(false)} /> : null}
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
      {open ? <WatchDialog bbl={bbl} place={place} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

type State =
  { k: "edit" } | { k: "sending" } | { k: "failed"; reason: keyof typeof ERROR } | { k: "sent"; email: string };

async function postSignup(f: FormData, o: { bbl: string; role: Role; ms: number }): Promise<State> {
  const v = f.get("email");
  const email = typeof v === "string" ? v : "";
  const r = mailReplyOf(
    await fetch(MAIL_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        list: "watch",
        topic: o.bbl,
        role: o.role,
        pro: f.get("pro") === "on",
        lang: f.get("lang"),
        page: window.location.pathname,
        website: f.get("website"),
        ms: o.ms,
      }),
    })
      .then((res): Promise<unknown> => res.json())
      .catch(() => null),
  );
  return r.ok ? { k: "sent", email: email.trim().toLowerCase() } : { k: "failed", reason: r.reason };
}

function WatchDialog({ bbl, place, onClose }: { bbl: string; place: string; onClose: () => void }) {
  const el = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ k: "edit" });
  useEffect(() => {
    const d = el.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => el.current?.close();

  return (
    <dialog
      ref={el}
      aria-labelledby="watch-title"
      onClose={onClose}
      // A click on the backdrop (the dialog element itself, outside its box) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      {...stylex.props(s.dialog)}
    >
      <div {...stylex.props(s.box)}>
        <span aria-hidden="true" {...stylex.props(s.grab)} />
        {state.k === "sent" ? (
          <SentPanel email={state.email} place={place} onDone={close} />
        ) : (
          <WatchForm bbl={bbl} place={place} state={state} setState={setState} />
        )}
        <button type="button" aria-label={m.watch_close()} onClick={close} {...stylex.props(part.btn, part.quiet, s.x)}>
          ×
        </button>
      </div>
    </dialog>
  );
}

function SentPanel({ email, place, onDone }: { email: string; place: string; onDone: () => void }) {
  return (
    <div role="status">
      <h2 id="watch-title" {...stylex.props(s.h, s.hGap)}>
        {m.watch_sent_title()}
      </h2>
      <p {...stylex.props(s.p)}>{m.watch_sent_body({ email: maskEmail(email), place })}</p>
      <p {...stylex.props(s.p, s.dim)}>{m.watch_sent_note()}</p>
      <button type="button" onClick={onDone} {...stylex.props(part.btn, part.raised, s.wide)}>
        {m.watch_done()}
      </button>
    </div>
  );
}

function RoleChips({ role, setRole }: { role: Role; setRole: (r: Role) => void }) {
  return (
    <div {...stylex.props(s.label)}>
      <span id="watch-role">{m.watch_role()}</span>
      <div role="radiogroup" aria-labelledby="watch-role" {...stylex.props(s.chips)}>
        {ROLES.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={role === k}
            onClick={() => setRole(role === k ? "" : k)}
            {...stylex.props(part.btn, role === k ? part.solid : part.raised)}
          >
            {label()}
          </button>
        ))}
      </div>
    </div>
  );
}

function Choices() {
  return (
    <>
      <label {...stylex.props(s.inline)}>
        {m.watch_lang()}
        <select name="lang" defaultValue={getLocale()} {...stylex.props(part.input, s.select)}>
          {locales.map((l: Locale) => (
            <option key={l} value={l}>
              {NATIVE_NAME[l]}
            </option>
          ))}
        </select>
      </label>
      <label {...stylex.props(s.check)}>
        <input name="pro" type="checkbox" {...stylex.props(s.box18)} />
        <span>{m.watch_pro()}</span>
      </label>
      {/* People never see this field; a bot fills it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" {...stylex.props(s.trap)} />
    </>
  );
}

type FormProps = { bbl: string; place: string; state: State; setState: (s: State) => void };

function WatchForm({ bbl, place, state, setState }: FormProps) {
  const opened = useRef(Date.now());
  const [role, setRole] = useState<Role>("");
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ k: "sending" });
    setState(await postSignup(f, { bbl, role, ms: Date.now() - opened.current }));
  }
  return (
    <form onSubmit={(e) => void send(e)} {...stylex.props(s.form)}>
      <div>
        <h2 id="watch-title" {...stylex.props(s.h)}>
          {m.watch_title()}
        </h2>
        <p {...stylex.props(s.sub)}>{place}</p>
      </div>
      <p {...stylex.props(s.p)}>{m.watch_lede()}</p>
      <label {...stylex.props(s.label)}>
        {m.watch_email()}
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          placeholder="you@example.com"
          {...stylex.props(part.input)}
        />
      </label>
      <RoleChips role={role} setRole={setRole} />
      <Choices />
      {state.k === "failed" ? (
        <p role="alert" {...stylex.props(s.p, s.err)}>
          {ERROR[state.reason]()}
        </p>
      ) : null}
      <button type="submit" disabled={state.k === "sending"} {...stylex.props(part.btn, part.solid, s.wide)}>
        {state.k === "sending" ? m.watch_sending() : m.watch_submit()}
      </button>
      <p {...stylex.props(s.fine)}>{m.watch_fine()}</p>
    </form>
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
  dialog: {
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg,
    maxWidth: "100vw",
    maxHeight: "100dvh",
    // A phone's sheet sits on the bottom edge; elsewhere the dialog is centred.
    width: { default: "100vw", [media.notPhone]: "400px" },
    marginBlock: { default: "auto 0", [media.notPhone]: "auto" },
    "::backdrop": { backgroundColor: color.instrument },
  },
  box: {
    position: "relative",
    paddingInline: space.s5,
    paddingTop: { default: space.s3, [media.notPhone]: space.s5 },
    paddingBottom: { default: `max(${space.s6}, env(safe-area-inset-bottom))`, [media.notPhone]: space.s5 },
    backgroundColor: color.panel,
    borderRadius: { default: `${shape.radiusSheet} ${shape.radiusSheet} 0 0`, [media.notPhone]: shape.radiusLg },
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    boxShadow: depth.pane,
    maxHeight: "92dvh",
    overflowY: "auto",
  },
  grab: {
    display: { default: "block", [media.notPhone]: "none" },
    width: "36px",
    height: "5px",
    borderRadius: shape.round,
    backgroundColor: color.rule2,
    marginInline: "auto",
    marginBottom: space.s3,
  },
  x: { position: "absolute", top: space.s2, right: space.s2, minWidth: layout.touch, fontSize: t.lg },
  form: { display: "flex", flexDirection: "column", gap: space.s4 },
  h: { margin: 0, fontSize: t.lg, fontWeight: t.w600, paddingRight: layout.touch },
  hGap: { marginBottom: space.s2 },
  sub: { margin: 0, fontSize: t.sm, color: color.fg3 },
  p: {
    margin: 0,
    fontSize: t.md,
    lineHeight: t.lhLede,
    color: color.fg2,
    marginBottom: { default: null, ":not(:last-child)": space.s3 },
  },
  dim: { color: color.fg3, fontSize: t.sm },
  err: { color: color.fg },
  label: { display: "flex", flexDirection: "column", gap: space.s1, fontSize: t.sm, color: color.fg2 },
  inline: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    fontSize: t.md,
    color: color.fg2,
  },
  select: { width: "auto" },
  chips: { display: "flex", flexWrap: "wrap", gap: space.s2 },
  check: {
    display: "flex",
    gap: space.s3,
    alignItems: "flex-start",
    fontSize: t.md,
    lineHeight: t.lh,
    color: color.fg2,
    cursor: "pointer",
  },
  box18: { flex: "none", width: "18px", height: "18px", margin: 0, marginTop: space.s0, accentColor: color.solid },
  wide: { width: "100%", minHeight: layout.touch, fontSize: t.lg },
  fine: { margin: 0, fontSize: t.sm, color: color.fg3, textAlign: "center", lineHeight: t.lh },
  trap: { position: "absolute", left: "-10000px", width: "1px", height: "1px", opacity: 0 },
});
