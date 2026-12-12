// The shared look of every email Pier sends: one light, plain layout with inline styles (mail apps
// drop style sheets and ignore CSS variables), no images, no tracking pixels, and the same footer.
// Every email also goes as plain text.

/** Email paint: the light theme's values written out, since a mail app reads no variables. */
export const INK = {
  page: "#ffffff", // tokens-allow: email clients take plain colors (light panel)
  fg: "#12161b", // tokens-allow: light fg
  fg2: "#3b4350", // tokens-allow: light fg2
  fg3: "#56606c", // tokens-allow: light fg3
  rule: "#e0e4e9", // tokens-allow: light rule
  well: "#f4f6f8", // tokens-allow: light well
  solid: "#14181d", // tokens-allow: light solid
  onSolid: "#ffffff", // tokens-allow: light onSolid
} as const;

export const FONT = `-apple-system, BlinkMacSystemFont, 'Hanken Grotesk', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif`;

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Text made safe for HTML, attributes included. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

/** A full-width-ish solid button (a link: mail apps have no forms). */
export const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${INK.solid};color:${INK.onSolid};padding:11px 20px;border-radius:22px;font-weight:600;font-size:15px;text-decoration:none">${esc(label)}</a>`;

export interface Footer {
  /** Lines of plain text, already in the email's language. */
  lines: string[];
  /** Links under them: [label, href]. */
  links: [string, string][];
  /** A postal address, when one is configured (MAIL_POSTAL). */
  postal?: string;
}

/** The email's whole HTML document around a body that is already HTML. */
export function emailHtml(lang: string, title: string, body: string, f: Footer): string {
  const links = f.links.map(([l, h]) => `<a href="${esc(h)}" style="color:${INK.fg}">${esc(l)}</a>`).join(" · ");
  const foot = [...f.lines.map(esc), links, f.postal ? esc(f.postal) : ""].filter(Boolean).join("<br><br>");
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${INK.page};color:${INK.fg};font-family:${FONT}">
<div style="max-width:560px;margin:0 auto;padding:24px 22px 32px">
<p style="font-weight:700;letter-spacing:0.08em;font-size:14px;margin:0 0 20px">PIER</p>
${body}
${foot ? `<div style="border-top:1px solid ${INK.rule};margin:28px 0 0;padding:14px 0 0;font-size:12.5px;line-height:1.55;color:${INK.fg3}">${foot}</div>` : ""}
</div></body></html>`;
}

/** The same footer as plain text. */
export function footerText(f: Footer): string {
  return ["", "—", ...f.lines, ...f.links.map(([l, h]) => `${l}: ${h}`), ...(f.postal ? [f.postal] : [])].join("\n");
}
