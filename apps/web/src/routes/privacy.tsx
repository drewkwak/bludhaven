// /privacy: what the site keeps about visits and questions (ADR 0017), in plain words. Static.
import * as stylex from "@stylexjs/stylex";
import { Logo } from "../features/brand/Logo";
import { createFileRoute } from "@tanstack/react-router";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { seoHead, siteOf } from "../features/seo/head";

export const Route = createFileRoute("/privacy")({
  head: ({ matches }) => seoHead(siteOf(matches), {
    title: "Privacy",
    description: "What Pier keeps about visits and questions: redacted questions and counts, for three months, with no cookies for tracking, no accounts, no third-party trackers and no tracking ads.",
    path: "/privacy",
  }),
  component: Privacy,
});

const ITEMS: [string, string, string?][] = [
  ["Your questions, redacted", "We keep each question typed into the command line, and what became of it, so we can see what people want and what the site can't answer yet. Before anything is stored, email addresses, phone numbers, links, apartment numbers, house numbers with their street, long numbers and people's names are replaced with tags like [address] or [name]. House numbers are removed too. A place is kept only as its census tract, neighborhood, ZIP or borough, never a building: a searched address is counted as \"a building in Astoria\", with no address kept. Our private report shows what was searched only once at least five different visitors searched it."],
  ["Counts of what happens", "Page views by kind of page (a tract page, not which tract), a few clicks on answers (a follow-up, a row opened), and page speed (Core Web Vitals). Visits to place and building pages are also counted by the neighborhood they are in, never the building, with nothing to tie one visit to another, so we can tell a local sponsor how many people look at their area. Nothing about your device beyond whether the screen is phone-sized."],
  ["No tracking cookies, no accounts", "Ask sets one cookie, for a day, so its fair-use limits work. Questions from that cookie are grouped by a hash that changes every day, so no one can be followed from one day to the next. Without it, a search is counted toward a visitor by a secret hash of your connection that also changes every day. We don't store IP addresses, browsers or where you came from."],
  ["Three months, then gone", "Rows are kept in Cloudflare's Analytics Engine for three months and then deleted automatically. Our private report holds only counts and redacted questions, and each one replaces the last."],
  ["How the site is paid for", "There may be one sponsor line in the sidebar and, on building pages, one renters-insurance offer marked Sponsored; we earn a fee if you sign up through it. Both are plain text and a link. The sponsor line is fetched by our server, so your browser never loads an ad network's script, image or cookie, and the network is not sent your IP address or browser. Ads are never from landlords, brokers or property managers. Opening an ad's link takes you to the advertiser's site, where their own policy applies. You can also chip in directly.", "ads"],
  ["No one else", "No third-party trackers, tracking ads or analytics companies. The data stays in our Cloudflare account, and the code that does all this is open source."],
];

function Privacy() {
  return (
    <div {...stylex.props(s.page)}>
      <header {...stylex.props(s.top)}>
        <a href="/" {...stylex.props(s.brand)}><Logo /></a>
        <span {...stylex.props(s.crumb)}>Privacy</span>
      </header>
      <main {...stylex.props(s.main)}>
        <h1 {...stylex.props(s.h1)}>What we keep</h1>
        <p {...stylex.props(s.lede)}>This site is about places, not people. Here is everything it keeps about visits and questions.</p>
        {ITEMS.map(([h, p, id]) => (
          <section key={h} id={id} {...stylex.props(s.item)}>
            <h2 {...stylex.props(s.h2)}>{h}</h2>
            <p {...stylex.props(s.p)}>{p}</p>
          </section>
        ))}
      </main>
    </div>
  );
}

const s = stylex.create({
  page: { height: "100%", overflow: "auto", backgroundColor: color.panel },
  top: { height: "62px", display: "flex", alignItems: "center", gap: "24px", paddingInline: "16px", borderBottom: `1px solid ${color.rule}`, position: "sticky", top: 0, backgroundColor: color.panel },
  brand: { display: "flex", alignItems: "center", gap: "10px", fontWeight: t.w600, fontSize: t.md, color: color.fg, textDecoration: "none" },
  crumb: { color: color.fg3, fontSize: t.sm },
  main: { maxWidth: "680px", marginInline: "auto", paddingInline: "20px", paddingBlock: "32px 64px" },
  h1: { fontSize: t.xl, fontWeight: t.w600, letterSpacing: t.trackTitle, marginBlock: "0 6px" },
  lede: { color: color.fg2, fontSize: t.lg, lineHeight: t.lhLede, marginBlock: "0 20px" },
  item: { paddingBlock: "16px", borderBottom: `1px solid ${color.rule}` },
  h2: { fontSize: t.lg, fontWeight: t.w500, marginBlock: "0 6px", color: color.fg },
  p: { margin: 0, color: color.fg2, lineHeight: t.lhLede },
});
