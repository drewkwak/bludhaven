// The Pier Watch form: email, the optional role and the Pro box (the demand test), and the email's
// language. Loaded on first open from Watch.tsx.
import { part, SlideGroup } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { getLocale, locales, NATIVE_NAME, type Locale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { MAIL_PATH, mailReplyOf, maskEmail, type MailReply, type Role } from "../mail/shape";
import { Bell, Envelope } from "./icons";

const ROLES: [Exclude<Role, "">, () => string][] = [
  ["owner", m.watch_role_owner],
  ["tenant", m.watch_role_tenant],
  ["manager", m.watch_role_manager],
  ["other", m.watch_role_other],
];
const ERROR: Record<Exclude<MailReply, { ok: true }>["reason"], () => string> = {
  email: m.watch_err_email,
  domain: m.mail_no_domain,
  disposable: m.watch_err_disposable,
  topic: m.watch_err_topic,
  limit: m.watch_err_limit,
  off: m.watch_err_off,
};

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

export default function WatchDialog({ bbl, place, onClose }: { bbl: string; place: string; onClose: () => void }) {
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
    <div role="status" {...stylex.props(s.form)}>
      <Head icon={<Envelope size={18} />} title={m.watch_sent_title()} />
      <div {...stylex.props(s.copy)}>
        <p {...stylex.props(s.p)}>{m.watch_sent_body({ email: maskEmail(email), place })}</p>
        <p {...stylex.props(s.p, s.dim)}>{m.watch_sent_note()}</p>
      </div>
      <button type="button" onClick={onDone} {...stylex.props(part.btn, part.raised, s.wide)}>
        {m.watch_done()}
      </button>
    </div>
  );
}

/** The form's top: an icon tile beside the title and, under it, the building. */
function Head({ icon, title, sub }: { icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <div {...stylex.props(s.head)}>
      <span aria-hidden="true" {...stylex.props(s.tile)}>
        {icon}
      </span>
      <div {...stylex.props(s.headText)}>
        <h2 id="watch-title" {...stylex.props(s.h)}>
          {title}
        </h2>
        {sub ? <p {...stylex.props(s.sub)}>{sub}</p> : null}
      </div>
    </div>
  );
}

/** One question answered by a segmented switch: the chosen mark slides between the options. */
function Segments<K extends string>(p: {
  id: string;
  label: string;
  note?: string;
  options: readonly (readonly [K, string, string?])[];
  value: K | "";
  pick: (k: K | "") => void;
  /** Tapping the chosen option again clears it (an optional question). */
  clearable?: boolean;
}) {
  return (
    <div {...stylex.props(s.field)}>
      <span id={p.id} {...stylex.props(s.label)}>
        {p.label}
        {p.note ? <span {...stylex.props(s.note)}>{p.note}</span> : null}
      </span>
      <SlideGroup role="radiogroup" aria-labelledby={p.id} sx={[part.track, s.track]}>
        {p.options.map(([k, text, lang]) => (
          <button
            key={k}
            type="button"
            role="radio"
            lang={lang}
            aria-checked={p.value === k}
            onClick={() => p.pick(p.clearable === true && p.value === k ? "" : k)}
            {...stylex.props(part.tab, s.seg, p.value === k && s.segOn)}
          >
            {text}
          </button>
        ))}
      </SlideGroup>
    </div>
  );
}

/** The demand test for Pro: a card with a switch, off until tapped. */
function ProCard() {
  const [on, setOn] = useState(false);
  return (
    <div {...stylex.props(s.card)}>
      <div {...stylex.props(s.cardText)}>
        <span {...stylex.props(s.cardTitle)}>{m.watch_pro_title()}</span>
        <span {...stylex.props(s.cardBody)}>{m.watch_pro_body()}</span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={m.watch_pro()}
        onClick={() => setOn(!on)}
        {...stylex.props(s.switchRow)}
      >
        <span {...stylex.props(s.switchText)}>{m.watch_pro_notify()}</span>
        <span aria-hidden="true" {...stylex.props(s.switch, on && s.switchOn)}>
          <span {...stylex.props(s.thumb, on && s.thumbOn)} />
        </span>
      </button>
      {on ? <input type="hidden" name="pro" value="on" /> : null}
    </div>
  );
}

