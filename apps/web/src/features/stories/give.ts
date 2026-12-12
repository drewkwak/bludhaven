// The one line near the end of every story that asks readers to chip in (ADR 0030). Each story marks
// its place with an empty `<p data-give></p>` in its own text column, so the line is a paragraph in
// the story's own type, color and link style: no box, banner or popup. The Worker fills it when the
// site takes donations and drops it when it doesn't. With Stripe Checkout, "Chip in $5" opens
// Checkout for $5 straight away (POST /api/v1/donate, the call the donate page makes); "another
// amount", or a failed call, opens the donate page.
import type { Money } from "../money/config";

/** Where a story wants its line: an empty paragraph. test/story.test.ts holds every story to one. */
export const GIVE_MARK = "<p data-give></p>";

/** The gift the line's first link starts, in cents. */
export const GIVE_CENTS = 500;

/** The line's words, as the reader sees them. */
export const GIVE_TEXT = "Pier is free for every New Yorker: no paywall, no ads. Reader donations keep it that way.";

// A story that colors its links keeps its color; one that leaves them to the browser gets its own text color.
const STYLE = "<style>:where([data-give]) a{color:inherit}[data-give] a{white-space:nowrap}</style>";

// Opens Checkout for the line's amount; any failure falls back to the link's own address, the donate page.
// Stories are English pages outside the app, so these loads need no language prefix (localHref).
const CHECKOUT =
  `<script>(()=>{var a=document.querySelector("[data-give] a[data-cents]");if(!a)return;` +
  `a.addEventListener("click",function(ev){if(ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.button)return;ev.preventDefault();` +
  `fetch("/api/v1/donate",{method:"POST",headers:{"content-type":"application/json"},` +
  `body:JSON.stringify({cents:+a.dataset.cents,every:"once",lang:"en"})})` +
  `.then(function(r){return r.ok?r.json():null}).then(function(x){var u=x&&x.url;` +
  `location.href=typeof u==="string"&&u.indexOf("https://checkout.stripe.com/")===0?u:a.href})` +
  `.catch(function(){location.href=a.href})})})()</script>`;

/** The story page with its donation line filled in, or with the empty mark taken out when the site takes no gifts. */
export function withGive(html: string, donate: Money["donate"]): string {
  if (!donate) return html.replace(GIVE_MARK, "");
  const checkout = donate === "checkout";
  const line =
    `<p data-give>${GIVE_TEXT} <a href="/donate"${checkout ? ` data-cents="${GIVE_CENTS}"` : ""}>Chip in $5</a> ` +
    `or <a href="/donate">another amount</a>.</p>${STYLE}${checkout ? CHECKOUT : ""}`;
  return html.replace(GIVE_MARK, line);
}
