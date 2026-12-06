// The private suggestion inbox page (/ops/inbox): plain HTML with forms and no script, so it needs
// no build and works in any browser. System colors only, so it follows the OS theme.
import { STATUSES, type Status, type Suggestion } from "./shape";

export const INBOX_PATH = "/ops/inbox";
export type View = Status | "open";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const when = (at: number) =>
  new Date(at).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }) + " ET";

const CSS = `:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:880px;margin:0 auto;padding:24px 16px;background:Canvas;color:CanvasText}
nav{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 20px}nav a{padding:4px 12px;border-radius:999px;border:1px solid GrayText;color:inherit;text-decoration:none}nav a[aria-current]{background:CanvasText;color:Canvas}
article{border:1px solid GrayText;border-radius:12px;padding:12px 16px;margin:0 0 12px}.meta{color:GrayText;font-size:13px;display:flex;flex-wrap:wrap;gap:12px}
.text{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0}form{display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap}textarea{flex:1;min-width:200px;font:inherit;min-height:2.4em}select,button{font:inherit}`;

export function inboxHtml(view: View, rows: Suggestion[], counts: Partial<Record<Status, number>>): string {
  const tab = (v: View, n: number) =>
    `<a href="${INBOX_PATH}?s=${v}"${v === view ? ` aria-current="page"` : ""}>${v} ${n}</a>`;
  const open = (counts.new ?? 0) + (counts.planned ?? 0);
  const row = (
    r: Suggestion,
  ) => `<article><div class="meta"><span>${when(r.at)}</span><span>${r.kind}</span><span>${r.lang}</span>${r.page ? `<a href="${esc(r.page)}">${esc(r.page)}</a>` : ""}${r.contact ? `<span>${esc(r.contact)}</span>` : ""}</div>
<p class="text">${esc(r.text)}</p><form method="post" action="${INBOX_PATH}?s=${view}"><input type="hidden" name="id" value="${esc(r.id)}">
<select name="status" aria-label="Status">${STATUSES.map((s) => `<option${s === r.status ? " selected" : ""}>${s}</option>`).join("")}</select>
<textarea name="note" aria-label="Note" placeholder="Note">${esc(r.note)}</textarea><button>Save</button></form></article>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Suggestions · ops</title><style>${CSS}</style></head><body><h1>Suggestions</h1>
<nav>${tab("open", open)}${STATUSES.map((s) => tab(s, counts[s] ?? 0)).join("")}</nav>
${rows.map(row).join("") || `<p class="meta">Nothing here.</p>`}</body></html>`;
}
