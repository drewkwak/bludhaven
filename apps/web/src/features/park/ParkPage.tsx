// The /park page: "Is my car OK here?" Find the curb (the phone's location or an address), pick the
// side of the street the car is on, and read how long it can stay. Phone first: one column, big
// tap targets, the answer in one line at the top. The time is New York's, read in the browser and
// re-read every half minute, so a page left open stays right.
import { useEffect, useMemo, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import {
  addDays,
  aspVerdict,
  bothSides,
  clock,
  dayWord,
  nyTime,
  rulesText,
  sideWord,
  span,
  streetName,
  windowsOn,
  ASP_CALENDAR_END,
  ASP_HOLIDAYS,
  type AspWindow,
  type Block,
  type Curb,
  type NyTime,
} from "../../lib/asp";
import { geocodeAll } from "../../lib/parse";
import type { AspRule } from "@bludhaven/schema/asp";
import type { AspNear } from "./data.server";
import { parseAt, type ParkSearch } from "./at";

const r = getRouteApi("/park");
const DOT_ASP = "https://www.nyc.gov/html/dot/html/motorist/alternate-side-parking.shtml";
const TICK_MS = 30_000;
/** Within this many hours of the next cleaning, an OK is a heads-up rather than a plain OK. */
const SOON_H = 18;

export function ParkRoute() {
  const near = r.useLoaderData() as AspNear | null;
  const search = r.useSearch() as ParkSearch;
  return <ParkPage near={near} search={search} />;
}

/** New York's wall clock, from the first render in the browser on (null on the server). */
function useNow(): NyTime | null {
  const [now, setNow] = useState<NyTime | null>(null);
  useEffect(() => {
    const read = () => setNow(nyTime(new Date()));
    read();
    const id = setInterval(read, TICK_MS);
    const back = () => !document.hidden && read();
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);
  return now;
}

export function ParkPage({ near, search }: { near: AspNear | null; search: ParkSearch }) {
  const now = useNow();
  const go = useNavigate({ from: "/park" });
  const picked = useMemo(() => {
    for (const b of near?.blocks ?? [])
      for (const c of b.curbs) if (c.stretches.some((x) => x.order === search.o)) return { b, c };
    return undefined;
  }, [near, search.o]);
  const pick = (o?: string) =>
    void go({ search: (s: ParkSearch) => ({ ...s, ...(o ? { o } : { o: undefined }) }), resetScroll: false });
  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}>
          <i aria-hidden="true" {...stylex.props(s.mark)} />
          bludhaven
        </a>
        <span {...stylex.props(s.crumb)}>Street parking</span>
      </header>
      <main {...stylex.props(s.main)}>
        <h1 {...stylex.props(s.h1)}>Is my car OK here?</h1>
        <Finder search={search} />
        {search.at && near === null ? (
          <p {...stylex.props(s.note)}>Street cleaning rules aren't loaded on this site yet. Try again later.</p>
        ) : null}
        {near && !near.blocks.length ? (
          <p {...stylex.props(s.note)}>
            No street cleaning signs within a block of here. Staten Island and most of Midtown have almost none; if you
            see a sign with a broom on it, its times are the rule.
          </p>
        ) : null}
        {picked ? (
          <Answer b={picked.b} c={picked.c} now={now} at={search.at} onBack={() => pick()} />
        ) : near?.blocks.length ? (
          <Picker blocks={near.blocks} now={now} at={parseAt(search.at)} onPick={pick} />
        ) : null}
        {near?.blocks.length ? <Fine asOf={near.asOf} /> : null}
        {!search.at ? <Fine asOf={null} /> : null}
      </main>
    </div>
  );
}

