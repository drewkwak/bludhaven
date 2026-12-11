// The first-timer guide (ADR 0027): the city view opens on one open box, not on the analyst's
// workspace. Whatever is typed (an address, a place, a question) runs through the command line
// exactly as typed (RUN_EVENT), so an address opens its building and a question gets its answer;
// the guide adds no routing and never rewrites the words. Under it, whole example questions fill
// the box when picked (nothing is chosen ahead: a picked "kind of question" once wrapped "noise
// complaints" into "is noise complaints a good building to rent in?"). "Explore the data" opens the
// full workspace (explore=1).
import { ReadTag } from "../search/SearchAs";
import { DROP_WELL } from "../search/drop";
import * as stylex from "@stylexjs/stylex";
import { Logo } from "../brand/Logo";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { part, useGlide } from "@bludhaven/ui";
import { useEffect, useId, useRef, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { depth, shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { RUN_EVENT } from "../brief/Brief";
import { NoteText } from "../search/NoteText";
import { clearRecent, RECENT_MAX, recentSlotScript, removeRecent, useRecent, useRecentRead } from "../../lib/recent";
import { ScriptOnce } from "@tanstack/react-router";
import { earlyExampleScript } from "../../lib/earlyTyping";
import { useMoney } from "../money/useMoney";
import { DONATE_PATH, donateTitle } from "../money/config";
import { ContactLink, useContact } from "../shell/Contact";
import { m } from "../../paraglide/messages.js";
import { exampleLabel, exampleOf, type Goal } from "./goals";
import { NOTE_EVENT, NOTE_INLINE } from "../../lib/searchNote";
import { intlLocale, localHref } from "../../lib/i18n";
import { Working } from "../shell/Searching";
import { useEarlyTyping } from "../../lib/earlyTyping";
import { warmSearch } from "../../lib/warmSearch";
import { cardDay, HOME_STORIES, shownStories } from "../stories/list";

function Clock() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(s.clock)}>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.5V8l2.5 1.5" />
    </svg>
  );
}

