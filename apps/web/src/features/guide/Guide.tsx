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
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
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
import { exampleLabel, exampleOf, goalShort, type Goal } from "./goals";
import { NOTE_EVENT, NOTE_INLINE } from "../../lib/searchNote";
import { localHref } from "../../lib/i18n";
import { Working } from "../shell/Searching";
import { useEarlyTyping } from "../../lib/earlyTyping";
import { warmSearch } from "../../lib/warmSearch";
import { Lead } from "./Lead";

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
  const reGlide = useGlide("li");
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
  // What the box can look up, from the goals Ask answers: each fills the box with its example.
  const look = (phone: boolean) => (
    <nav aria-label={m.side_guide_look()} {...stylex.props(phone ? s.lookPhone : s.look)}>
      {goals.filter((x) => x.id !== "any").map((x) => {
        const q = exampleOf(x);
        return (
          <button key={x.id} type="button" data-q={q} onClick={() => fill(q)} title={exampleLabel(x)} aria-label={`${x.tab}: ${exampleLabel(x)}`} {...stylex.props(s.lookItem, text === q && s.lookOn)}>
            <span {...stylex.props(s.lookName)}>{x.tab}</span>
            <span {...stylex.props(s.lookWhat)}>{goalShort(x)}</span>
          </button>
        );
      })}
    </nav>
  );
  return (
    // One "Start here" region around the three grid parts; display: contents lets each sit in its
    // own area of the workspace grid.
    <section aria-label={m.side_guide_label()} {...stylex.props(s.whole)}>
      <header {...stylex.props(s.head)}>
        <div {...stylex.props(s.brand)}>
          <Logo /><span {...stylex.props(s.srOnly)}>{m.search_brand_sr()}</span>
        </div>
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
            placeholder={m.side_guide_placeholder()}
            // A search box, so a phone offers no contact AutoFill bar over the keyboard for "address".
            type="search"
            name="q"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            {...stylex.props(s.field)}
          />
          <ReadTag text={text} input={input.current} />
          <button type="submit" aria-busy={busy || undefined} {...stylex.props(s.go)}>
            {busy ? m.app_searching() : <>{m.side_guide_go()}{" "}
            <span aria-hidden="true" {...stylex.props(s.key)}>
              ↵
            </span></>}
            {busy ? <Working /> : null}
          </button>
          </div>
        </form>
        <div {...stylex.props(s.headActs)}>
          <ThemeSwitch />
          <button type="button" onClick={onExplore} {...stylex.props(s.explore)}>
            {m.side_guide_explore()}
          </button>
        </div>
      </header>

      {/* Under the box: what the search made of the words, or else what it can look up. */}
      <div {...stylex.props(s.under)}>
        {nudge ? (
          <p id={`${id}-nudge`} role="status" {...stylex.props(s.preview)}>
            {m.side_guide_nudge()}
          </p>
        ) : said ? (
          <p role="status" {...stylex.props(s.preview)}>
            <NoteText note={said} />
          </p>
        ) : look(false)}
      </div>

      <div {...stylex.props(s.guide)}>
      {import.meta.env.SSR ? <ScriptOnce>{earlyExampleScript(id)}</ScriptOnce> : null}
      <div {...stylex.props(s.body)}>
        {/* The page's one heading: what the site does, in words a search result can show. */}
        <h1 id={`${id}-h1`} {...stylex.props(s.lede)}>
          {m.side_guide_lede()}
        </h1>
        {look(true)}

        {/* Benefits checkup: a door of its own, since it is a different job (what help a household
            can get) and answers stay on the page. A ruled row, not a card. */}
        <a href={localHref("/benefits")} {...stylex.props(s.door)}>
          <span {...stylex.props(s.doorK)}>{m.side_guide_benefits_k()}</span>
          <span {...stylex.props(s.doorText)}>
            <span {...stylex.props(s.doorTitle)}>{m.side_guide_benefits()}</span>
            <span {...stylex.props(s.doorSub)}>{m.side_guide_benefits_sub()}</span>
          </span>
          <span {...stylex.props(s.doorGo)}>
            {m.side_guide_benefits_go()}
            <span aria-hidden="true">&nbsp;›</span>
          </span>
        </a>

        <Lead />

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
      </div>
    </section>
  );
}

