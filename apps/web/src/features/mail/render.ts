// The shared look of every email Pier sends: one plain layout with inline styles (mail apps drop
// most style sheets and ignore CSS variables), the Pier logo on top, and the same footer. Images are
// static files on the site, the same URL for every reader, so loading them tells us nothing; there
// are no tracking pixels. Every email also goes as plain text.

/** Email paint: the site's values written out, since a mail app reads no variables. */
export const INK = {
  page: "#ffffff", // tokens-allow: email clients take plain colors (light panel)
  fg: "#12161b", // tokens-allow: light fg
  fg2: "#3b4350", // tokens-allow: light fg2
  fg3: "#56606c", // tokens-allow: light fg3
  rule: "#e0e4e9", // tokens-allow: light rule
  well: "#f4f6f8", // tokens-allow: light well
  solid: "#14181d", // tokens-allow: light solid
  onSolid: "#ffffff", // tokens-allow: light onSolid
  ice: "#1b68a6", // tokens-allow: light ice, the logo's waterline
} as const;

/** The dark theme's values, for mail apps that honor prefers-color-scheme (Apple Mail, Outlook). */
const DARK = {
  page: "#11151a", // tokens-allow: dark window
  fg: "#f3f5f7", // tokens-allow: dark fg
  fg2: "#d4dae0", // tokens-allow: dark fg2
  fg3: "#aeb7c1", // tokens-allow: dark fg3
  rule: "#2c343e", // tokens-allow: dark rule
  well: "#181d24", // tokens-allow: dark panel
  solid: "#eef1f4", // tokens-allow: dark solid
  onSolid: "#14181d", // tokens-allow: dark onSolid
} as const;

export const FONT = `'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', Helvetica, Arial, sans-serif`;

/** The logo files (public/email), drawn from packages/ui brand by scripts/brand/email-logo.ts. */
export const LOGO = { light: "/email/pier-logo.png", dark: "/email/pier-logo-dark.png", width: 104, height: 32 };

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Text made safe for HTML, attributes included. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

/** A solid button (a link: mail apps have no forms). */
export const button = (href: string, label: string) =>
  `<a href="${esc(href)}" class="pb" style="display:inline-block;background:${INK.solid};color:${INK.onSolid};padding:13px 24px;border-radius:24px;font-weight:600;font-size:16px;line-height:1.2;text-decoration:none">${esc(label)}</a>`;

/** A paragraph of body text. */
export const para = (html: string, extra = "") =>
  `<p class="p2" style="font-size:16px;line-height:1.55;color:${INK.fg2};margin:0 0 18px;${extra}">${html}</p>`;

/** The email's headline. */
export const headline = (text: string) =>
  `<h1 class="p1" style="font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-0.01em;color:${INK.fg};margin:0 0 14px">${esc(text)}</h1>`;

export interface Footer {
  /** Lines of plain text, already in the email's language. */
  lines: string[];
  /** Links under them: [label, href]. */
  links: [string, string][];
  /** A postal address, when one is configured (MAIL_POSTAL). */
  postal?: string;
  /** The public site's origin: with it the email carries the logo, linked home. */
  home?: string;
  /** The preview line mail apps show after the subject. */
  pre?: string;
}

const STYLE = `<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
html,body,td,p,a{-webkit-text-size-adjust:100%;text-size-adjust:100%}
@media (prefers-color-scheme:dark){
.pg{background:${DARK.page}!important}
.p1,.p1 a{color:${DARK.fg}!important}
.p2{color:${DARK.fg2}!important}
.p3,.p3 a{color:${DARK.fg3}!important}
.rl{border-color:${DARK.rule}!important}
.wl{background:${DARK.well}!important}
.pb{background:${DARK.solid}!important;color:${DARK.onSolid}!important}
.lk-l{display:none!important}
.lk-d{display:block!important;max-height:none!important;overflow:visible!important}
}
@media (max-width:480px){.px{padding-left:18px!important;padding-right:18px!important}h1.p1{font-size:23px!important}.th,.th img{width:96px!important;height:54px!important}.th{padding-right:12px!important}.rt{font-size:15px!important}}
</style>`;

/** The logo, a light and a dark file; mail apps that can't switch keep the light one. */
function logo(home: string): string {
  const img = (src: string, cls: string, hide: string) =>
    `<img class="${cls}" src="${esc(home + src)}" width="${LOGO.width}" height="${LOGO.height}" alt="Pier" style="display:block;border:0;width:${LOGO.width}px;height:${LOGO.height}px;${hide}">`;
  return (
    `<a href="${esc(home)}" style="display:inline-block;text-decoration:none">` +
    img(LOGO.light, "lk-l", "") +
    `<!--[if !mso]><!-->${img(LOGO.dark, "lk-d", "display:none;max-height:0;overflow:hidden")}<!--<![endif]-->` +
    `</a>`
  );
}

/** The email's whole HTML document around a body that is already HTML. */
export function emailHtml(lang: string, title: string, body: string, f: Footer): string {
  const links = f.links.map(([l, h]) => `<a href="${esc(h)}" style="color:${INK.fg3};text-decoration:underline">${esc(l)}</a>`).join(" &nbsp;·&nbsp; ");
  const foot = [...f.lines.map(esc), links, f.postal ? esc(f.postal) : ""].filter(Boolean).join("<br><br>");
  const pre = f.pre
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(f.pre)}${"&#8199;&#65279;&#847; ".repeat(40)}</div>`
    : "";
  const top = f.home ? `<div style="margin:0 0 28px">${logo(f.home)}</div>` : "";
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(title)}</title>${STYLE}</head>
<body class="pg" style="margin:0;padding:0;background:${INK.page};color:${INK.fg};font-family:${FONT};-webkit-text-size-adjust:100%">${pre}
<table role="presentation" class="pg" width="100%" cellpadding="0" cellspacing="0" style="background:${INK.page};border-collapse:collapse"><tr><td align="center">
<div class="px" style="max-width:600px;margin:0 auto;padding:32px 28px 40px;text-align:left">
${top}${body}
${foot ? `<div class="p3 rl" style="border-top:1px solid ${INK.rule};margin:36px 0 0;padding:18px 0 0;font-size:13px;line-height:1.6;color:${INK.fg3}">${foot}</div>` : ""}
</div></td></tr></table></body></html>`;
}

/** The same footer as plain text. */
export function footerText(f: Footer): string {
  return ["", "—", ...f.lines, ...f.links.map(([l, h]) => `${l}: ${h}`), ...(f.postal ? [f.postal] : [])].join("\n");
}
