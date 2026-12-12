// The home page (ADR 0027): one open box first, then the newest stories, what changed in the
// city's 311 records and what a search finds, on one page that scrolls. The map is one click away
// (Map in the header, explore=1). Whatever is typed (an address, a place, a question) runs through
// the command line exactly as typed (RUN_EVENT), so an address opens its building and a question
// gets its answer; the page adds no routing and never rewrites the words. The examples fill the
// box when picked, to be edited or sent with the button.
import { ReadTag } from "../search/SearchAs";
import { DROP_WELL } from "../search/drop";
import * as stylex from "@stylexjs/stylex";
import { Logo } from "../brand/Logo";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { useGlide } from "@bludhaven/ui";
import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { RUN_EVENT } from "../brief/Brief";
import { NoteText } from "../search/NoteText";
import { clearRecent, RECENT_MAX, recentSlotScript, removeRecent, useRecent, useRecentRead } from "../../lib/recent";
import { ScriptOnce, useRouterState } from "@tanstack/react-router";
import { deLocalizeHref } from "../../paraglide/runtime.js";
import { earlyExampleScript } from "../../lib/earlyTyping";
import { useMoney } from "../money/useMoney";
import { DONATE_PATH, donateTitle } from "../money/config";
import { ContactLink, useContact } from "../shell/Contact";
import { m } from "../../paraglide/messages.js";
import { exampleLabel, exampleOf, type Goal } from "./goals";
import { NOTE_EVENT, NOTE_INLINE } from "../../lib/searchNote";
import { getLocale, INDEXED, localHref, localPath, NATIVE_NAME } from "../../lib/i18n";
import { Working } from "../shell/Searching";
import { useEarlyTyping } from "../../lib/earlyTyping";
import { warmSearch } from "../../lib/warmSearch";
import type { Boot } from "../../lib/boot";
import { FrontStories } from "../stories/Front";
import { LookUp } from "./LookUp";

// Below the fold and drawn from files it fetches itself, so its code loads after the page's.
const Changed = lazy(() => import("./Changed").then((x) => ({ default: x.Changed })));

/** The examples under the box: short ones, so they fit on one line beside "Try". */
const TRY = ["building", "rent", "safe", "compare"];
const PHONE_Q = "(max-width: 899.98px)";

function Clock() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.clock)}>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.5 1.5" />
    </svg>
  );
}

