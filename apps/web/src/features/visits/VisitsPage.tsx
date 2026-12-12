// /ops/visits: who is on the site, for its owner. Phone first: one column of cards that becomes a
// two-column grid on a desktop. Live figure on top, today and the trend next, then pages, stories,
// sources and devices for the chosen range. Refreshes every minute while the page is in view.
import { part, useGlide } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useEffect, useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { layout, space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { Logo } from "../brand/Logo";
import { ThemeSwitch } from "../shell/ThemeSwitch";
import { Breakdown } from "./Breakdown";
import { LiveCard, TodayCard, TrendCard } from "./Cards";
import { RecentVisits } from "./RecentVisits";
import { RANGES, TZ, type Range, type Visits } from "./report";

const API = "/api/ops/visits";
const EVERY = 60_000;
const RANGE_TEXT: Record<Range, string> = { today: "Today", "7d": "7 days", "30d": "30 days" };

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
        const r = await fetch(`${API}?range=${range}${sample}`, { credentials: "same-origin" });
        const body = await r.json<Visits | { missing: string }>();
        if (gone) return;
        setSt("missing" in body ? { missing: body.missing, loading: false } : { data: body, loading: false });
      } catch {
        if (!gone) setSt((p) => ({ ...p, failed: true, loading: false }));
      }
    };
    void read();
    const timer = setInterval(() => void read(), EVERY);
    const onShow = () => document.visibilityState === "visible" && void read();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      gone = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [range]);
  return st;
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

function RangeTabs({ range, onPick }: { range: Range; onPick: (r: Range) => void }) {
  const glide = useGlide("div", true);
  return (
    <div role="radiogroup" aria-label="Range" {...glide.on} {...stylex.props(part.track, glide.box)}>
      {glide.layer}
      {RANGES.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={r === range}
          onClick={() => onPick(r)}
          {...stylex.props(part.tab, r === range && part.on)}
        >
          {RANGE_TEXT[r]}
        </button>
      ))}
    </div>
  );
}

function Setup({ missing }: { missing: string }) {
  return (
    <section {...stylex.props(part.card, s.setup)}>
      <h2 {...stylex.props(s.h2)}>{missing === "read" ? "Couldn't read the counts" : "Counts aren't connected"}</h2>
      <p {...stylex.props(s.note)}>
        {missing === "read"
          ? "Cloudflare refused the read. Trying again in a minute."
          : "The Worker needs ANALYTICS_READ_TOKEN and ANALYTICS_ACCOUNT."}
      </p>
    </section>
  );
}

export function VisitsPage() {
  const [range, setRange] = useState<Range>("today");
  const { data, missing, failed, loading } = useVisits(range);
  return (
    <div data-scroll="page" {...stylex.props(part.docPage)}>
      <header {...stylex.props(part.docTop, s.top)}>
        <a href={localHref("/")} aria-label="Home" {...stylex.props(s.brand)}>
          <Logo />
        </a>
        <h1 {...stylex.props(s.title)}>Visitors</h1>
        <span {...stylex.props(s.updated)}>{data ? `${failed ? "Offline · " : ""}Updated ${clock(data.at)}` : ""}</span>
        <ThemeSwitch />
      </header>
      <main {...stylex.props(part.doc, s.pane)}>
        <div {...stylex.props(s.inner)}>
          {missing && <Setup missing={missing} />}
          {!missing && (
            <>
              <LiveCard live={data?.live} />
              <div {...stylex.props(s.hero)}>
                <TodayCard today={data?.today} />
                <TrendCard days={data?.days} range={range} {...(data?.since ? { since: data.since } : {})} />
              </div>
              <RecentVisits recent={data?.recent} />
              <div {...stylex.props(s.bar)}>
                <RangeTabs range={range} onPick={setRange} />
              </div>
              <div {...stylex.props(s.fade, loading && data?.range !== range && s.stale)}>
                <Breakdown data={data} />
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

const s = stylex.create({
  top: {
    height: layout.cmd,
    display: "flex",
    alignItems: "center",
    gap: space.s3,
    paddingInline: space.s4,
  },
  brand: { display: "flex", alignItems: "center", height: "30px", color: color.fg, textDecoration: "none" },
  title: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  updated: {
    marginInlineStart: "auto",
    fontSize: t.sm,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  pane: {
    marginInline: "auto",
    minHeight: { default: `calc(100% - ${layout.cmd} - ${shape.gutter})`, [media.phone]: `calc(100% - ${layout.cmd})` },
  },
  inner: {
    boxSizing: "border-box",
    maxWidth: "1040px",
    marginInline: "auto",
    padding: { default: space.s6, [media.phone]: space.s3 },
    display: "grid",
    gap: { default: space.s4, [media.phone]: space.s3 },
  },
  hero: {
    display: "grid",
    gridTemplateColumns: { default: "1fr 1fr", [media.phone]: "1fr" },
    gap: { default: space.s4, [media.phone]: space.s3 },
  },
  bar: { display: "flex", justifyContent: "flex-start", paddingTop: space.s2 },
  fade: { transitionProperty: "opacity", transitionDuration: motion.fade },
  stale: { opacity: 0.5 },
  setup: { display: "grid", gap: space.s1 },
  h2: { margin: 0, fontSize: t.md, fontWeight: t.w600 },
  note: { margin: 0, fontSize: t.sm, color: color.fg2 },
});
