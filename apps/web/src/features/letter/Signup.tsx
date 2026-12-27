// The weekly letter's signup on /stories: one email field and a button under the page's heading.
// Shown only where mail is on (Money.mail). Posts to the shared list (features/mail); confirming
// lands back on /stories?mail=letter, which this then says.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { part } from "@bludhaven/ui";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { getLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";
import { MAIL_PATH, mailReplyOf, type MailReply } from "../mail/shape";

type State = "open" | "busy" | "sent" | "done";

const reasonText = (r: MailReply): string => {
  if (r.ok) return m.letter_sent();
  if (r.reason === "email") return m.letter_bad_email();
  if (r.reason === "domain") return m.mail_no_domain();
  if (r.reason === "disposable") return m.letter_disposable();
  if (r.reason === "limit") return m.letter_limit();
  return m.letter_off();
};

export function LetterSignup() {
  const [state, setState] = useState<State>("open");
  const [note, setNote] = useState("");
  const opened = useRef(Date.now());
  const trap = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("mail") === "letter") setState("done");
  }, []);

  if (state === "sent" || state === "done")
    return (
      <p role="status" {...stylex.props(s.said)}>
        {state === "done" ? m.letter_done() : m.letter_sent()}
      </p>
    );

  async function submit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const email = new FormData(ev.currentTarget).get("email");
    setState("busy");
    const r = await fetch(MAIL_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: typeof email === "string" ? email : "",
        list: "letter",
        topic: "",
        lang: getLocale(),
        page: location.pathname,
        website: trap.current?.value ?? "",
        ms: Date.now() - opened.current,
      }),
    })
      .then((x) => x.json())
      .then(mailReplyOf)
      .catch((): MailReply => ({ ok: false, reason: "off" }));
    if (r.ok) setState("sent");
    else {
      setState("open");
      setNote(reasonText(r));
    }
  }

  return (
    <div {...stylex.props(s.wrap)}>
      <form onSubmit={(ev) => void submit(ev)} noValidate {...stylex.props(s.row)}>
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder={m.letter_field()}
          aria-label={m.letter_field()}
          {...stylex.props(part.input, s.field)}
        />
        <span aria-hidden="true" {...stylex.props(s.trap)}>
          <input ref={trap} name="website" tabIndex={-1} autoComplete="off" />
        </span>
        <button type="submit" disabled={state === "busy"} {...stylex.props(part.btn, part.solid, s.go)}>
          {m.letter_button()}
        </button>
      </form>
      <p aria-live="polite" {...stylex.props(s.fine)}>
        {note || [m.letter_line(), getLocale() === "en" ? "" : m.letter_in_english()].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}

const s = stylex.create({
  wrap: { display: "flex", flexDirection: "column", gap: "6px", marginTop: "8px", maxWidth: "460px" },
  row: { display: "flex", gap: "8px", margin: 0 },
  field: { flexGrow: 1, minWidth: 0 },
  go: { flexShrink: 0, minHeight: { default: "36px", [media.noHover]: "44px" } },
  fine: { margin: 0, fontSize: t.xs, color: color.fg3 },
  said: { margin: "8px 0 0", fontSize: t.sm, color: color.fg2 },
  trap: { position: "absolute", left: "-9999px", width: "1px", height: "1px", overflow: "hidden" },
});