export function Guide({ boot, onExplore, datasets, updated, goals, busy = false }: {
  boot: Pick<Boot, "root" | "datasets">;
  onExplore: () => void; datasets: number; updated?: string; goals: Goal[];
  /** A search sent from the box is on its way: the button says so on the keypress itself. */
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  // Enter on an empty box asks for something to type (QA-107).
  const [nudge, setNudge] = useState(false);
  // What the search made of the words ("32321 isn't a New York City ZIP code."), in the flow under
  // the box so it pushes the page down instead of covering it.
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setSaid((e as CustomEvent<string | null>).detail);
    addEventListener(NOTE_EVENT, on);
    return () => removeEventListener(NOTE_EVENT, on);
  }, []);
  // A phone's box is too narrow for the long placeholder: a short one shows in full.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const q = matchMedia(PHONE_Q);
    const on = () => setPhone(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  const input = useRef<HTMLInputElement>(null);
  // Sent before the page's code ran (Enter, or the button): asked once the words are back in the box.
  const earlySend = useRef(false);
  useEarlyTyping(input, (typed) => {
    setText(typed);
    dispatchEvent(new CustomEvent("bh-type", { detail: typed }));
    if (input.current?.dataset.go) earlySend.current = true;
  });
  const id = useId();
  const reGlide = useGlide("li");
  // An example fills the box, cursor at the end, to be edited or sent with the button: a misplaced
  // tap never runs a search nobody meant to ask.
  const fill = (q: string) => {
    setText(q);
    setNudge(false);
    setSaid(null);
    const el = input.current;
    if (!el) return;
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(q.length, q.length));
  };
  const toBox = () => {
    const el = input.current;
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
  };
  const recent = useRecent();
  const read = useRecentRead();
  const run = () => {
    const q = text.trim();
    if (!q) {
      setNudge(true);
      input.current?.focus();
      return;
    }
    dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }));
  };
  useEffect(() => {
    if (!earlySend.current || !text.trim()) return;
    earlySend.current = false;
    if (input.current) delete input.current.dataset.go;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  // Donations (ADR 0030): in the header once ASK_SUPPORT_URL is set.
  const donate = useMoney().donate;
  const contact = useContact();
  const here = useRouterState({ select: (x) => x.location.pathname });
  const now = getLocale();
  const tries = TRY.flatMap((k) => goals.filter((g) => g.id === k));
  return (
    <section aria-label={m.side_guide_label()} {...stylex.props(s.guide)}>
      <header {...stylex.props(s.head)}>
        <div {...stylex.props(s.headIn)}>
          <a href={localHref("/")} {...stylex.props(s.brand)}>
            <Logo /><span {...stylex.props(s.srOnly)}>{m.search_brand_sr()}</span>
          </a>
          <nav aria-label={m.front_nav()} {...stylex.props(s.nav)}>
            <a href={localHref("/stories")} {...stylex.props(s.navA)}>{m.app_ex_page_stories()}</a>
            <button type="button" onClick={onExplore} {...stylex.props(s.navA, s.navBtn)}>{m.front_nav_map()}</button>
            <a href={localHref("/benefits")} {...stylex.props(s.navA, s.wide)}>{m.side_guide_benefits_k()}</a>
            {INDEXED.filter((l) => l !== now).map((l) => (
              <a key={l} href={localPath(deLocalizeHref(here), l)} hrefLang={l} lang={l} rel="alternate" {...stylex.props(s.navA)}>
                {NATIVE_NAME[l]}
              </a>
            ))}
            {donate ? (
              <a href={localHref(DONATE_PATH)} title={donateTitle()} {...stylex.props(s.navA)}>{m.money_donate()}</a>
            ) : null}
            <ThemeSwitch />
          </nav>
        </div>
      </header>

      <div {...stylex.props(s.wrap, s.body)}>
        <div {...stylex.props(s.intro)}>
          <div {...stylex.props(s.ask)}>
            <p {...stylex.props(s.dateline)}>
              {m.front_dateline({ n: datasets > 20 ? `${Math.floor(datasets / 10) * 10}+` : String(datasets) })}
            </p>
            {/* The page's one heading: what the site does, in words a search result can show. */}
            <h1 {...stylex.props(s.lede)}>{m.front_h1()}</h1>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                run();
              }}
              {...{ [NOTE_INLINE]: "" }}
              {...stylex.props(s.form)}
            >
              <label htmlFor={id} {...stylex.props(s.srOnly)}>
                {m.side_guide_input()}
              </label>
              <div {...{ [DROP_WELL]: "" }} {...stylex.props(s.fieldRow)}>
                <input
                  id={id}
                  ref={input}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setNudge(false);
                    setSaid(null);
                    // The command line shows its address suggestions under this box (QA-149).
                    dispatchEvent(new CustomEvent("bh-type", { detail: e.target.value }));
                  }}
                  onFocus={warmSearch}
                  onBlur={() => setTimeout(() => dispatchEvent(new CustomEvent("bh-type", { detail: "" })), 150)}
                  aria-invalid={nudge || undefined}
                  aria-describedby={nudge ? `${id}-nudge` : undefined}
                  placeholder={phone ? m.front_placeholder_short() : m.side_guide_placeholder()}
                  autoComplete="off"
                  spellCheck={false}
                  {...stylex.props(s.field)}
                />
                <ReadTag text={text} input={input.current} />
                <button type="submit" aria-busy={busy || undefined} {...stylex.props(s.go)}>
                  <span {...stylex.props(s.goText)}>{busy ? m.app_searching() : m.front_go()}</span>
                  {busy ? <Working /> : (
                    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.arrow)}>
                      <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" />
                    </svg>
                  )}
                </button>
              </div>
              {nudge ? (
                <p id={`${id}-nudge`} role="status" {...stylex.props(s.preview)}>
                  {m.side_guide_nudge()}
                </p>
              ) : said ? (
                <p role="status" {...stylex.props(s.preview)}>
                  <NoteText note={said} />
                </p>
              ) : null}
            </form>

            {/* Server only: an example tapped before the page's code has run fills the box all the same,
                and the box keeps it once the code runs (lib/earlyTyping). */}
            {import.meta.env.SSR ? <ScriptOnce>{earlyExampleScript(id)}</ScriptOnce> : null}
            <div role="group" aria-labelledby={`${id}-ex`} {...stylex.props(s.try)}>
              <span id={`${id}-ex`}>{m.front_try()}</span>
              {tries.map((x) => {
                const q = exampleOf(x);
                const said = exampleLabel(x);
                return (
                  <button key={x.id} type="button" data-q={q} onClick={() => fill(q)} aria-label={said} {...stylex.props(s.tryBtn, text === q && s.tryOn)}>
                    {said}
                  </button>
                );
              })}
            </div>

            {/* Hidden while typing: the address choices drop down here (QA-165a). */}
            {!read ? (
              // Before hydration this device's searches are unknown to the server: placeholder rows of the
              // same size, shown and trimmed to the device's count by the inline script before first paint.
              <div id={`${id}-rg`} aria-hidden="true" {...stylex.props(s.set)} style={{ display: "none" }}>
                <div {...stylex.props(s.reHead)}>
                  <p {...stylex.props(s.label)}>{m.side_guide_recent()}</p>
                  <button type="button" tabIndex={-1} {...stylex.props(s.clear)}>
                    {m.side_guide_clear()}
                  </button>
                </div>
                <ul {...stylex.props(s.reList)}>
                  {Array.from({ length: RECENT_MAX }, (_, i) => (
                    <li key={i} {...stylex.props(s.reRow)}>
                      <button type="button" tabIndex={-1} {...stylex.props(s.again)}>
                        <Clock />
                        <span {...stylex.props(s.reText)}>&nbsp;</span>
                      </button>
                      <button type="button" tabIndex={-1} {...stylex.props(s.drop)}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                {/* Server only (the script removes itself), so its text stays out of the browser bundle. */}
                {import.meta.env.SSR ? <ScriptOnce>{recentSlotScript(`${id}-rg`)}</ScriptOnce> : null}
              </div>
            ) : recent.length && !text.trim() ? (
              <div role="group" aria-labelledby={`${id}-re`} {...stylex.props(s.set)}>
                <div {...stylex.props(s.reHead)}>
                  <p id={`${id}-re`} {...stylex.props(s.label)}>
                    {m.side_guide_recent()}
                  </p>
                  <button type="button" onClick={clearRecent} {...stylex.props(s.clear)}>
                    {m.side_guide_clear()}
                  </button>
                </div>
                <ul {...reGlide.on} {...stylex.props(s.reList, reGlide.box)}>
                  {reGlide.layer}
                  {recent.map((q) => (
                    <li key={q} data-glide="" {...stylex.props(s.reRow)}>
                      <button type="button" onClick={() => dispatchEvent(new CustomEvent(RUN_EVENT, { detail: q }))} title={q} {...stylex.props(s.again)}>
                        <Clock />
                        <span {...stylex.props(s.reText)}>{q}</span>
                      </button>
                      <button type="button" onClick={() => removeRecent(q)} aria-label={m.side_guide_remove_q({ q })} title={m.side_guide_remove()} {...stylex.props(s.drop)}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>

          {/* Benefits checkup: a door of its own, not an example question, since it is a different job
              (what help a household can get) and answers stay on the page. */}
          <a href={localHref("/benefits")} {...stylex.props(s.door)}>
            <span {...stylex.props(s.doorTitle)}>{m.front_benefits_h()}</span>
            <span {...stylex.props(s.doorSub)}>{m.side_guide_benefits_sub()}</span>
            <span {...stylex.props(s.doorGo)}>
              {m.front_benefits_go()}
              <span aria-hidden="true">&nbsp;›</span>
            </span>
          </a>
        </div>

        <FrontStories />
        <Suspense fallback={null}>
          <Changed boot={boot} onMap={onExplore} />
        </Suspense>
        <LookUp onSearch={toBox} />

        <footer {...stylex.props(s.foot)}>
          <nav aria-label={m.front_more()} {...stylex.props(s.footNav)}>
            <a href={localHref("/park")} {...stylex.props(s.footA)}>{m.front_foot_park()}</a>
            <a href={localHref("/rent-stabilized")} {...stylex.props(s.footA)}>{m.front_foot_stabilized()}</a>
            <a href={localHref("/priority-streets")} {...stylex.props(s.footA)}>{m.front_foot_streets()}</a>
            <a href={localHref("/catalog")} {...stylex.props(s.footA)}>{m.front_foot_catalog()}</a>
            <a href={localHref("/privacy")} {...stylex.props(s.footA)}>{m.front_foot_privacy()}</a>
            <a href={localHref("/suggest?page=%2F")} {...stylex.props(s.footA)}>{m.front_foot_suggest()}</a>
            {contact ? <ContactLink title={m.contact_for()} {...stylex.props(s.footA)} /> : null}
          </nav>
          <p {...stylex.props(s.footMeta)}>
            {m.side_guide_datasets({ n: datasets > 20 ? `${Math.floor(datasets / 10) * 10}+` : String(datasets) })}
            {" · "}
            {m.side_guide_updated()} {updated ?? m.side_guide_daily()}
          </p>
        </footer>
      </div>
    </section>
  );
}

/** The page's width: twelve columns, at most 80rem (1280 px) wide. */
const PAGE = "80rem";
/** The search box: taller than a row, so it reads as the page's main control. */
const FIELD = `calc(${layout.touch} + ${space.s2})`;

const s = stylex.create({
  guide: {
    gridArea: "guide",
    backgroundColor: color.window,
    // The whole page scrolls in the guide's area; the map waits behind it at no height (Workspace).
    overflowY: "auto",
    minHeight: 0,
  },
  wrap: {
    width: "100%",
    maxWidth: PAGE,
    marginInline: "auto",
    paddingInline: { default: space.s8, [media.phone]: space.s4 },
  },
  head: {
    borderBottomWidth: layout.hairline,
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
  },
  // Full width, so the logo sits where every other page has it (layout.logoInset from the window's edge).
  headIn: {
    paddingInline: layout.logoInset,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    minHeight: layout.cmd,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    color: color.fg,
    borderRadius: shape.radiusSm,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  nav: {
    marginInlineStart: "auto",
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    columnGap: { default: space.s6, [media.phone]: space.s4 },
    rowGap: space.s1,
  },
  navA: {
    font: "inherit",
    fontSize: t.md,
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "none",
    whiteSpace: "nowrap",
    // A finger's height on a touch screen, a line's on a laptop.
    minHeight: { default: layout.touch, [media.hover]: layout.row },
    display: "inline-flex",
    alignItems: "center",
    borderRadius: shape.radiusSm,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
    transitionProperty: "color",
    transitionDuration: motion.fade,
  },
  navBtn: { backgroundColor: "transparent", borderWidth: 0, padding: 0, cursor: "pointer" },
  // Benefits has its own door under the box on a phone, where the header has no room for it.
  wide: { display: { default: "inline-flex", [media.phone]: "none" } },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    borderWidth: 0,
  },
  body: { paddingBottom: space.s8 },
  intro: {
    display: { default: "grid", [media.phone]: "flex" },
    flexDirection: "column",
    gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
    columnGap: space.s8,
    rowGap: space.s4,
    paddingBlock: { default: space.s6, [media.phone]: space.s4 },
  },
  ask: { gridColumn: { default: "1 / 9", [media.narrow]: "1 / 8" }, display: "grid", alignContent: "start", gap: space.s2, minWidth: 0 },
  dateline: { margin: 0, fontSize: t.sm, color: color.fg3 },
  lede: {
    margin: 0,
    marginBottom: space.s1,
    fontSize: t.lg,
    lineHeight: t.lhTight,
    fontWeight: t.w600,
    color: color.fg,
    textWrap: "balance",
  },
  label: {
    display: "block",
    margin: 0,
    padding: 0,
    fontSize: t.xs,
    fontWeight: t.w500,
    color: color.fg3,
    "::first-letter": { textTransform: "uppercase" },
  },
  form: { display: "grid", gap: space.s2 },
  // The box: the text field, the tag naming what it reads (search/SearchAs) and the button, in one well.
  fieldRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    backgroundColor: color.panel,
    borderWidth: layout.hairline,
    borderStyle: "solid",
    borderColor: { default: color.edge2, ":focus-within": color.ice },
    borderRadius: { default: shape.radiusMd, [media.phone]: shape.radius },
    paddingInlineStart: space.s4,
    paddingInlineEnd: { default: space.s2, [media.phone]: space.s1 },
    minHeight: { default: FIELD, [media.phone]: layout.touch },
  },
  field: {
    flex: 1,
    minWidth: 0,
    font: "inherit",
    fontSize: t.touchInput,
    color: color.fg,
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    minHeight: layout.row,
    outline: "none",
    "::placeholder": { color: color.fg3 },
  },
  preview: {
    margin: 0,
    fontSize: t.sm,
    color: color.fg2,
    lineHeight: t.lh,
    display: "flex",
    gap: space.s2,
  },
  go: {
    position: "relative",
    overflow: "hidden",
    flexShrink: 0,
    font: "inherit",
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.onSolid,
    backgroundColor: { default: color.solid, [media.hover]: { default: color.solid, ":hover": color.fg2 } },
    cursor: "pointer",
    borderWidth: 0,
    borderRadius: shape.radius,
    minHeight: layout.row,
    minWidth: layout.row,
    paddingInline: { default: space.s4, [media.phone]: 0 },
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: space.s0,
    scale: { default: null, ":active": motion.pressScale },
    transitionProperty: "background-color, scale",
    transitionDuration: motion.press,
  },
  // A phone's button is the arrow alone; its words stay for a screen reader.
  goText: {
    position: { default: "static", [media.phone]: "absolute" },
    width: { default: "auto", [media.phone]: "1px" },
    height: { default: "auto", [media.phone]: "1px" },
    overflow: { default: "visible", [media.phone]: "hidden" },
    clip: { default: "auto", [media.phone]: "rect(0 0 0 0)" },
    whiteSpace: "nowrap",
  },
  arrow: {
    display: { default: "none", [media.phone]: "block" },
    width: space.s4,
    height: space.s4,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  try: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: space.s4, rowGap: space.s1, fontSize: t.sm, color: color.fg3 },
  tryBtn: {
    font: "inherit",
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    textAlign: "start",
    textDecorationLine: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    // Rows of words a finger can still hit on a phone.
    minHeight: { default: null, [media.noHover]: layout.row },
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  tryOn: { color: color.fg, textDecorationColor: color.fg3 },
  door: {
    gridColumn: { default: "9 / 13", [media.narrow]: "8 / 13" },
    alignSelf: { default: "center", [media.phone]: "stretch" },
    display: "grid",
    gap: space.s1,
    paddingTop: { default: 0, [media.phone]: space.s3 },
    borderTopWidth: { default: 0, [media.phone]: layout.hairline },
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    color: color.fg,
    textDecoration: "none",
    borderRadius: shape.radiusSm,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  doorTitle: { fontSize: t.lg, fontWeight: t.w600, lineHeight: t.lhTight },
  doorSub: { display: { default: "block", [media.phone]: "none" }, fontSize: t.md, color: color.fg2, lineHeight: t.lh },
  doorGo: {
    marginTop: { default: space.s2, [media.phone]: 0 },
    fontWeight: t.w500,
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.ice } },
    transitionProperty: "color",
    transitionDuration: motion.fade,
  },
  set: { margin: 0, marginTop: space.s2, padding: 0, borderWidth: 0, minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.s1 },
  reHead: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s3 },
  clear: {
    font: "inherit",
    fontSize: t.xs,
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  reList: {
    listStyle: "none",
    margin: 0,
    marginInline: `calc(-1 * ${space.s2})`,
    padding: 0,
    display: "grid",
    gap: space.s0,
  },
  reRow: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: "stretch",
    borderRadius: shape.radius,
    position: "relative",
  },
  again: {
    font: "inherit",
    fontSize: t.sm,
    color: color.fg2,
    backgroundColor: "transparent",
    borderWidth: 0,
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    minWidth: 0,
    minHeight: { default: layout.touch, [media.hover]: layout.row },
    paddingInline: space.s2,
    textAlign: "start",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  clock: {
    flexShrink: 0,
    width: "1em",
    height: "1em",
    fill: "none",
    stroke: color.fg3,
    strokeWidth: 1.25,
    strokeLinecap: "square",
  },
  reText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: color.fg },
  drop: {
    font: "inherit",
    fontSize: t.md,
    lineHeight: 1,
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    backgroundColor: "transparent",
    borderWidth: 0,
    minWidth: { default: layout.touch, [media.hover]: layout.row },
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  foot: {
    marginTop: space.s8,
    paddingTop: space.s5,
    borderTopWidth: layout.hairline,
    borderTopStyle: "solid",
    borderTopColor: color.rule,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: `${space.s3} ${space.s6}`,
    fontSize: t.sm,
    color: color.fg3,
  },
  footNav: { display: "flex", flexWrap: "wrap", gap: `${space.s1} ${space.s6}` },
  footA: {
    color: { default: color.fg3, [media.hover]: { default: color.fg3, ":hover": color.fg } },
    textDecoration: "none",
    minHeight: { default: null, [media.noHover]: layout.row },
    display: "inline-flex",
    alignItems: "center",
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
  },
  footMeta: { margin: 0, fontVariantNumeric: "tabular-nums" },
});
