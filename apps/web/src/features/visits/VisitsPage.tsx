// /ops/visits: owner-only visitor dashboard on DocFrame. Live 30-min strip, today vs yesterday,
// 7/30-day trend, recent visits, and range breakdowns (pages, sources, stories, businesses, devices, reading).
import { part, useGlide } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState, type PointerEvent, type ReactNode } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { DocFrame } from "../shell/DocPage";
import { secsText, type Reading as ReadRow } from "./reads";
import { changeOf, countText, RANGES, TZ, type Day, type Range, type Recent, type Row, type Visits } from "./report";

const API = "/api/ops/visits";
const RANGE_TEXT: Record<Range, string> = { today: "Today", "7d": "7 days", "30d": "30 days" };
const plural = (n: number, one: string, many: string) => `${countText(n)} ${n === 1 ? one : many}`;
const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dayText = (day: string, o: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
const hourText = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const sum = (days: Day[], k: "visits" | "views") => days.reduce((a, d) => a + d[k], 0);
const slotAt = (e: PointerEvent<HTMLElement>, n: number) => {
  const r = e.currentTarget.getBoundingClientRect();
  return Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
};
const linePath = (vals: number[], max: number) =>
  vals.map((v, i) => `${i ? "L" : "M"}${((i / 23) * 240).toFixed(1)},${(64 - (v / max) * 60).toFixed(1)}`).join("");

type State = { data?: Visits; missing?: string; failed?: boolean; loading: boolean };
function useVisits(range: Range): State {
  const [st, setSt] = useState<State>({ loading: true });
  useEffect(() => {
    let gone = false;
    const sample = new URLSearchParams(location.search).has("sample") ? "&sample=1" : "";
    const read = async () => {
      if (document.visibilityState === "hidden") return;
      setSt((p) => ({ ...p, loading: true }));
      try {
        const body = await (await fetch(`${API}?range=${range}${sample}`, { credentials: "same-origin" })).json<Visits | { missing: string }>();
        if (!gone) setSt("missing" in body ? { missing: body.missing, loading: false } : { data: body, loading: false });
      } catch { if (!gone) setSt((p) => ({ ...p, failed: true, loading: false })); }
    };
    void read();
    const timer = setInterval(() => void read(), 60_000);
    const onShow = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", onShow);
    return () => { gone = true; clearInterval(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [range]);
  return st;
}

const Skel = ({ wide = false }: { wide?: boolean }) => <span aria-hidden {...stylex.props(s.skel, wide && s.skelWide)} />;
const CardHead = ({ title, aside }: { title: string; aside?: ReactNode }) => (
  <div {...stylex.props(s.head)}><h2 {...stylex.props(s.h2)}>{title}</h2>{aside}</div>
);

export function VisitsPage() {
  const [range, setRange] = useState<Range>("today");
  const { data, missing, failed, loading } = useVisits(range);
  const glide = useGlide("div", true);
  const crumb = data ? `Visitors · ${failed ? "Offline · " : ""}Updated ${clock(data.at)}` : "Visitors";
  return (
    <DocFrame crumb={crumb} width="wide">
      <div {...stylex.props(s.inner)}>
        {missing ? (
          <section {...stylex.props(part.card, s.card)}>
            <h2 {...stylex.props(s.h2)}>{missing === "read" ? "Couldn't read the counts" : "Counts aren't connected"}</h2>
            <p {...stylex.props(s.sub)}>{missing === "read" ? "Cloudflare refused the read. Trying again in a minute." : "The Worker needs ANALYTICS_READ_TOKEN and ANALYTICS_ACCOUNT."}</p>
          </section>
        ) : (
          <>
            <LiveCard live={data?.live} />
            <div {...stylex.props(s.grid)}>
              <TodayCard today={data?.today} />
              <TrendCard days={data?.days} range={range} since={data?.since} />
            </div>
            <RecentVisits recent={data?.recent} />
            <div {...stylex.props(s.bar)}>
              <div role="radiogroup" aria-label="Range" {...glide.on} {...stylex.props(part.track, glide.box)}>
                {glide.layer}
                {RANGES.map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={r === range} onClick={() => setRange(r)} {...stylex.props(part.tab, r === range && part.on)}>
                    {RANGE_TEXT[r]}
                  </button>
                ))}
              </div>
            </div>
            <div {...stylex.props(s.grid, s.fade, loading && data?.range !== range && s.stale)}>
              <ListCard title="Pages" unit="views" rows={data?.pages} empty="No page views yet" />
              <ListCard title="Sources" unit="visits" rows={data?.sources} empty="No visits yet" />
              <ListCard title="Stories" unit="views" rows={data?.stories} empty="No story views yet" />
              <ListCard title="Businesses" unit="views" rows={data?.businesses} empty="No business pages seen yet" />
              <DeviceCard device={data?.device} />
              <ReadingCard rows={data?.reading} />
              <p {...stylex.props(s.foot)}>
                Bots and our own visits are left out.
                {data?.cloudflare ? ` Cloudflare Web Analytics: ${countText(data.cloudflare.visits)} visits, ${countText(data.cloudflare.views)} page loads.` : ""}
              </p>
            </div>
          </>
        )}
      </div>
    </DocFrame>
  );
}

function LiveCard({ live }: { live: Visits["live"] | undefined }) {
  const mins = live?.minutes ?? Array.from({ length: 30 }, () => 0);
  const max = Math.max(1, ...mins);
  return (
    <section aria-live="polite" {...stylex.props(part.card, s.live)}>
      <span aria-hidden {...stylex.props(s.dot, live !== undefined && live.views + live.visits > 0 && s.dotOn)} />
      <p {...stylex.props(s.liveText)}>
        {live ? <strong {...stylex.props(s.num)}>{plural(live.visits, "visit", "visits")}</strong> : <Skel />}
        <span {...stylex.props(s.dim)}> in the last 30 minutes{live ? ` · ${plural(live.views, "page view", "page views")}` : ""}</span>
      </p>
      <div aria-hidden {...stylex.props(s.mins)}>
        {mins.map((n, i) => <span key={i} {...stylex.props(s.min, n > 0 && s.minOn)} style={{ height: `${Math.max(8, (n / max) * 100)}%` }} />)}
      </div>
    </section>
  );
}

function Change({ pct: p, than }: { pct: number | undefined; than: string }) {
  return p === undefined ? null : <span {...stylex.props(s.change, p > 0 && s.up)}>{p > 0 ? "+" : ""}{p}% {than}</span>;
}

function TodayCard({ today }: { today: Visits["today"] | undefined }) {
  const [hour, setHour] = useState<number | null>(null);
  const hrs = today?.hours ?? [0], yest = today?.yesterday ?? [], max = Math.max(1, ...hrs, ...yest), last = hrs.length - 1;
  const line = linePath(hrs, max), area = `${line}L${((last / 23) * 240).toFixed(1)},64L0,64Z`;
  const endY = 1 - ((hrs[last] ?? 0) / max) * (60 / 64);
  const sub = today && hour !== null
    ? `${hourText(hour)} · ${plural(hrs[hour] ?? 0, "visit", "visits")} · yesterday ${countText(yest[hour] ?? 0)}`
    : today && plural(today.views, "page view", "page views");
  return (
    <section {...stylex.props(part.card, s.card)}>
      <CardHead title="Today" aside={today && <Change pct={changeOf(today.visits, today.yesterdaySoFar)} than="vs. yesterday" />} />
      <div {...stylex.props(s.figure)}>{today ? <span {...stylex.props(s.big)}>{countText(today.visits)}</span> : <Skel wide />}<span {...stylex.props(s.unit)}>visits</span></div>
      <p {...stylex.props(s.sub)}>{sub ?? <Skel />}</p>
      <div {...stylex.props(s.spark)} onPointerMove={(e) => setHour(slotAt(e, 24))} onPointerDown={(e) => setHour(slotAt(e, 24))} onPointerLeave={() => setHour(null)}>
        <svg viewBox="0 0 240 64" preserveAspectRatio="none" aria-hidden {...stylex.props(s.svg)}>
          <path d={linePath(yest, max)} vectorEffect="non-scaling-stroke" {...stylex.props(s.ghost)} />
          <path d={area} {...stylex.props(s.area)} />
          <path d={line} vectorEffect="non-scaling-stroke" {...stylex.props(s.line)} />
        </svg>
        <span aria-hidden {...stylex.props(s.now)} style={{ left: `${(last / 23) * 100}%`, top: `calc(${endY.toFixed(3)} * (100% - 20px))` }} />
        {hour !== null && <span aria-hidden {...stylex.props(s.cursor)} style={{ left: `${(hour / 23) * 100}%` }} />}
        <div aria-hidden {...stylex.props(s.ticks)}><span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span /></div>
      </div>
    </section>
  );
}

function TrendCard({ days, range, since }: { days: Day[] | undefined; range: Range; since?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const n = range === "30d" ? 30 : 7, shown = days?.slice(-n) ?? [], early = since !== undefined && (shown[0]?.day ?? "") < since;
  const change = n === 7 && !early ? changeOf(sum(shown, "visits"), sum(days?.slice(-2 * n, -n) ?? [], "visits")) : undefined;
  const bars = shown.length ? shown : Array.from({ length: n }, (_, k) => ({ day: String(k), visits: 0, views: 0 }));
  const max = Math.max(1, ...bars.map((d) => d.visits)), pick = at === null ? undefined : shown[at];
  const sub = days && (pick ? `${dayText(pick.day)} · ${plural(pick.visits, "visit", "visits")} · ${countText(pick.views)} views` : plural(sum(shown, "views"), "page view", "page views"));
  return (
    <section {...stylex.props(part.card, s.card)}>
      <CardHead title={`Last ${n} days`} aside={days && <Change pct={change} than="vs. week before" />} />
      <div {...stylex.props(s.figure)}>{days ? <span {...stylex.props(s.big)}>{countText(sum(shown, "visits"))}</span> : <Skel wide />}<span {...stylex.props(s.unit)}>visits</span></div>
      <p {...stylex.props(s.sub)}>{sub ?? <Skel />}</p>
      <div {...stylex.props(s.bars)} onPointerMove={(e) => setAt(slotAt(e, bars.length))} onPointerDown={(e) => setAt(slotAt(e, bars.length))} onPointerLeave={() => setAt(null)}>
        {bars.map((d, i) => (
          <div key={d.day} {...stylex.props(s.col)}>
            <div {...stylex.props(s.barBox)}>
              <div {...stylex.props(s.barEl, i === bars.length - 1 && s.barToday, since !== undefined && d.day < since && s.barEarly, at === i && s.barOn)} style={{ height: `${Math.max(2, (d.visits / max) * 100)}%` }} />
            </div>
            {bars.length <= 7 && <span {...stylex.props(s.day, i === bars.length - 1 && s.dayToday)}>{dayText(d.day, { weekday: "narrow" })}</span>}
          </div>
        ))}
      </div>
      {early && since && <p {...stylex.props(s.footSmall)}>Direct visits counted since {dayText(since, { month: "short", day: "numeric" })}</p>}
    </section>
  );
}

function RecentVisits({ recent }: { recent: Recent[] | undefined }) {
  const [all, setAll] = useState(false);
  const shown = all ? recent : recent?.slice(0, 12);
  const lasted = (v: Recent) => { const m = Math.round((v.last - v.at) / 60_000); return m < 1 ? "" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  return (
    <section {...stylex.props(part.card, s.card)}>
      <CardHead title="Recent visits" aside={<span {...stylex.props(s.unit)}>Last 24 hours</span>} />
      {shown && shown.length > 0 && (
        <ul {...stylex.props(s.rList)}>
          {shown.map((v) => {
            const long = lasted(v);
            return (
              <li key={v.id} {...stylex.props(s.visit)}>
                <div {...stylex.props(s.colPair)}><span {...stylex.props(s.time)}>{clock(v.at)}</span>{long && <span {...stylex.props(s.meta)}>{long}</span>}</div>
                <div {...stylex.props(s.colPair, s.min0)}><span {...stylex.props(s.source)}>{v.source ?? "Already on the site"}</span><span {...stylex.props(s.meta)}>{v.device === "phone" ? "Phone" : "Desktop"}</span></div>
                {!v.pages.length ? <span {...stylex.props(s.empty)}>No page view yet</span> : (
                  <ol {...stylex.props(s.path)}>
                    {v.pages.map((p, i) => (
                      <li key={i} {...stylex.props(s.min0)}>
                        {p.href ? <a href={localHref(p.href)} target="_blank" rel="noopener" {...stylex.props(s.link)}>{p.label}</a> : p.label}
                        {p.n > 1 && <span {...stylex.props(s.unit)}> ×{p.n}</span>}
                        {i < v.pages.length - 1 && <span aria-hidden {...stylex.props(s.meta)}> ›</span>}
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {recent?.length === 0 && <p {...stylex.props(s.empty)}>No visits yet</p>}
      {!recent && <div aria-hidden {...stylex.props(s.skelBox)} />}
      {recent && recent.length > 12 && <button type="button" onClick={() => setAll(!all)} {...stylex.props(part.btn, part.quiet, s.more)}>{all ? "Show fewer" : `Show all ${recent.length}`}</button>}
    </section>
  );
}

function ListCard({ title, unit, rows, empty }: { title: string; unit: string; rows: Row[] | undefined; empty: string }) {
  const [all, setAll] = useState(false);
  const glide = useGlide("li");
  const total = rows?.reduce((a, r) => a + r.n, 0) ?? 0;
  const shown = all ? rows : rows?.slice(0, 8);
  const max = Math.max(1, ...(shown ?? []).map((r) => r.n));
  return (
    <section {...stylex.props(part.card, s.card)}>
      <CardHead title={title} aside={<span {...stylex.props(s.unit)}>{rows ? `${countText(total)} ${unit}` : ""}</span>} />
      {shown && shown.length > 0 && (
        <ul {...glide.on} {...stylex.props(s.list, part.rows, glide.box)}>
          {glide.layer}
          {shown.map((r) => {
            const body = (
              <>
                <span {...stylex.props(s.name)}><span {...stylex.props(s.clamp2)}>{r.label}</span><span aria-hidden {...stylex.props(s.track)}><span {...stylex.props(s.fill)} style={{ width: `${(r.n / max) * 100}%` }} /></span></span>
                <span {...stylex.props(s.share)}>{pct(r.n, total)}%</span>
                <span {...stylex.props(s.n)}>{countText(r.n)}</span>
              </>
            );
            return <li key={r.key} {...stylex.props(s.li)}>{r.href ? <a href={localHref(r.href)} target="_blank" rel="noopener" {...stylex.props(part.row, s.row)}>{body}</a> : <div tabIndex={0} {...stylex.props(part.row, s.row, s.plain)}>{body}</div>}</li>;
          })}
        </ul>
      )}
      {rows?.length === 0 && <p {...stylex.props(s.empty)}>{empty}</p>}
      {!rows && <div aria-hidden {...stylex.props(s.skelBox)} />}
      {rows && rows.length > 8 && <button type="button" onClick={() => setAll(!all)} {...stylex.props(part.btn, part.quiet, s.more)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
    </section>
  );
}

function DeviceCard({ device }: { device: Visits["device"] | undefined }) {
  const total = device ? device.phone + device.desktop : 0, phone = device ? pct(device.phone, total) : 50;
  return (
    <section {...stylex.props(part.card, s.card)}>
      <CardHead title="Devices" aside={<span {...stylex.props(s.unit)}>{device ? `${countText(total)} visits` : ""}</span>} />
      <div aria-hidden {...stylex.props(s.split)}><span {...stylex.props(s.phone)} style={{ width: `${phone}%` }} /><span {...stylex.props(s.desk)} /></div>
      <dl {...stylex.props(s.legend)}>
        {(["phone", "desktop"] as const).map((k) => (
          <div key={k} {...stylex.props(s.leg)}>
            <dt {...stylex.props(s.legName)}><span aria-hidden {...stylex.props(s.key, k === "phone" ? s.keyPhone : s.keyDesk)} />{k === "phone" ? "Phone" : "Desktop"}</dt>
            <dd {...stylex.props(s.legVal)}><span {...stylex.props(s.share)}>{device ? pct(device[k], total) : 0}%</span><span {...stylex.props(s.n)}>{device ? countText(device[k]) : ""}</span></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ReadingCard({ rows }: { rows: ReadRow[] | undefined }) {
  if (!rows) return null;
  const total = rows.reduce((a, r) => a + r.reads, 0);
  const L = ({ long, short }: { long: string; short: string }) => <><span {...stylex.props(s.long)}>{long}</span><span aria-hidden {...stylex.props(s.short)}>{short}</span></>;
  return (
    <section {...stylex.props(part.card, s.card, s.spanAll)}>
      <CardHead title="How stories are read" aside={<span {...stylex.props(s.unit)}>{`${countText(total)} reads`}</span>} />
      {rows.length === 0 ? <p {...stylex.props(s.empty)}>No reads yet. Each counts when a reader leaves a story.</p> : (
        <table {...stylex.props(s.table)}>
          <thead><tr>
            <th {...stylex.props(s.th, s.left)}>Story</th>
            <th {...stylex.props(s.th)}><L long="Median time" short="Time" /></th>
            <th {...stylex.props(s.th)}><L long="Halfway" short="Half" /></th>
            <th {...stylex.props(s.th)}><L long="To the end" short="End" /></th>
            <th {...stylex.props(s.th, s.wide)}>Reads</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} {...stylex.props(s.tr)}>
                <td {...stylex.props(s.td, s.left)}><a href={localHref(r.href)} target="_blank" rel="noopener" {...stylex.props(s.tLink, s.clamp3)}>{r.label}</a></td>
                <td {...stylex.props(s.td, s.tdNum)}>{secsText(r.median)}</td>
                <td {...stylex.props(s.td, s.tdNum)}>{r.half}%</td>
                <td {...stylex.props(s.td, s.tdNum)}>{r.end}%</td>
                <td {...stylex.props(s.td, s.tdNum, s.wide)}>{countText(r.reads)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const pulse = stylex.keyframes({ "0%, 100%": { opacity: 1 }, "50%": { opacity: 0.45 } });
const s = stylex.create({
  inner: { display: "grid", gap: { default: space.s4, [media.phone]: space.s3 } },
  grid: { display: "grid", gridTemplateColumns: { default: "1fr 1fr", [media.phone]: "1fr" }, gap: { default: space.s4, [media.phone]: space.s3 }, alignItems: "start" },
  spanAll: { gridColumn: "1 / -1" },
  card: { display: "flex", flexDirection: "column", gap: space.s2, padding: { default: space.s4, [media.phone]: space.s3 } },
  head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s2, minHeight: "24px" },
  h2: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  unit: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  bar: { display: "flex", justifyContent: "flex-start", paddingTop: space.s2 },
  fade: { transitionProperty: "opacity", transitionDuration: motion.fade },
  stale: { opacity: 0.5 },
  live: { display: "grid", gridTemplateColumns: { default: "auto 1fr minmax(120px, 220px)", [media.phone]: "auto 1fr" }, alignItems: "center", columnGap: space.s3, rowGap: space.s2, paddingInline: { default: space.s4, [media.phone]: space.s3 } },
  dot: { width: "10px", height: "10px", borderRadius: shape.round, cornerShape: "round", backgroundColor: color.fg3 },
  dotOn: { backgroundColor: color.better, boxShadow: `0 0 0 4px ${color.betterTint}`, animationName: pulse, animationDuration: motion.working, animationIterationCount: "infinite", animationTimingFunction: "ease-in-out" },
  liveText: { margin: 0, fontSize: t.md, color: color.fg, minWidth: 0 },
  num: { fontWeight: t.w600, fontVariantNumeric: "tabular-nums" },
  dim: { color: color.fg2 },
  mins: { display: "flex", alignItems: "flex-end", gap: "2px", height: "24px", width: "100%", gridColumn: { default: "auto", [media.phone]: "1 / -1" } },
  min: { flex: "1 1 0", borderRadius: shape.round, backgroundColor: color.rule2, minHeight: "2px" },
  minOn: { backgroundColor: color.better },
  change: { fontSize: t.sm, fontWeight: t.w500, color: color.fg3, fontVariantNumeric: "tabular-nums", paddingInline: space.s2, lineHeight: "22px", borderRadius: shape.round, cornerShape: "round", backgroundColor: color.raise },
  up: { color: color.better, backgroundColor: color.betterTint },
  figure: { display: "flex", alignItems: "baseline", gap: space.s2 },
  big: { fontSize: "2.5rem", fontWeight: t.w600, letterSpacing: t.trackTitle, lineHeight: 1.05, fontVariantNumeric: "tabular-nums", color: color.fg },
  sub: { margin: 0, minHeight: "20px", fontSize: t.sm, color: color.fg2, fontVariantNumeric: "tabular-nums" },
  foot: { gridColumn: "1 / -1", margin: 0, fontSize: t.sm, color: color.fg3 },
  footSmall: { margin: 0, marginTop: space.s1, fontSize: t.xs, color: color.fg3 },
  skel: { display: "inline-block", width: "4em", height: "0.9em", verticalAlign: "middle", borderRadius: shape.radiusSm, backgroundColor: color.raise },
  skelWide: { width: "3.2rem", height: "2.4rem" },
  skelBox: { height: "160px", borderRadius: shape.radius, backgroundColor: color.raise, opacity: 0.6 },
  spark: { position: "relative", height: "88px", paddingBottom: "20px", touchAction: "pan-y", cursor: "crosshair" },
  svg: { display: "block", width: "100%", height: "100%", overflow: "visible" },
  ghost: { fill: "none", stroke: color.fg3, strokeWidth: 1.25, strokeDasharray: "3 3", opacity: 0.7 },
  area: { fill: color.fg, fillOpacity: 0.07 },
  line: { fill: "none", stroke: color.fg, strokeWidth: 2, strokeLinejoin: "round", strokeLinecap: "round" },
  now: { position: "absolute", width: "8px", height: "8px", marginLeft: "-4px", marginTop: "-4px", borderRadius: shape.round, cornerShape: "round", backgroundColor: color.better, boxShadow: `0 0 0 3px ${color.betterTint}` },
  cursor: { position: "absolute", top: 0, bottom: "20px", width: "1px", backgroundColor: color.fg3, pointerEvents: "none" },
  ticks: { position: "absolute", insetInline: 0, bottom: 0, display: "flex", justifyContent: "space-between", fontSize: t.xs, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  bars: { display: "flex", alignItems: "stretch", gap: "4px", height: "88px", touchAction: "pan-y", cursor: "crosshair" },
  col: { flex: "1 1 0", display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 },
  barBox: { flex: 1, display: "flex", alignItems: "flex-end" },
  barEl: { width: "100%", borderRadius: "4px", cornerShape: "round", backgroundColor: color.fg3, opacity: 0.55, transitionProperty: "height, opacity", transitionDuration: motion.glide, transitionTimingFunction: motion.easeOut },
  barToday: { backgroundColor: color.fg, opacity: 1 },
  barEarly: { opacity: 0.22 },
  barOn: { opacity: 1 },
  day: { textAlign: "center", fontSize: t.xs, color: color.fg3, lineHeight: "16px" },
  dayToday: { color: color.fg, fontWeight: t.w600 },
  rList: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: { default: space.s1, [media.phone]: space.s3 } },
  visit: { display: "grid", gridTemplateColumns: { default: "72px 148px 1fr", [media.phone]: "auto 1fr" }, columnGap: space.s3, rowGap: space.s1, alignItems: "baseline", paddingBlock: space.s1 },
  colPair: { display: "flex", flexDirection: { default: "column", [media.phone]: "row" }, gap: { default: 0, [media.phone]: space.s2 }, alignItems: "baseline" },
  min0: { minWidth: 0 },
  time: { fontSize: t.md, color: color.fg, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  source: { fontSize: t.md, fontWeight: t.w500, color: color.fg, overflowWrap: "anywhere" },
  meta: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  path: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", columnGap: space.s1, rowGap: space.s0, fontSize: t.md, lineHeight: t.lh, color: color.fg2, gridColumn: { default: "auto", [media.phone]: "1 / -1" } },
  link: { color: color.fg, textDecorationLine: "underline", textDecorationColor: { default: color.rule2, ":hover": color.fg }, textUnderlineOffset: "3px" },
  list: { listStyle: "none", margin: 0, padding: 0, marginInline: "-10px" },
  li: { display: "block" },
  row: { gap: space.s3, color: color.fg },
  plain: { cursor: "default" },
  name: { flex: 1, minWidth: 0, display: "grid", gap: "5px" },
  clamp2: { fontSize: t.md, lineHeight: t.lhTight, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" },
  clamp3: { overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" },
  track: { display: "block", height: "2px", borderRadius: shape.round },
  fill: { display: "block", height: "100%", borderRadius: shape.round, backgroundColor: color.fg3, opacity: 0.6, transitionProperty: "width", transitionDuration: motion.glide, transitionTimingFunction: motion.easeOut },
  share: { width: "3ch", textAlign: "end", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  n: { minWidth: "4.5ch", textAlign: "end", fontSize: t.md, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  empty: { margin: 0, fontSize: t.sm, color: color.fg3 },
  more: { alignSelf: "flex-start", marginInlineStart: "-14px" },
  split: { display: "flex", height: "10px", gap: "3px", marginBlock: space.s2 },
  phone: { display: "block", height: "100%", borderRadius: shape.round, backgroundColor: color.fg, transitionProperty: "width", transitionDuration: motion.glide },
  desk: { display: "block", flex: 1, height: "100%", borderRadius: shape.round, backgroundColor: color.fg3 },
  legend: { margin: 0, display: "grid", gap: space.s1 },
  leg: { display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: "32px" },
  legName: { display: "flex", alignItems: "center", gap: space.s2, fontSize: t.md, color: color.fg },
  key: { width: "8px", height: "8px", flex: "none", borderRadius: shape.round },
  keyPhone: { backgroundColor: color.fg },
  keyDesk: { backgroundColor: color.fg3 },
  legVal: { margin: 0, display: "flex", gap: space.s3, alignItems: "baseline" },
  table: { width: "100%", borderCollapse: "collapse" },
  th: { paddingBlock: space.s1, paddingInlineStart: space.s3, fontSize: t.sm, fontWeight: t.w500, color: color.fg3, textAlign: "end", whiteSpace: "nowrap" },
  left: { textAlign: "start", paddingInlineStart: 0, width: "100%" },
  wide: { display: { default: "table-cell", [media.phone]: "none" } },
  tr: { borderTopWidth: "1px", borderTopStyle: "solid", borderTopColor: color.edge },
  td: { paddingBlock: space.s2, paddingInlineStart: space.s3, fontSize: t.md, color: color.fg, verticalAlign: "baseline" },
  tdNum: { textAlign: "end", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: t.w500 },
  long: { display: { default: "inline", [media.phone]: "none" } },
  short: { display: { default: "none", [media.phone]: "inline" } },
  tLink: { color: color.fg, textDecoration: "none", ":hover": { textDecoration: "underline" } },
});
