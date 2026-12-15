// The benefits checkup's share card: the poster's blue field with the promise in white at left, and
// the checkup's own program list peeking in from the right edge, so the card shows what the page does
// (a list of city programs, each with a way to apply) instead of the city map every other card shows.
// The words come from the page's own messages, one card per language (scripts/benefits.ts).
import { alpha, C, el, FONT, HEIGHT, linesFor, logo, WIDTH, type Node } from "./render";

export interface BenefitsCopy {
  kicker: string;
  title: string;
  sub: string;
  /** The checkup's first tabs: "All 21", "Food", "Health", "Money". */
  tabs: string[];
  /** Programs shown in the list, as the checkup names and describes them. */
  rows: { name: string; what: string }[];
  apply: string;
}

/** The list pane: the light surface of the app's light theme, ink and muted text, hairline rules. */
const PANE = { x: 640, y: 58, w: 640, bg: "#f7f9fb", ink: "#14202c", mute: "#5b6b7b", rule: "#e3e9ef" };

const WORDS_W = 530;

/** The title as large as fits two lines; a Chinese character runs about a full em. */
export function benefitsTitleSize(title: string) {
  const cjk = /[\u3000-\u9fff]/.test(title);
  // Solid Chinese characters weigh more than Latin letters at one size, so they start a step down.
  return (cjk ? [68, 60] : [76, 68, 60]).find((s) => linesFor(title, s, WORDS_W, cjk ? 1 : 0.46) <= 2) ?? 54;
}

export function benefitsTree(c: BenefitsCopy): Node {
  const size = benefitsTitleSize(c.title);
  const root = {
    width: WIDTH,
    height: HEIGHT,
    display: "flex",
    position: "relative",
    backgroundColor: C.field,
    fontFamily: FONT,
    color: C.white,
  };
  return el("div", root, [
    el("div", { position: "absolute", left: 60, top: 58, width: WORDS_W, display: "flex", flexDirection: "column" }, [
      logo(46),
      el("div", { marginTop: 40, fontSize: 24, fontWeight: 600, color: C.land }, c.kicker),
      el(
        "div",
        { marginTop: 8, fontSize: size, fontWeight: 600, letterSpacing: -size * 0.033, lineHeight: 1.06 },
        c.title,
      ),
      el("div", { marginTop: 24, fontSize: 28, lineHeight: 1.3, color: alpha(C.white, 0.86) }, c.sub),
    ]),
    pane(c),
  ]);
}

/** The checkup's list, running off the right and bottom edges: a glimpse of a longer list. */
function pane(c: BenefitsCopy): Node {
  const p = PANE;
  const box = {
    position: "absolute",
    left: p.x,
    top: p.y,
    width: p.w,
    height: HEIGHT,
    borderRadius: 30,
    backgroundColor: p.bg,
    display: "flex",
    flexDirection: "column",
    color: p.ink,
    padding: "24px 116px 24px 36px",
  };
  const tab = (t: string, i: number) =>
    el(
      "div",
      i === 0
        ? { color: C.white, backgroundColor: p.ink, borderRadius: 20, padding: "6px 16px", fontWeight: 600 }
        : { padding: "6px 12px" },
      t,
    );
  const row = (r: BenefitsCopy["rows"][number]) =>
    el("div", { display: "flex", alignItems: "center", height: 76, borderTop: `1.5px solid ${p.rule}` }, [
      el(
        "div",
        { display: "flex", flexDirection: "column", flexGrow: 1, flexShrink: 1, minWidth: 0, marginRight: 16 },
        [
          el("div", { fontSize: 26, fontWeight: 600, lineHeight: 1.2 }, r.name),
          el("div", { display: "block", lineClamp: 1, fontSize: 21, color: p.mute, lineHeight: 1.3 }, r.what),
        ],
      ),
      el(
        "div",
        {
          fontSize: 19,
          fontWeight: 600,
          color: C.field,
          border: `2px solid ${alpha(C.field, 0.35)}`,
          borderRadius: 18,
          padding: "5px 16px",
        },
        c.apply,
      ),
    ]);
  return el("div", box, [
    el(
      "div",
      { display: "flex", gap: 10, fontSize: 21, fontWeight: 500, color: p.mute, paddingBottom: 18 },
      c.tabs.map(tab),
    ),
    ...c.rows.map(row),
  ]);
}