export function Guide({ onExplore, datasets, updated, goals, busy = false }: {
  onExplore: () => void; datasets: number; updated?: string; goals: Goal[];
  /** A search sent from the box is on its way: the button says so on the keypress itself. */
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  // Enter on an empty box asks for something to type (QA-107).
  const [nudge, setNudge] = useState(false);
  // What the search made of the words ("32321 isn't a New York City ZIP code."), in the flow under
  // the box so it pushes the button down instead of covering it.
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => setSaid((e as CustomEvent<string | null>).detail);
    addEventListener(NOTE_EVENT, on);
    return () => removeEventListener(NOTE_EVENT, on);
  }, []);
  const input = useRef<HTMLInputElement>(null);
  // Sent before the page's code ran (Enter, or "Get the answer"): asked once the words are back in the box.
  const earlySend = useRef(false);
  useEarlyTyping(input, (typed) => {
    setText(typed);
    dispatchEvent(new CustomEvent("bh-type", { detail: typed }));
    if (input.current?.dataset.go) earlySend.current = true;
  });
  const id = useId();
  const exGlide = useGlide();
  const reGlide = useGlide("li");
  const stGlide = useGlide("li");
  const stories = shownStories();
  // An example fills the box, cursor at the end, to be edited or sent with the button: a misplaced
  // tap never runs a search nobody meant to ask. The chip shows as picked, so the tap reads as done.
  const fill = (q: string) => {
    setText(q);
    setNudge(false);
    setSaid(null);
    const el = input.current;
    if (!el) return;
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(q.length, q.length));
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
  // Donations (ADR 0030): a footer cell beside sources and freshness, once ASK_SUPPORT_URL is set.
  const donate = useMoney().donate;
  const contact = useContact();
  return (
    <section aria-label={m.side_guide_label()} {...stylex.props(s.guide)}>
      <header {...stylex.props(s.head)}>
        <div {...stylex.props(s.brand)}>
          <Logo /><span {...stylex.props(s.srOnly)}>{m.search_brand_sr()}</span>
        </div>
        <div {...stylex.props(s.headActs)}>
          <ThemeSwitch />
          <button type="button" onClick={onExplore} {...stylex.props(s.explore)}>
            {m.side_guide_explore()}
          </button>
        </div>
      </header>

      <div {...stylex.props(s.body)}>
        {/* The page's one heading: what the site does, in words a search result can show. */}
        <h1 {...stylex.props(s.lede)}>
          {m.side_guide_lede()}
        </h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            run();
          }}
          {...{ [NOTE_INLINE]: "" }}
          {...stylex.props(s.form)}
        >
          <label htmlFor={id} {...stylex.props(s.label)}>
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
            placeholder={m.side_guide_placeholder()}
            autoComplete="off"
            spellCheck={false}
            {...stylex.props(s.field)}
          />
          <ReadTag text={text} input={input.current} />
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
          <button type="submit" aria-busy={busy || undefined} {...stylex.props(s.go)}>
            {busy ? m.app_searching() : <>{m.side_guide_go()}{" "}
            <span aria-hidden="true" {...stylex.props(s.key)}>
              ↵
            </span></>}
            {busy ? <Working /> : null}
          </button>
        </form>

        {/* Benefits checkup: a door of its own, not an example question, since it is a different job
            (what help a household can get) and answers stay on the page. */}
        <a href={localHref("/benefits")} {...stylex.props(s.door)}>
          <span {...stylex.props(s.doorHead)}>
            <span {...stylex.props(s.label)}>{m.side_guide_benefits_k()}</span>
            <span {...stylex.props(s.doorGo)}>
              {m.side_guide_benefits_go()}
              <span aria-hidden="true">&nbsp;›</span>
            </span>
          </span>
          <span {...stylex.props(s.doorTitle)}>{m.side_guide_benefits()}</span>
          <span {...stylex.props(s.doorSub)}>{m.side_guide_benefits_sub()}</span>
        </a>

        {/* Recent searches and examples scroll in their own box, so the footer (with Donate) always shows. */}
        <div {...stylex.props(s.lists)}>
        {/* The examples first, so a first visit sees them on a laptop screen without scrolling. */}
        {/* Server only: an example tapped before the page's code has run fills the box all the same,
            and the box keeps it once the code runs (lib/earlyTyping). */}
        {import.meta.env.SSR ? <ScriptOnce>{earlyExampleScript(id)}</ScriptOnce> : null}
        <div role="group" aria-labelledby={`${id}-ex`} {...stylex.props(s.set, s.exSet)}>
          <p id={`${id}-ex`} {...stylex.props(s.label)}>
            {m.side_guide_examples()}
          </p>
          <div {...exGlide.on} {...stylex.props(s.goals, s.goalsScroll, exGlide.box)}>
            {exGlide.layer}
            {goals.map((x) => {
              const q = exampleOf(x);
              const said = exampleLabel(x);
              return (
                <button key={x.id} type="button" data-glide="" data-q={q} onClick={() => fill(q)} aria-label={said} {...stylex.props(s.goal, text === q && s.goalOn)}>
                  <span {...stylex.props(s.goalName)}>{x.tab}</span>
                  <span {...stylex.props(s.goalHint)}>{said}</span>
                </button>
              );
            })}
          </div>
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

        {/* The stories, newest first: a picture, the headline and where and when. Their pages are
            served by the Worker outside the router, so a click loads the page (data-reload). */}
        {stories.length ? (
          <section aria-labelledby={`${id}-st`} {...stylex.props(s.set)}>
            <div {...stylex.props(s.reHead)}>
              <h2 id={`${id}-st`} {...stylex.props(s.label)}>{m.side_guide_stories()}</h2>
              <a href={localHref("/stories")} {...stylex.props(s.allStories)}>
                {m.side_guide_stories_all()}
                <span aria-hidden="true">&nbsp;›</span>
              </a>
            </div>
            <ul {...stGlide.on} {...stylex.props(s.reList, stGlide.box)}>
              {stGlide.layer}
              {stories.slice(0, HOME_STORIES).map((st) => (
                <li key={st.path} data-glide="" {...stylex.props(s.reRow)}>
                  <a href={localHref(st.path)} data-reload="" {...stylex.props(s.story)}>
                    <img src={st.thumb} alt="" width={240} height={180} loading="lazy" decoding="async" {...stylex.props(s.thumb)} />
                    <span {...stylex.props(s.storyText)}>
                      <span lang="en" {...stylex.props(s.storyTitle)}>{st.title}</span>
                      <span {...stylex.props(s.storyMeta)}>{st.place ?? m.stories_citywide()} · {cardDay(st, intlLocale())}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        </div>
      </div>

      <dl {...stylex.props(s.meta)}>
        <div {...stylex.props(s.metaCell)}>
          <dt {...stylex.props(s.label)}>{m.side_guide_sources()}</dt>
          <dd {...stylex.props(s.metaV)}>
            {m.side_guide_datasets({ n: datasets > 20 ? `${Math.floor(datasets / 10) * 10}+` : String(datasets) })}
          </dd>
        </div>
        <div {...stylex.props(s.metaCell)}>
          <dt {...stylex.props(s.label)}>{m.side_guide_updated()}</dt>
          <dd {...stylex.props(s.metaV)}>{updated ?? m.side_guide_daily()}</dd>
        </div>
        {contact ? (
          <div {...stylex.props(s.metaCell)}>
            <dt {...stylex.props(s.label)}>{m.contact_label()}</dt>
            <dd {...stylex.props(s.metaV)}><ContactLink title={m.contact_for()} {...stylex.props(s.metaLink)} /></dd>
          </div>
        ) : null}
        {donate ? (
          // A button at the far end, so the row reads as two facts and one action.
          <div {...stylex.props(s.metaCell, s.metaAct)}>
            <dt {...stylex.props(s.srOnly)}>{m.side_guide_support()}</dt>
            <dd {...stylex.props(s.metaV)}><a href={localHref(DONATE_PATH)} title={donateTitle()} {...stylex.props(part.btn, part.raised)}>{m.money_donate()}</a></dd>
          </div>
        ) : null}
      </dl>
    </section>
  );
}

const s = stylex.create({
  guide: {
    gridArea: "guide",
    // On the window, beside the map pane (no pane of its own, so the map reads as the stage).
    backgroundColor: color.window,
    display: "flex",
    flexDirection: "column",
    // On a laptop only the lists scroll and the footer stays in view (s.lists); the pane itself scrolls
    // only on a window too short for the lists' minimum, and on a phone.
    overflowY: "auto",
    minHeight: 0,
  },
  head: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s4,
    // The guide starts one gutter in from the window, so these put the logo at layout.logoInset from
    // the window's edges, where every other page has it.
    minHeight: { default: `calc(${layout.cmd} - 2 * ${shape.gutter})`, [media.phone]: layout.cmd },
    paddingInline: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: space.s4 },
  },
  brand: {
    margin: 0,
    display: "flex",
    alignItems: "center",
    gap: "10px",
    fontSize: t.lg,
    fontWeight: t.w600,
    letterSpacing: "-0.01em",
    color: color.fg,
  },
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
  headActs: { display: "flex", alignItems: "center", gap: space.s2 },
  // The theme switch beside Explore: the same frame, square, the sun or moon alone.
  explore: {
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    cursor: "pointer",
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    paddingInline: space.s3,
    minHeight: "32px",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    transitionProperty: "background-color, color, scale",
    transitionDuration: motion.press,
  },
  // On wider screens the head, the search, recents and the footer stay put and only the
  // example list scrolls; on a phone the panel scrolls as one page.
  body: {
    display: { default: "flex", [media.phone]: "grid" },
    flexDirection: "column",
    // On a laptop the body takes the height between the header and the footer, and its lists scroll
    // inside it (s.lists), so the footer never draws over the examples (QA-352) and never leaves view.
    flex: { default: "1 1 auto", [media.phone]: "none" },
    minHeight: "auto",
    gap: space.s6,
    // Lined up with the logo.
    paddingInline: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: space.s4 },
    paddingBlock: { default: space.s8, [media.phone]: space.s5 },
  },
  lede: {
    margin: 0,
    fontSize: t.xl,
    lineHeight: t.lhTight,
    fontWeight: t.w500,
    letterSpacing: t.trackTitle,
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
  lists: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
    flex: { default: "1 1 auto", [media.phone]: "none" },
    // Never squeezed below about two rows, so the box still reads as a list on a short window.
    minHeight: { default: "128px", [media.phone]: "auto" },
    // Sized by the pane, not by its rows: with size containment the pane's minimum counts only this
    // box.s 128 px, so the lists fill what is left and scroll, and only a very short window scrolls the pane.
    contain: { default: "size", [media.phone]: "none" },
    overflowY: { default: "auto", [media.phone]: "visible" },
    overscrollBehavior: "contain",
    // Room for the rows' highlight, which reaches 8 px past the text on each side.
    marginInline: "-8px",
    paddingInline: "8px",
  },
  set: { margin: 0, padding: 0, borderWidth: 0, minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.s2 },
  exSet: {
    gridTemplateRows: "auto auto",
  },
  goalsScroll: {
    alignContent: "start",
  },
  goals: { display: "grid", gap: "2px", marginInline: "-8px" },
  goal: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "auto 1fr",
    width: "100%",
    font: "inherit",
    textAlign: "start",
    color: "inherit",
    borderWidth: 0,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    alignItems: "center",
    columnGap: space.s3,
    cursor: "pointer",
    // A mouse needs less than a finger: the shorter rows let a laptop show every example.
    minHeight: { default: layout.touch, [media.hover]: layout.row },
    paddingInline: "8px",
    borderRadius: shape.radius,
    // The list's sliding highlight (useGlide) marks the row under the pointer.
    backgroundColor: "transparent",
  },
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
    marginInline: "-8px",
    padding: 0,
    display: "grid",
    gap: "2px",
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
    minHeight: layout.touch,
    paddingInline: "8px",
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
    minWidth: layout.touch,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  goalOn: { backgroundColor: color.select, boxShadow: depth.lift },
  goalName: { fontSize: t.md, fontWeight: t.w500, color: color.fg, whiteSpace: "nowrap" },
  goalHint: {
    fontSize: t.sm,
    color: color.fg3,
    textAlign: "start",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  form: { display: "grid", gap: space.s2 },
  // The box: the text field, then the tag naming what it reads (search/SearchAs), in one bordered well.
  fieldRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    backgroundColor: color.well,
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: { default: color.edge2, ":focus-within": color.ice },
    borderRadius: shape.radiusMd,
    paddingInlineStart: space.s3,
    paddingInlineEnd: space.s2,
    minHeight: layout.touch,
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
    minHeight: layout.touch,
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
    font: "inherit",
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.onSolid,
    backgroundColor: { default: color.solid, [media.hover]: { default: color.solid, ":hover": color.fg2 } },
    cursor: "pointer",
    borderWidth: 0,
    borderRadius: shape.round, cornerShape: "round",
    minHeight: layout.touch,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: space.s2,
    outline: { default: null, ":focus-visible": `2px solid ${color.ice}` },
    outlineOffset: "2px",
    scale: { default: null, ":active": motion.pressScale },
    transitionProperty: "background-color, scale",
    transitionDuration: motion.press,
  },
  // The Enter key's mark means nothing on a touch screen, which has no such key on the button's side.
  key: { fontSize: t.sm, opacity: 0.6, display: { default: "inline", [media.noHover]: "none" } },
  door: {
    display: "grid",
    gap: space.s1,
    paddingBlock: space.s3,
    paddingInline: space.s4,
    color: "inherit",
    textDecoration: "none",
    backgroundColor: { default: color.panel, [media.hover]: { default: color.panel, ":hover": color.raise } },
    borderRadius: shape.radiusMd, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: { default: color.edge, [media.hover]: { default: color.edge, ":hover": color.edge2 } },
    boxShadow: depth.pane,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    transitionProperty: "background-color, border-color, scale",
    transitionDuration: motion.press,
  },
  doorHead: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s3 },
  doorGo: { fontSize: t.sm, fontWeight: t.w600, color: color.fg, whiteSpace: "nowrap" },
  doorTitle: { fontSize: t.lg, fontWeight: t.w500, color: color.fg, lineHeight: t.lhTight },
  doorSub: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  allStories: {
    fontSize: t.xs,
    fontWeight: t.w500,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    textDecoration: "none",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  // A story row: its picture, then the headline and where and when, the whole row one link.
  story: {
    display: "grid",
    gridTemplateColumns: { default: "76px minmax(0, 1fr)", [media.phone]: "64px minmax(0, 1fr)" },
    alignItems: "center",
    columnGap: space.s3,
    padding: "8px",
    color: "inherit",
    textDecoration: "none",
    borderRadius: shape.radius,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  thumb: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "4 / 3",
    objectFit: "cover",
    borderRadius: shape.radiusSm,
    backgroundColor: color.well,
  },
  storyText: { display: "grid", gap: "2px", minWidth: 0 },
  storyTitle: { fontSize: t.md, fontWeight: t.w500, color: color.fg, lineHeight: t.lhTight, textWrap: "pretty" },
  storyMeta: { fontSize: t.sm, color: color.fg3 },
  meta: {
    margin: 0,
    marginTop: "auto",
    // Two facts on the left and the Donate button at the right edge, centred on the same line.
    display: "flex",
    alignItems: "center",
    columnGap: space.s6,
    paddingBlock: space.s4,
    paddingInline: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: space.s4 },
  },
  metaAct: { marginInlineStart: "auto" },
  metaCell: {
    display: "grid",
    gap: "2px",
  },
  metaV: { margin: 0, fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  metaLink: { color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } } },
});