const s = stylex.create({
  // The cover column: on the window beside the map, scrolling on its own on a laptop, so the map
  // stays put; on a phone the page scrolls as one.
  whole: { display: "contents" },
  guide: {
    gridArea: "guide",
    backgroundColor: color.window,
    display: "flex",
    flexDirection: "column",
    overflowY: "auto",
    overscrollBehavior: "contain",
    minHeight: 0,
  },
  // The top bar: the logo, then the search box filling the width up to the buttons (no gap after
  // the logo). On a phone the box takes a row of its own under the logo and the buttons.
  head: {
    gridArea: "head",
    display: "flex",
    flexWrap: { default: "nowrap", [media.phone]: "wrap" },
    alignItems: "center",
    columnGap: space.s4,
    rowGap: space.s2,
    minHeight: layout.cmd,
    paddingInlineStart: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: space.s4 },
    paddingInlineEnd: { default: 0, [media.phone]: space.s4 },
    paddingBlockStart: 0,
    paddingBlockEnd: { default: 0, [media.phone]: space.s2 },
  },
  brand: {
    margin: 0,
    // On a phone the logo's row is the top bar's height, so the logo sits where every page has it.
    minHeight: { default: "auto", [media.phone]: layout.cmd },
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
    display: "flex",
    flexDirection: "column",
    flex: "1 0 auto",
    gap: { default: space.s6, [media.phone]: space.s5 },
    // Lined up with the logo.
    paddingInline: { default: `calc(${layout.logoInset} - ${shape.gutter})`, [media.phone]: space.s4 },
    paddingBlock: { default: space.s6, [media.phone]: space.s4 },
  },
  lede: {
    margin: 0,
    // On a phone the line under the search box is small, so the story and its picture lead.
    order: { default: 0, [media.phone]: -3 },
    fontSize: { default: t.xl, [media.phone]: t.lg },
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
  set: { margin: 0, padding: 0, borderWidth: 0, minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.s2 },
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
  form: { flex: { default: "1 1 auto", [media.phone]: "1 1 100%" }, order: { default: 0, [media.phone]: 3 }, minWidth: 0 },
  // What the box can look up: one row under the bar on a laptop, each with what it covers; on a
  // phone a wrapped row of names in the column, under the heading.
  under: { gridArea: "look", display: { default: "block", [media.phone]: "none" }, minWidth: 0, paddingInline: `calc(${layout.logoInset} - ${shape.gutter})`, paddingBottom: space.s2 },
  look: {
    display: "grid",
    gridAutoFlow: "column",
    gridAutoColumns: "minmax(0, 1fr)",
    columnGap: space.s2,
    marginInline: "-8px",
  },
  lookPhone: {
    display: { default: "none", [media.phone]: "flex" },
    order: -2,
    flexWrap: "wrap",
    gap: `${space.s1} ${space.s2}`,
    marginInline: "-8px",
  },
  lookItem: {
    display: "grid",
    alignContent: "start",
    gap: "2px",
    minWidth: 0,
    font: "inherit",
    textAlign: "start",
    color: "inherit",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    borderWidth: 0,
    borderRadius: shape.radius,
    paddingBlock: space.s1,
    paddingInline: "8px",
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    transitionProperty: "background-color, scale",
    transitionDuration: motion.press,
  },
  lookOn: { backgroundColor: color.select },
  lookName: {
    fontSize: t.md,
    fontWeight: { default: t.w600, [media.phone]: t.w500 },
    color: color.fg,
    whiteSpace: "nowrap",
    textDecorationLine: { default: "none", [media.phone]: "underline" },
    textDecorationColor: color.rule2,
    textUnderlineOffset: "0.25em",
  },
  // On a wide screen each name says what it covers; narrower, the names alone (the example shows on hover).
  lookWhat: {
    display: { default: "none", [media.wide]: "block", [media.phone]: "none" },
    fontSize: t.sm,
    color: color.fg3,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "clip",
  },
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
    paddingInlineEnd: space.s1,
    minHeight: layout.touch,
  },
  field: {
    flex: 1,
    minWidth: 0,
    // A search field drawn like the text field it was: no rounded native look, no native clear button.
    appearance: "none",
    "::-webkit-search-cancel-button": { appearance: "none" },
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
    flexShrink: 0,
    font: "inherit",
    fontSize: t.md,
    fontWeight: t.w600,
    color: color.onSolid,
    backgroundColor: { default: color.solid, [media.hover]: { default: color.solid, ":hover": color.fg2 } },
    cursor: "pointer",
    borderWidth: 0,
    borderRadius: shape.radius,
    minHeight: layout.row,
    paddingInline: space.s3,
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
  // A ruled row, not a card: what Benefits is, then the way in.
  door: {
    display: "grid",
    gridTemplateColumns: { default: "auto minmax(0, 1fr) auto", [media.phone]: "minmax(0, 1fr) auto" },
    alignItems: "baseline",
    columnGap: space.s4,
    paddingBlock: space.s3,
    color: "inherit",
    textDecoration: "none",
    borderTopWidth: layout.hairline,
    borderBottomWidth: layout.hairline,
    borderInlineWidth: 0,
    borderStyle: "solid",
    borderColor: color.rule2,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  doorK: { display: { default: "block", [media.phone]: "none" }, fontSize: t.lg, fontWeight: t.w600, color: color.fg },
  doorText: { display: "grid", gap: "2px", minWidth: 0 },
  doorGo: { fontSize: t.sm, fontWeight: t.w600, color: color.fg, whiteSpace: "nowrap" },
  doorTitle: { fontSize: { default: t.md, [media.phone]: t.lg }, fontWeight: { default: t.w500, [media.phone]: t.w600 }, color: color.fg, lineHeight: t.lhTight },
  doorSub: { fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  meta: {
    margin: 0,
    marginTop: "auto",
    flexShrink: 0,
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
