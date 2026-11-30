// The panel beside the street cleaning map (ADR 0033): find the spot (the phone's location, an
// address or a corner like "1st Ave & E 17th St"), then the blocks nearest the map's center with
// both sides of each and how long a car can stay. Picking a side lights its curb on the map and
// opens its answer there. The search box's question ("is my car ok near Stuyvesant Town") arrives
// as `q` and is looked up once.
import { useEffect, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import type { AspSide } from "@bludhaven/schema/asp";
import {
  aspVerdict,
  bothSides,
  blocksNear,
  clock,
  dayWord,
  rulesText,
  sideWord,
  streetName,
  type NyTime,
} from "../../lib/asp";
import { curbState } from "../../lib/curbs";
import { parkPlace } from "../../lib/parkPlace";
import type { Boot } from "../../lib/boot";
import { findSpot, type Spot } from "./load";
import { useNyNow } from "./now";
import { CurbAnswer } from "./Curbs";
import { pickCurb, useCurbView } from "./store";

const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

export default function ParkPanel({
  boot,
  q,
  at,
  onGo,
}: {
  boot: Boot;
  /** The question typed in the search box, if any. */
  q?: string;
  /** The map's center, once it's close enough to show curbs. */
  at?: [number, number];
  onGo: (lon: number, lat: number) => void;
}) {
  const v = useCurbView();
  const now = useNyNow();
  const first = q
    ? (parkPlace(q) ?? (/^\s*(alternate|street|asp|parking|park|is|can|where|my|the)\b/i.test(q) ? "" : q))
    : "";
  const [text, setText] = useState(first);
  const [note, setNote] = useState<string | null>(null);
  const [which, setWhich] = useState<Spot[]>([]);
  const [busy, setBusy] = useState(false);
  const go = (s: Spot) => {
    setWhich([]);
    setNote(`Near ${s.label}`);
    onGo(s.lon, s.lat);
  };
  const find = async (raw: string) => {
    const typed = raw.trim();
    if (!typed) return;
    setBusy(true);
    setNote(null);
    setWhich([]);
    const f = await findSpot(boot, typed);
    setBusy(false);
    if ("spot" in f) return go(f.spot);
    if ("which" in f) {
      setWhich(f.which);
      return setNote(`There's a ${typed} in more than one borough. Which one?`);
    }
    if ("street" in f)
      return setNote(`Which part of ${typed}? Add the cross street, like "${typed} & E 17th St", or a house number.`);
    setNote(`${typed} wasn't found. Try a corner, like "1st Ave & E 17th St", or a house number and street.`);
  };
  // The place in the question typed in the search box, looked up once.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !first) return;
    asked.current = true;
    void find(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);
  const blocks = at && !v.far ? blocksNear(v.sides, at[0], at[1], 250, 4) : [];
  const sideOf = (order: string, rules: AspSide[6]) => v.sides.find((sd) => sd[0] === order && sd[6] === rules) ?? null;
  return (
    <section aria-label="Is my car OK here?" {...stylex.props(p.panel)}>
      {v.picked ? (
        // On a phone the card over the short map stops at the verdict; the whole answer is here.
        <div {...stylex.props(p.phoneOnly)}>
          <CurbAnswer side={v.picked} now={now} full />
        </div>
      ) : null}
      <h2 {...stylex.props(p.h2)}>Is my car OK here?</h2>
      <p {...stylex.props(p.lede)}>
        Street cleaning on every curb with a sign, for right now. Find where you parked, then tap your side of the
        street.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void find(text);
        }}
        // On a phone the search box at the top takes the corner or address.
        {...stylex.props(p.form, p.deskOnly)}
      >
        <label htmlFor="park-q" {...stylex.props(p.label)}>
          Corner or address
        </label>
        <div {...stylex.props(p.row)}>
          <input
            id="park-q"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="1st Ave & E 17th St"
            autoComplete="off"
            enterKeyHint="search"
            {...stylex.props(p.input)}
          />
          <button type="submit" disabled={busy || !text.trim()} {...stylex.props(p.button)}>
            {busy ? "Finding…" : "Find"}
          </button>
        </div>
      </form>
      {note ? (
        <p role="status" {...stylex.props(p.note)}>
          {note}
        </p>
      ) : null}
      {which.length ? (
        <div {...stylex.props(p.which)}>
          {which.map((s) => (
            <button key={s.label} type="button" onClick={() => go(s)} {...stylex.props(p.button)}>
              {s.label}
            </button>
          ))}
        </div>
      ) : null}
      {!at || v.far ? (
        <p {...stylex.props(p.note)}>Zoom the map in to a street, or use your location in the map's corner.</p>
      ) : v.loading ? null : !blocks.length ? (
        <p {...stylex.props(p.note)}>No street cleaning signs on record near the middle of the map.</p>
      ) : (
        <div {...stylex.props(p.blocks)}>
          <h3 {...stylex.props(p.h3)}>Near the middle of the map</h3>
          {blocks.map((b) => (
            <div key={`${b.boro}${b.on}${b.from}${b.to}`} {...stylex.props(p.block)}>
              <p {...stylex.props(p.blockName)}>
                {streetName(b.on)}
                <span {...stylex.props(p.between)}>
                  {" "}
                  {streetName(b.from)} to {streetName(b.to)}
                </span>
              </p>
              <div {...stylex.props(p.sides)}>
                {bothSides(b).map((sd) => {
                  const c = b.curbs.find((x) => x.side === sd);
                  if (!c)
                    return (
                      <div key={sd} {...stylex.props(p.side, p.sideNone)}>
                        <span {...stylex.props(p.sideName)}>{cap(sideWord(sd))}</span>
                        <span {...stylex.props(p.sideRule)}>No cleaning sign</span>
                      </div>
                    );
                  // The nearest stretch of this side: the one a car at the middle of the map is on.
                  const st = c.stretches[0]!;
                  const side = sideOf(st.order, st.rules);
                  const on = !!side && v.picked === side;
                  return (
                    <button
                      key={sd}
                      type="button"
                      aria-pressed={on}
                      onClick={() => pickCurb(on ? null : side)}
                      {...stylex.props(p.side, on && p.sideOn)}
                    >
                      <span {...stylex.props(p.sideName)}>{cap(sideWord(sd))}</span>
                      <span {...stylex.props(p.sideRule)}>{rulesText(st.rules)}</span>
                      {now ? <Now rules={st.rules} now={now} /> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Now({ rules, now }: { rules: AspSide[6]; now: NyTime }) {
  const v = aspVerdict(rules, now);
  const st = curbState(v, now);
  const text =
    v.kind === "move"
      ? `Cleaning now, until ${clock(v.until.end)}`
      : v.next
        ? `OK until ${dayWord(v.next.day, now.day)} ${clock(v.next.start)}`
        : "No cleaning in two weeks";
  return <span {...stylex.props(p.sideNow, st === 0 ? p.bad : st === 1 ? p.soon : p.good)}>{text}</span>;
}

const p = stylex.create({
  deskOnly: { display: { default: null, [media.phone]: "none" } },
  phoneOnly: { display: { default: "none", [media.phone]: "block" }, paddingBottom: space.s4, borderBottom: `1px solid ${color.rule}` },
  panel: {
    display: "flex",
    flexDirection: "column",
    gap: space.s3,
    paddingBlock: space.s4,
    paddingInline: space.s4,
    color: color.fg,
  },
  h2: { margin: 0, fontSize: t.lg, fontWeight: t.w600 },
  h3: { margin: 0, fontSize: t.sm, fontWeight: t.w500, color: color.fg3 },
  lede: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  form: { display: "flex", flexDirection: "column", gap: space.s1 },
  label: { fontSize: t.sm, color: color.fg3 },
  row: { display: "flex", gap: space.s2 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: layout.touch,
    paddingInline: space.s3,
    fontSize: t.touchInput,
    color: color.fg,
    backgroundColor: color.raise,
    border: `${layout.hairline} solid ${color.rule2}`,
    borderRadius: 0,
  },
  button: {
    minHeight: layout.touch,
    paddingInline: space.s4,
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.fg,
    backgroundColor: "transparent",
    border: `${layout.hairline} solid ${color.rule2}`,
    cursor: "pointer",
    fontFamily: t.family,
    ":disabled": { opacity: 0.6 },
  },
  which: { display: "flex", flexWrap: "wrap", gap: space.s2 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2, lineHeight: t.lh },
  blocks: { display: "flex", flexDirection: "column", gap: space.s4 },
  block: { display: "flex", flexDirection: "column", gap: space.s2 },
  blockName: { margin: 0, fontSize: t.md, fontWeight: t.w600 },
  between: { fontWeight: t.w400, color: color.fg2 },
  sides: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: space.s2 },
  side: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: space.s1,
    padding: space.s3,
    minHeight: layout.touch,
    textAlign: "left",
    color: color.fg,
    backgroundColor: color.raise,
    border: `${layout.hairline} solid ${color.rule2}`,
    cursor: "pointer",
    fontFamily: t.family,
  },
  sideOn: { borderColor: color.fg },
  sideNone: { cursor: "default", backgroundColor: "transparent", borderStyle: "dashed" },
  sideName: { fontSize: t.md, fontWeight: t.w600 },
  sideRule: { fontSize: t.sm, color: color.fg2, lineHeight: t.lhTight },
  sideNow: { fontSize: t.sm, fontWeight: t.w500 },
  good: { color: color.better },
  soon: { color: color.typical },
  bad: { color: color.worse },
});