type FormProps = { bbl: string; place: string; state: State; setState: (s: State) => void };

const LANGS = locales.map((l: Locale) => [l, NATIVE_NAME[l], l] as const);

function WatchForm({ bbl, place, state, setState }: FormProps) {
  const opened = useRef(Date.now());
  const [role, setRole] = useState<Role>("");
  const [lang, setLang] = useState<Locale | "">(getLocale());
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ k: "sending" });
    setState(await postSignup(f, { bbl, role, ms: Date.now() - opened.current }));
  }
  return (
    <form onSubmit={(e) => void send(e)} {...stylex.props(s.form)}>
      <Head icon={<Bell size={18} />} title={m.watch_title()} sub={place} />
      <p {...stylex.props(s.p)}>{m.watch_lede()}</p>
      <label {...stylex.props(s.field)}>
        <span {...stylex.props(s.label)}>{m.watch_email()}</span>
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          placeholder="you@example.com"
          {...stylex.props(part.input, s.input)}
        />
      </label>
      <Segments id="watch-role" label={m.watch_role()} note={m.watch_optional()} options={ROLES.map(([k, f]) => [k, f()] as const)} value={role} pick={setRole} clearable />
      <Segments id="watch-lang" label={m.watch_lang()} options={LANGS} value={lang} pick={(l) => setLang(l === "" ? getLocale() : l)} />
      <input type="hidden" name="lang" value={lang} />
      <ProCard />
      {/* People never see this field; a bot fills it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" {...stylex.props(s.trap)} />
      {state.k === "failed" ? (
        <p role="alert" {...stylex.props(s.p, s.err)}>
          {ERROR[state.reason]()}
        </p>
      ) : null}
      <div {...stylex.props(s.foot)}>
        <button type="submit" disabled={state.k === "sending"} {...stylex.props(part.btn, part.solid, s.wide)}>
          {state.k === "sending" ? m.watch_sending() : m.watch_submit()}
        </button>
        <p {...stylex.props(s.fine)}>{m.watch_fine()}</p>
      </div>
    </form>
  );
}

const rise = stylex.keyframes({ from: { transform: "translateY(100%)" }, to: { transform: "none" } });
const pop = stylex.keyframes({ from: { opacity: 0, transform: `scale(${motion.popScale})` }, to: { opacity: 1, transform: "none" } });

const s = stylex.create({
  dialog: {
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg,
    maxWidth: "100vw",
    maxHeight: "100dvh",
    // A phone's sheet sits on the bottom edge; elsewhere the dialog is centred.
    width: { default: "100vw", [media.notPhone]: "420px" },
    marginBlock: { default: "auto 0", [media.notPhone]: "auto" },
    "::backdrop": { backgroundColor: color.instrument, backdropFilter: depth.blur, WebkitBackdropFilter: depth.blur },
  },
  box: {
    position: "relative",
    paddingInline: { default: space.s5, [media.notPhone]: space.s6 },
    paddingTop: { default: space.s2, [media.notPhone]: space.s6 },
    paddingBottom: { default: `max(${space.s5}, env(safe-area-inset-bottom))`, [media.notPhone]: space.s6 },
    backgroundColor: color.panel,
    borderRadius: { default: `${shape.radiusSheet} ${shape.radiusSheet} 0 0`, [media.notPhone]: shape.radiusSheet },
    cornerShape: "round",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    boxShadow: depth.pane,
    maxHeight: "92dvh",
    overflowY: "auto",
    animationName: { default: rise, [media.notPhone]: pop },
    animationDuration: motion.sheet,
    animationTimingFunction: { default: motion.easeDrawer, [media.notPhone]: motion.easeOut },
  },
  grab: {
    display: { default: "block", [media.notPhone]: "none" },
    width: "36px",
    height: "5px",
    borderRadius: shape.round,
    backgroundColor: color.rule2,
    marginInline: "auto",
    marginBottom: space.s4,
  },
  x: { position: "absolute", top: { default: space.s4, [media.notPhone]: space.s4 }, right: space.s4, minWidth: "32px", minHeight: "32px", paddingInline: 0, fontSize: t.lg, color: color.fg3 },
  form: { display: "flex", flexDirection: "column", gap: space.s5 },
  head: { display: "flex", alignItems: "center", gap: space.s3, paddingRight: space.s8 },
  tile: {
    flex: "none",
    display: "grid",
    placeItems: "center",
    width: "40px",
    height: "40px",
    borderRadius: shape.radius,
    cornerShape: "round",
    backgroundColor: color.well,
    boxShadow: `inset 0 0 0 1px ${color.edge2}`,
    color: color.fg,
  },
  headText: { display: "flex", flexDirection: "column", gap: space.s0, minWidth: 0 },
  h: { margin: 0, fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lh },
  sub: { margin: 0, fontSize: t.sm, color: color.fg3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  copy: { display: "flex", flexDirection: "column", gap: space.s2 },
  p: { margin: 0, fontSize: t.md, lineHeight: t.lhLede, color: color.fg2, textWrap: "pretty" },
  dim: { color: color.fg3, fontSize: t.sm },
  err: { color: color.danger },
  field: { display: "flex", flexDirection: "column", gap: space.s2 },
  label: { display: "flex", alignItems: "baseline", justifyContent: "space-between", fontSize: t.sm, fontWeight: t.w500, color: color.fg2 },
  note: { fontWeight: t.w400, color: color.fg3 },
  input: { fontSize: t.lg },
  // Equal columns, so the four options line up as one control rather than four buttons.
  track: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", width: "100%" },
  seg: { paddingInline: space.s1, color: color.fg3 },
  segOn: { color: color.fg },
  card: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    padding: space.s3,
    paddingLeft: space.s4,
    borderRadius: shape.radiusLg,
    cornerShape: "round",
    backgroundColor: color.well,
    boxShadow: `inset 0 0 0 1px ${color.edge}`,
  },
  cardText: { display: "flex", flexDirection: "column", gap: space.s0, minWidth: 0 },
  cardTitle: { fontSize: t.md, fontWeight: t.w600, color: color.fg },
  cardBody: { fontSize: t.sm, color: color.fg3, lineHeight: t.lh },
  switchRow: {
    appearance: "none",
    flex: "none",
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minHeight: layout.touch,
    paddingInline: space.s1,
    borderWidth: 0,
    backgroundColor: "transparent",
    color: color.fg2,
    font: "inherit",
    fontSize: t.sm,
    fontWeight: t.w500,
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `${shape.focus} solid ${color.ice}` },
    borderRadius: shape.radius,
  },
  switchText: { whiteSpace: "nowrap" },
  switch: {
    position: "relative",
    width: "40px",
    height: "24px",
    borderRadius: shape.round,
    backgroundColor: color.rule2,
    transitionProperty: "background-color",
    transitionDuration: motion.sheet,
    transitionTimingFunction: motion.easeOut,
  },
  switchOn: { backgroundColor: color.solid },
  thumb: {
    position: "absolute",
    top: "2px",
    left: "2px",
    width: "20px",
    height: "20px",
    borderRadius: shape.round,
    // The panel's own color: white on a light page, near-black on a dark one, so the thumb reads
    // against both the grey "off" track and the solid "on" one.
    backgroundColor: color.panel,
    boxShadow: depth.lift,
    transitionProperty: "transform",
    transitionDuration: motion.sheet,
    transitionTimingFunction: motion.easeOut,
  },
  thumbOn: { transform: "translateX(16px)" },
  foot: { display: "flex", flexDirection: "column", gap: space.s3 },
  wide: { width: "100%", minHeight: layout.touch, fontSize: t.lg },
  fine: { margin: 0, fontSize: t.sm, color: color.fg3, textAlign: "center", lineHeight: t.lh, textWrap: "balance" },
  trap: { position: "absolute", left: "-10000px", width: "1px", height: "1px", opacity: 0 },
});