/** "Use my location", or an address. */
function Finder({ search }: { search: ParkSearch }) {
  const go = useNavigate({ from: "/park" });
  const [text, setText] = useState(search.q && search.q !== "loc" ? search.q : "");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const to = (lon: number, lat: number, q: string) =>
    void go({ search: { at: `${lon.toFixed(5)},${lat.toFixed(5)}`, q } });
  const locate = () => {
    if (!("geolocation" in navigator))
      return setNote("This browser can't share its location. Type the address instead.");
    setBusy(true);
    setNote("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        setNote(null);
        to(p.coords.longitude, p.coords.latitude, "loc");
      },
      () => {
        setBusy(false);
        setNote("Your location wasn't shared. Type the address you parked near instead.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 },
    );
  };
  const lookUp = async (q: string) => {
    setBusy(true);
    setNote(null);
    const c = (
      await geocodeAll(
        q.match(/\b(ny|nyc|new york|brooklyn|queens|bronx|manhattan|staten island)\b/i) ? q : `${q}, New York`,
      )
    )[0];
    setBusy(false);
    if (!c) return setNote("That address wasn't found. Try a house number and street, like 350 5th Ave.");
    to(c.place.center[0], c.place.center[1], q);
  };
  const find = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim()) void lookUp(text.trim());
  };
  // Opened from the search box with an address and no point yet ("is my car ok at 350 5th ave"): look it up.
  useEffect(() => {
    if (search.q && search.q !== "loc" && !search.at) void lookUp(search.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.q, search.at]);
  return (
    <div {...stylex.props(s.finder)}>
      <button type="button" onClick={locate} disabled={busy} {...stylex.props(s.primary)}>
        Use my location
      </button>
      <form onSubmit={find} {...stylex.props(s.form)}>
        <label htmlFor="park-q" {...stylex.props(s.label)}>
          or the address you parked near
        </label>
        <div {...stylex.props(s.row)}>
          <input
            id="park-q"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="350 5th Ave, Manhattan"
            autoComplete="street-address"
            enterKeyHint="search"
            {...stylex.props(s.input)}
          />
          <button type="submit" disabled={busy || !text.trim()} {...stylex.props(s.secondary)}>
            Check
          </button>
        </div>
      </form>
      {note ? (
        <p {...stylex.props(s.note)} role="status">
          {note}
        </p>
      ) : null}
      {search.at && !note ? (
        <p {...stylex.props(s.where)}>
          {search.q === "loc" ? "Near your location" : search.q ? `Near ${search.q}` : "Near the point on the link"}
        </p>
      ) : null}
    </div>
  );
}

