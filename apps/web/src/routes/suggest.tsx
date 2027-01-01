// /suggest: a visitor tells us what to add, fix or change. ?kind= picks the kind and ?page= names
// the page it is about (a record's "Report an error" link sets both). Kept in the private inbox
// (features/suggest).
import { part } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { Logo } from "../features/brand/Logo";
import { seoHead, siteOf } from "../features/seo/head";
import { ContactLink, useContact } from "../features/shell/Contact";
import { ThemeSwitch } from "../features/shell/ThemeSwitch";
import { isKind, KINDS, replyOf, SUGGEST_PATH, type Kind, type Reply } from "../features/suggest/shape";
import { getLocale, localHref } from "../lib/i18n";
import { m } from "../paraglide/messages.js";

interface Search {
  kind?: Kind;
  page?: string;
}

export const Route = createFileRoute("/suggest")({
  validateSearch: (raw: Record<string, unknown>): Search => ({
    ...(isKind(raw.kind) ? { kind: raw.kind } : {}),
    ...(typeof raw.page === "string" && /^\/(?!\/)/.test(raw.page) ? { page: raw.page.slice(0, 300) } : {}),
  }),
  head: ({ matches }) =>
    seoHead(siteOf(matches), { title: m.suggest_title(), description: m.suggest_desc(), path: "/suggest" }),
  component: Suggest,
});

const KIND_LABEL: Record<Kind, () => string> = {
  idea: m.suggest_kind_idea,
  problem: m.suggest_kind_problem,
  correction: m.suggest_kind_correction,
};
const ERROR: Record<Exclude<Reply, { ok: true }>["reason"], () => string> = {
  short: m.suggest_err_short,
  long: m.suggest_err_long,
  limit: m.suggest_err_limit,
  off: m.suggest_err_off,
};

type State = { k: "edit" } | { k: "sending" } | { k: "failed"; reason: keyof typeof ERROR };

const post = async (body: Record<string, unknown>): Promise<Reply> =>
  replyOf(
    await fetch(SUGGEST_PATH, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
      .then((res): Promise<unknown> => res.json())
      .catch(() => null),
  );

function Suggest() {
  const { kind = "idea", page } = Route.useSearch();
  const [sent, setSent] = useState(false);
  const contact = useContact();
  return (
    <div data-scroll="page" {...stylex.props(part.docPage)}>
      <header {...stylex.props(s.top, part.docTop)}>
        <a href={localHref("/")} {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <span {...stylex.props(s.crumb)}>{m.suggest_title()}</span>
        <ThemeSwitch corner />
      </header>
      <main {...stylex.props(part.doc, s.main)}>
        <h1 {...stylex.props(s.h1)}>{m.suggest_h1()}</h1>
        <p {...stylex.props(s.lede)}>{m.suggest_lede()}</p>
        {contact ? (
          <p {...stylex.props(s.biz)}>
            {m.suggest_business()} <ContactLink {...stylex.props(s.link)} />
          </p>
        ) : null}
        {sent ? (
          <div role="status" {...stylex.props(s.form)}>
            <p {...stylex.props(s.done)}>{m.suggest_sent()}</p>
            <button type="button" onClick={() => setSent(false)} {...stylex.props(part.btn, part.raised, s.self)}>
              {m.suggest_again()}
            </button>
          </div>
        ) : (
          <SuggestForm start={kind} from={page} onSent={() => setSent(true)} />
        )}
      </main>
    </div>
  );
}

function SuggestForm({ start, from, onSent }: { start: Kind; from?: string; onSent: () => void }) {
  const [kind, setKind] = useState<Kind>(start);
  const [state, setState] = useState<State>({ k: "edit" });
  const opened = useRef(Date.now());

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ k: "sending" });
    const r = await post({
      kind,
      text: f.get("text"),
      contact: f.get("contact"),
      website: f.get("website"),
      page: from ?? "",
      lang: getLocale(),
      ms: Date.now() - opened.current,
    });
    if (r.ok) onSent();
    else setState({ k: "failed", reason: r.reason });
  }

  return (
    <form onSubmit={(e) => void send(e)} {...stylex.props(s.form)}>
      <div role="radiogroup" aria-label={m.suggest_kind()} {...stylex.props(s.kinds)}>
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === kind}
            onClick={() => setKind(k)}
            {...stylex.props(part.btn, k === kind ? part.solid : part.raised)}
          >
            {KIND_LABEL[k]()}
          </button>
        ))}
      </div>
      {from ? <p {...stylex.props(s.from)}>{m.suggest_from({ page: from })}</p> : null}
      <label {...stylex.props(s.label)}>
        {m.suggest_text()}
        <textarea name="text" required minLength={3} maxLength={2000} rows={6} {...stylex.props(part.input, s.area)} />
      </label>
      <label {...stylex.props(s.label)}>
        {m.suggest_contact()}
        <input name="contact" type="text" autoComplete="email" maxLength={200} {...stylex.props(part.input)} />
      </label>
      {/* People never see this field; a bot fills it in. */}
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" {...stylex.props(s.trap)} />
      {state.k === "failed" ? (
        <p role="alert" {...stylex.props(s.err)}>
          {ERROR[state.reason]()}
        </p>
      ) : null}
      <button type="submit" disabled={state.k === "sending"} {...stylex.props(part.btn, part.solid, s.self)}>
        {state.k === "sending" ? m.suggest_sending() : m.suggest_send()}
      </button>
      <p {...stylex.props(s.from)}>{m.suggest_private()}</p>
    </form>
  );
}

const s = stylex.create({
  top: { height: layout.cmd, display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px" },
  brand: { display: "flex", alignItems: "center", color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "680px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 6px" },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 8px" },
  biz: { color: color.fg3, fontSize: t.sm, marginBlock: "0 24px" },
  link: { color: color.fg, overflowWrap: "anywhere" },
  form: { display: "flex", flexDirection: "column", gap: "16px" },
  kinds: { display: "flex", flexWrap: "wrap", gap: "8px" },
  label: { display: "flex", flexDirection: "column", gap: "6px", fontSize: t.sm, color: color.fg2 },
  area: { paddingBlock: "10px", resize: "vertical", lineHeight: t.lhLede },
  from: { margin: 0, fontSize: t.sm, color: color.fg3, overflowWrap: "anywhere" },
  err: { margin: 0, fontSize: t.sm, color: color.fg },
  done: { margin: 0, fontSize: t.lg, color: color.fg },
  self: { alignSelf: "flex-start" },
  trap: { position: "absolute", left: "-10000px", width: "1px", height: "1px", opacity: 0 },
});