/** The blocks near the point, each with its two sides as buttons. */
function Picker({
  blocks,
  now,
  at,
  onPick,
}: {
  blocks: Block[];
  now: NyTime | null;
  at?: [number, number];
  onPick: (o: string) => void;
}) {
  return (
    <section aria-label="Pick your side of the street" {...stylex.props(s.picker)}>
      <h2 {...stylex.props(s.h2)}>Which side of the street is your car on?</h2>
      {blocks.map((b) => (
        <div key={`${b.boro}${b.on}${b.from}${b.to}`} {...stylex.props(s.block)}>
          <p {...stylex.props(s.blockName)}>
            {streetName(b.on)}
            <span {...stylex.props(s.between)}>
              {" "}
              between {streetName(b.from)} and {streetName(b.to)}
            </span>
          </p>
          <Sketch b={b} at={at} />
          <div {...stylex.props(s.sides)}>
            {bothSides(b).map((side) => {
              const c = b.curbs.find((x) => x.side === side);
              if (!c)
                return (
                  <div key={side} {...stylex.props(s.side, s.sideNone)}>
                    <span {...stylex.props(s.sideName)}>{cap(sideWord(side))}</span>
                    <span {...stylex.props(s.sideRule)}>No cleaning sign on record</span>
                  </div>
                );
              const v = now ? aspVerdict(curbRules(c), now) : null;
              return (
                <button
                  key={side}
                  type="button"
                  onClick={() => onPick(c.stretches[0]!.order)}
                  {...stylex.props(s.side)}
                >
                  <span {...stylex.props(s.sideName)}>{cap(sideWord(side))}</span>
                  <span {...stylex.props(s.sideRule)}>{c.stretches.map((x) => rulesText(x.rules)).join(" · ")}</span>
                  {v && now ? <span {...stylex.props(s.sideNow, toneSx(toneOf(v, now)))}>{short(v, now)}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

/** Every rule on a curb. Where parts of one side carry different signs, the answer covers all of them: a car can't be told which part it's on, and an early move beats a ticket. */
const curbRules = (c: Curb) => c.stretches.flatMap((x) => x.rules);

const cap = (x: string) => x[0]!.toUpperCase() + x.slice(1);

type Tone = "good" | "soon" | "bad";
const minsTo = (w: AspWindow, now: NyTime) => daysBetween(now.day, w.day) * 1440 + w.start - now.min;
function toneOf(v: ReturnType<typeof aspVerdict>, now: NyTime): Tone {
  if (v.kind === "move") return "bad";
  return v.next && minsTo(v.next, now) < SOON_H * 60 ? "soon" : "good";
}
const toneSx = (t: Tone) => (t === "bad" ? s.bad : t === "soon" ? s.soon : s.good);

/**
 * The block drawn small: the street turned to run across, each curb as a line with its signs as
 * dots and its side named beside it, and the point asked about as a ring. The width of the street is
 * stretched so the two curbs sit apart; which side the ring is on stays true. An arrow shows north.
 */
function Sketch({ b, at }: { b: Block; at?: [number, number] }) {
  const kx = 84_421;
  const ky = 111_035;
  const all = b.curbs.flatMap((c) => c.stretches.flatMap((x) => x.signs)).map((p) => [p[0] * kx, p[1] * ky] as const);
  const n = all.length;
  const mx = all.reduce((a, p) => a + p[0], 0) / n;
  const my = all.reduce((a, p) => a + p[1], 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of all) {
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
    sxy += (x - mx) * (y - my);
  }
  let th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  if (Math.cos(th) < 0) th += Math.PI;
  const [co, si] = [Math.cos(th), Math.sin(th)];
  const uv = (p: readonly [number, number]) => {
    const x = p[0] * kx - mx;
    const y = p[1] * ky - my;
    return [x * co + y * si, -x * si + y * co] as const;
  };
  const curbs = b.curbs.map((c) => {
    const pts = c.stretches.flatMap((x) => x.signs).map(uv);
    return { c, pts, v: pts.reduce((a, p) => a + p[1], 0) / pts.length };
  });
  const us = curbs.flatMap((c) => c.pts.map((p) => p[0]));
  const [u0, u1] = [Math.min(...us), Math.max(...us)];
  const W = 320;
  const H = 128;
  const pad = 28;
  const ku = (W - 2 * pad) / Math.max(u1 - u0, 1);
  const gap = curbs.length > 1 ? Math.abs(curbs[0]!.v - curbs[1]!.v) : 0;
  const kv = gap > 1 ? 44 / gap : 1.5;
  const vMid = curbs.length > 1 ? (curbs[0]!.v + curbs[1]!.v) / 2 : (curbs[0]?.v ?? 0);
  const X = (u: number) => Math.max(8, Math.min(W - 8, pad + (u - u0) * ku));
  const Y = (v: number) => Math.max(10, Math.min(H - 10, H / 2 - (v - vMid) * kv));
  const you = at ? uv(at) : undefined;
  const north = [si, -co] as const;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Sketch of ${streetName(b.on)}: ${b.curbs.map((c) => sideWord(c.side)).join(" and ")}${at ? ", and where you are" : ""}`}
      {...stylex.props(s.sketch)}
    >
      <text x={W / 2} y={H / 2 + 4} textAnchor="middle" {...stylex.props(s.streetLabel)}>
        {streetName(b.on)}
      </text>
      {curbs.map(({ c, pts, v }) => {
        const y = Y(v);
        const above = v >= vMid;
        const xs = pts.map((p) => X(p[0]));
        return (
          <g key={c.side}>
            <line x1={Math.min(...xs)} x2={Math.max(...xs)} y1={y} y2={y} {...stylex.props(s.curbLine)} />
            {pts.map((p, j) => (
              <circle key={j} cx={X(p[0])} cy={y} r={3} {...stylex.props(s.signDot)} />
            ))}
            <text x={Math.min(...xs)} y={above ? y - 8 : y + 16} {...stylex.props(s.sideLetter)}>
              {cap(sideWord(c.side))}
            </text>
          </g>
        );
      })}
      {you ? (
        <g>
          <circle cx={X(you[0])} cy={Y(you[1])} r={7} {...stylex.props(s.youRing)} />
          <circle cx={X(you[0])} cy={Y(you[1])} r={2.5} {...stylex.props(s.youDot)} />
        </g>
      ) : null}
      <g transform={`translate(${W - 18} 20)`}>
        <line x1={0} y1={0} x2={north[0] * 12} y2={north[1] * 12} {...stylex.props(s.curbLine)} />
        <text
          x={north[0] * 12}
          y={north[1] * 12 + (north[1] < 0 ? -2 : 10)}
          textAnchor="middle"
          {...stylex.props(s.northLabel)}
        >
          N
        </text>
      </g>
    </svg>
  );
}

function short(v: ReturnType<typeof aspVerdict>, now: NyTime): string {
  if (v.kind === "move") return `Cleaning now, until ${clock(v.until.end)}`;
  if (!v.next) return "No cleaning in the next two weeks";
  return `OK until ${dayWord(v.next.day, now.day)} ${clock(v.next.start)}`;
}

/** The answer for one curb: the verdict, today, tomorrow, the rules and a reminder. */
function Answer({ b, c, now, at, onBack }: { b: Block; c: Curb; now: NyTime | null; at?: string; onBack: () => void }) {
  const rules = curbRules(c);
  const v = now ? aspVerdict(rules, now) : null;
  const tone = v && now ? toneOf(v, now) : null;
  return (
    <section aria-live="polite" {...stylex.props(s.answer)}>
      <p {...stylex.props(s.curbName)}>
        {cap(sideWord(c.side))} of {streetName(b.on)}, {streetName(b.from)} to {streetName(b.to)}
      </p>
      {!v || !now ? (
        <p {...stylex.props(s.verdict)}>Reading the time…</p>
      ) : (
        <div {...stylex.props(s.verdictBox, tone === "bad" ? s.boxBad : tone === "soon" ? s.boxSoon : s.boxGood)}>
          <p {...stylex.props(s.verdict, tone === "bad" ? s.bad : tone === "soon" ? s.soon : s.good)}>
            {v.kind === "move"
              ? `Move your car. Street cleaning until ${clock(v.until.end)}.`
              : v.next
                ? `You're OK until ${dayWord(v.next.day, now.day)} at ${clock(v.next.start)}.`
                : "You're OK. No street cleaning here in the next two weeks."}
          </p>
          {v.kind === "ok" && v.next ? <p {...stylex.props(s.sub)}>{until(v.next, now)}</p> : null}
          {v.kind === "move" && v.next ? (
            <p {...stylex.props(s.sub)}>
              After that, the next cleaning is {dayWord(v.next.day, now.day)} {span(v.next.start, v.next.end)}.
            </p>
          ) : null}
        </div>
      )}
      {now ? (
        <dl {...stylex.props(s.days)}>
          <Day label="Today" day={now.day} rules={rules} now={now} />
          <Day label="Tomorrow" day={addDays(now.day, 1)} rules={rules} now={now} />
        </dl>
      ) : null}
      <p {...stylex.props(s.rule)}>
        Signs on this side:{" "}
        <strong {...stylex.props(s.strong)}>{c.stretches.map((x) => rulesText(x.rules)).join("; ")}</strong>
      </p>
      {c.stretches.length > 1 ? (
        <p {...stylex.props(s.note)}>
          Parts of this side have different signs, so the times above count all of them. The sign nearest your car says
          which part you're on.
        </p>
      ) : null}
      <div {...stylex.props(s.actions)}>
        {v?.kind === "ok" && v.next ? (
          <Remind w={v.next} where={`${streetName(b.on)}, ${sideWord(c.side)}`} at={at} />
        ) : null}
        <button type="button" onClick={onBack} {...stylex.props(s.secondary)}>
          Other side or block
        </button>
      </div>
    </section>
  );
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** "That's in 3 hours and 20 minutes." / "That's in 2 days." with any holiday skipped on the way. */
function until(w: AspWindow, now: NyTime): string {
  const mins = daysBetween(now.day, w.day) * 1440 + w.start - now.min;
  const h = Math.floor(mins / 60);
  const left =
    mins < 60
      ? `${mins} minutes`
      : h < 24
        ? `${h} hour${h === 1 ? "" : "s"}${mins % 60 ? ` ${mins % 60} min` : ""}`
        : h < 48
          ? `a day and ${h - 24} hour${h === 25 ? "" : "s"}`
          : `${Math.round(h / 24)} days`;
  const skipped: string[] = [];
  for (let d = now.day; d < w.day; d = addDays(d, 1)) {
    const hol = ASP_HOLIDAYS[d];
    if (hol && d >= now.day) skipped.push(`${hol[0]} (${dayWord(d, now.day)})`);
  }
  return `That's in ${left}.${skipped.length ? ` Cleaning is suspended for ${skipped.join(", ")}.` : ""}`;
}

/** Today's or tomorrow's cleaning on this curb, or none, or suspended and why. */
function Day({ label, day, rules, now }: { label: string; day: string; rules: AspRule[]; now: NyTime }) {
  const ws = windowsOn(rules, day);
  const hol = ASP_HOLIDAYS[day];
  const past = day > ASP_CALENDAR_END;
  let text: string;
  let sx: stylex.StyleXStyles = s.good;
  if (!ws.length)
    text = hol ? `No cleaning on this side (and suspended citywide: ${hol[0]})` : "No cleaning on this side";
  else if (ws[0]!.off) {
    text = `Suspended for ${ws[0]!.off}: no ${ws.map((w) => span(w.start, w.end)).join(" or ")} cleaning`;
  } else {
    const gone = day === now.day && ws.every((w) => w.end <= now.min);
    text = `${ws.map((w) => span(w.start, w.end)).join(", ")}${gone ? " (done for today)" : ""}`;
    sx = gone ? s.fg3 : s.bad;
  }
  return (
    <div {...stylex.props(s.day)}>
      <dt {...stylex.props(s.dayLabel)}>{label}</dt>
      <dd {...stylex.props(s.dayText, sx)}>
        {text}
        {past ? " (holidays not known this far ahead)" : ""}
      </dd>
    </div>
  );
}

/** A calendar file for the next cleaning, with an alert an hour before. */
function Remind({ w, where, at }: { w: AspWindow; where: string; at?: string }) {
  const ics = useMemo(() => {
    const d = w.day.replace(/-/g, "");
    const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`;
    const end = w.end >= 1440 ? `${addDays(w.day, 1).replace(/-/g, "")}T000000` : `${d}T${hm(w.end)}`;
    const url = at ? `\nURL:https://${typeof location === "undefined" ? "" : location.host}/park?at=${at}` : "";
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//bludhaven//park//EN",
      "BEGIN:VEVENT",
      `UID:${d}${hm(w.start)}-${encodeURIComponent(where)}@bludhaven`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
      `DTSTART;TZID=America/New_York:${d}T${hm(w.start)}`,
      `DTEND;TZID=America/New_York:${end}`,
      `SUMMARY:Move the car: street cleaning (${where})${url}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT60M",
      "ACTION:DISPLAY",
      "DESCRIPTION:Move the car for street cleaning",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
  }, [w, where, at]);
  return (
    <a
      href={`data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`}
      download="move-the-car.ics"
      {...stylex.props(s.primary, s.link)}
    >
      Remind me an hour before
    </a>
  );
}

function Fine({ asOf }: { asOf: string | null }) {
  return (
    <p {...stylex.props(s.fine)}>
      Rules are read from the street cleaning signs in the city's sign records
      {asOf
        ? `, updated ${new Date(`${asOf}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`
        : ""}
      . Holidays come from DOT's suspension calendar. Snow emergencies and other last-minute suspensions aren't shown:
      check{" "}
      <a href={DOT_ASP} rel="noopener" target="_blank" {...stylex.props(s.a)}>
        DOT's page
      </a>{" "}
      or 311. The sign on the pole is always the rule.
    </p>
  );
}

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel, color: color.fg, fontFamily: t.family },
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    gap: space.s6,
    paddingInline: space.s4,
    borderBottom: `${layout.hairline} solid ${color.rule}`,
    position: "sticky",
    top: 0,
    backgroundColor: color.panel,
    zIndex: 1,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    fontWeight: t.w600,
    fontSize: t.md,
    color: color.fg,
    textDecoration: "none",
  },
  mark: { width: space.s3, height: space.s3, backgroundColor: color.fg, display: "block" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "560px", marginInline: "auto", paddingInline: space.s4, paddingBlock: `${space.s6} ${space.s8}` },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: `0 ${space.s4}` },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: `0 ${space.s3}` },
  finder: { display: "flex", flexDirection: "column", gap: space.s3, marginBottom: space.s6 },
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
  primary: {
    minHeight: layout.touch,
    paddingInline: space.s4,
    fontSize: t.lg,
    fontWeight: t.w600,
    color: color.void,
    backgroundColor: color.fg,
    border: "none",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    ":disabled": { opacity: 0.6 },
  },
  secondary: {
    minHeight: layout.touch,
    paddingInline: space.s4,
    fontSize: t.md,
    fontWeight: t.w500,
    color: color.fg,
    backgroundColor: "transparent",
    border: `${layout.hairline} solid ${color.rule2}`,
    cursor: "pointer",
    ":disabled": { opacity: 0.6 },
  },
  link: { textDecoration: "none" },
  where: { margin: 0, fontSize: t.sm, color: color.fg3 },
  note: { margin: `${space.s2} 0`, color: color.fg2, fontSize: t.md, lineHeight: t.lhLede },
  picker: { display: "flex", flexDirection: "column", gap: space.s5 },
  block: { display: "flex", flexDirection: "column", gap: space.s2 },
  blockName: { margin: 0, fontSize: t.lg, fontWeight: t.w600 },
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
  sideNone: { cursor: "default", backgroundColor: "transparent", borderStyle: "dashed" },
  sideName: { fontSize: t.md, fontWeight: t.w600 },
  sideRule: { fontSize: t.sm, color: color.fg2, lineHeight: t.lhTight },
  sideNow: { fontSize: t.sm, fontWeight: t.w500 },
  answer: { display: "flex", flexDirection: "column", gap: space.s3 },
  curbName: { margin: 0, fontSize: t.md, color: color.fg2 },
  verdictBox: { padding: space.s4, borderLeft: `${space.s1} solid ${color.rule2}` },
  boxGood: { backgroundColor: color.betterTint, borderLeftColor: color.better },
  boxSoon: { backgroundColor: color.typicalTint, borderLeftColor: color.typical },
  boxBad: { backgroundColor: color.worseTint, borderLeftColor: color.worse },
  verdict: { margin: 0, fontSize: t.xl, fontWeight: t.w600, lineHeight: t.lhTight, letterSpacing: t.trackTitle },
  sub: { margin: `${space.s2} 0 0`, color: color.fg2, fontSize: t.md, lineHeight: t.lhLede },
  good: { color: color.better },
  soon: { color: color.typical },
  bad: { color: color.worse },
  fg3: { color: color.fg3 },
  days: { margin: 0, display: "flex", flexDirection: "column", borderTop: `${layout.hairline} solid ${color.rule}` },
  day: {
    display: "flex",
    gap: space.s3,
    paddingBlock: space.s3,
    borderBottom: `${layout.hairline} solid ${color.rule}`,
  },
  dayLabel: { width: "5.5rem", flexShrink: 0, color: color.fg3, fontSize: t.md },
  dayText: { margin: 0, fontSize: t.md, fontWeight: t.w500 },
  rule: { margin: 0, fontSize: t.md, color: color.fg2 },
  strong: { color: color.fg, fontWeight: t.w600 },
  actions: { display: "flex", flexWrap: "wrap", gap: space.s2, marginTop: space.s2 },
  fine: { marginTop: space.s8, fontSize: t.sm, color: color.fg3, lineHeight: t.lhLede },
  a: { color: color.fg2 },
  sketch: { width: "100%", height: "auto", display: "block", backgroundColor: color.void },
  curbLine: { fill: "none", stroke: color.rule2, strokeWidth: 2 },
  signDot: { fill: color.fg2 },
  sideLetter: { fill: color.fg, fontSize: t.xs, fontWeight: t.w600, fontFamily: t.family },
  streetLabel: {
    fill: color.fg3,
    fontSize: t.xs,
    fontFamily: t.family,
    letterSpacing: t.trackBorough,
    textTransform: "uppercase",
  },
  northLabel: { fill: color.fg3, fontSize: t.xs, fontFamily: t.family },
  youRing: { fill: "none", stroke: color.ice, strokeWidth: 2 },
  youDot: { fill: color.ice },
});
