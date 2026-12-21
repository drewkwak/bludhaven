// The Pier Watch weekly email for one building: hearings coming up, the city records that reached
// open data since the last email (quoted as the city wrote them, never an apartment number), and
// the open HPD violations. Nothing to say means no email.
import type { LotRecord } from "../dossier/lotRecords";
import type { MailLang } from "../mail/shape";
import { button, emailHtml, esc, footerText, INK, type Footer } from "../mail/render";
import { gist, GIST_LABEL } from "./gist";

/** The record lanes a Watch reports, in the order they are listed. */
export const WATCH_LANES = ["hpdviol", "ecb", "dobviol", "hpdcomp", "litig", "rodent", "bedbug"] as const;
export type WatchLane = (typeof WATCH_LANES)[number];

export interface NewRecord {
  lane: WatchLane;
  rec: LotRecord;
}
export interface Hearing {
  /** ISO day. */
  date: string;
  id: string;
  detail: string | null;
}
export interface DigestInput {
  lang: MailLang;
  place: string;
  /** The building's page, in the email's language. */
  page: string;
  /** ISO day the email is dated. */
  today: string;
  records: NewRecord[];
  hearings: Hearing[];
  open: Partial<Record<"C" | "B" | "A", number>> | null;
  footer: Footer;
  /**
   * Daily (Pro) emails: days before a hearing on which it alone earns an email. Unset (weekly): any
   * hearing within two weeks does.
   */
  remind?: readonly number[];
  /** Pro: a plain-language gist under each record, in Chinese emails. */
  explain?: boolean;
}

interface Words {
  lane: Record<WatchLane, string>;
  cls: Record<string, string>;
  subjectNew: (place: string, n: number) => string;
  subjectHearing: (place: string, day: string) => string;
  lead: (n: number) => string;
  leadQuiet: string;
  coming: string;
  hearing: string;
  hearingNote: string;
  fresh: string;
  stillOpen: string;
  openLine: (n: number, parts: string) => string;
  openPart: (n: number, cls: string) => string;
  noOpen: string;
  seeAll: string;
  late: string;
  latePro: string;
  why: (place: string) => string;
  pro: string;
  manage: string;
  stop: string;
  change: string;
}

const W: Record<MailLang, Words> = {
  en: {
    lane: {
      hpdviol: "HPD violation",
      ecb: "DOB summons (ECB)",
      dobviol: "DOB violation",
      hpdcomp: "HPD complaint",
      litig: "Housing court case",
      rodent: "Rat inspection",
      bedbug: "Bedbug filing",
    },
    cls: {
      C: "Class C, immediately hazardous",
      B: "Class B, hazardous",
      A: "Class A, non-hazardous",
      I: "Class I, order",
    },
    subjectNew: (p, n) => `${p}: ${n} new city ${n === 1 ? "record" : "records"}`,
    subjectHearing: (p, d) => `${p}: hearing ${d}`,
    lead: (n) => `${n} new city ${n === 1 ? "record" : "records"} since the last email.`,
    leadQuiet: "No new city records since the last email.",
    coming: "Coming up",
    hearing: "OATH hearing",
    hearingNote: "Date as listed in city records. OATH’s summons lookup has the time and place.",
    fresh: "New",
    stillOpen: "Still open",
    openLine: (n, parts) => `${n} HPD ${n === 1 ? "violation" : "violations"} (${parts})`,
    openPart: (n, c) => `${n} Class ${c}`,
    noOpen: "No open HPD violations.",
    seeAll: "See every record",
    late: "City records reach open data a few days after they’re filed. Pier checks every morning and writes on Mondays when something is new or a hearing is near.",
    latePro: "City records reach open data a few days after they’re filed. With Pro, Pier writes the morning they appear, and before a hearing.",
    pro: "Get them the next morning with Pro, $12 a month",
    manage: "Manage Pro",
    why: (p) => `You watch ${p} on Pier.`,
    stop: "Stop watching",
    change: "Change building",
  },
  es: {
    lane: {
      hpdviol: "Violación de HPD",
      ecb: "Citación del DOB (ECB)",
      dobviol: "Violación del DOB",
      hpdcomp: "Queja a HPD",
      litig: "Caso en la corte de vivienda",
      rodent: "Inspección de ratas",
      bedbug: "Informe de chinches",
    },
    cls: { C: "Clase C, peligro inmediato", B: "Clase B, peligrosa", A: "Clase A, no peligrosa", I: "Clase I, orden" },
    subjectNew: (p, n) => `${p}: ${n} ${n === 1 ? "registro nuevo" : "registros nuevos"} de la ciudad`,
    subjectHearing: (p, d) => `${p}: audiencia el ${d}`,
    lead: (n) => `${n} ${n === 1 ? "registro nuevo" : "registros nuevos"} de la ciudad desde el último correo.`,
    leadQuiet: "No hay registros nuevos de la ciudad desde el último correo.",
    coming: "Próximamente",
    hearing: "Audiencia de OATH",
    hearingNote: "Fecha según los registros de la ciudad. La búsqueda de citaciones de OATH tiene la hora y el lugar.",
    fresh: "Nuevo",
    stillOpen: "Siguen abiertas",
    openLine: (n, parts) => `${n} ${n === 1 ? "violación" : "violaciones"} de HPD (${parts})`,
    openPart: (n, c) => `${n} de clase ${c}`,
    noOpen: "No hay violaciones abiertas de HPD.",
    seeAll: "Ver todos los registros",
    late: "Los registros llegan a los datos abiertos de la ciudad unos días después de presentarse. Pier revisa cada mañana y escribe los lunes cuando hay algo nuevo o una audiencia cerca.",
    latePro: "Los registros llegan a los datos abiertos de la ciudad unos días después de presentarse. Con Pro, Pier te escribe la mañana en que aparecen y antes de cada audiencia.",
    pro: "Recíbelos a la mañana siguiente con Pro, $12 al mes",
    manage: "Administrar Pro",
    why: (p) => `Sigues ${p} en Pier.`,
    stop: "Dejar de seguir",
    change: "Cambiar de edificio",
  },
  "zh-hans": {
    lane: {
      hpdviol: "HPD违规",
      ecb: "DOB传票（ECB）",
      dobviol: "DOB违规",
      hpdcomp: "HPD投诉",
      litig: "房屋法庭案件",
      rodent: "鼠患检查",
      bedbug: "臭虫报告",
    },
    cls: { C: "C类（紧急危险）", B: "B类（危险）", A: "A类（非危险）", I: "I类（命令）" },
    subjectNew: (p, n) => `${p}：${n}条市政府新记录`,
    subjectHearing: (p, d) => `${p}：${d}听证`,
    lead: (n) => `上封邮件以来，市政府有${n}条新记录。`,
    leadQuiet: "上封邮件以来，市政府没有新记录。",
    coming: "即将到来",
    hearing: "OATH听证",
    hearingNote: "日期以市政府记录为准。具体时间和地点请查OATH传票查询。",
    fresh: "新增",
    stillOpen: "仍未结",
    openLine: (n, parts) => `HPD违规${n}条（${parts}）`,
    openPart: (n, c) => `${c}类${n}条`,
    noOpen: "没有未结的HPD违规。",
    seeAll: "查看全部记录",
    late: "市政府的记录通常在登记几天后才出现在公开数据里。Pier每天早上检查，有新记录或听证临近时，周一发邮件给您。",
    latePro: "市政府的记录通常在登记几天后才出现在公开数据里。订阅Pro后，记录出现的当天早上和每次听证之前，Pier都会发邮件给您。",
    pro: "订阅Pro：第二天早上就收到，每条附中文说明，每月12美元",
    manage: "管理Pro",
    why: (p) => `您在Pier关注了${p}。`,
    stop: "取消关注",
    change: "换一栋楼",
  },
  "zh-hant": {
    lane: {
      hpdviol: "HPD違規",
      ecb: "DOB傳票（ECB）",
      dobviol: "DOB違規",
      hpdcomp: "HPD投訴",
      litig: "房屋法庭案件",
      rodent: "鼠患檢查",
      bedbug: "臭蟲報告",
    },
    cls: { C: "C類（緊急危險）", B: "B類（危險）", A: "A類（非危險）", I: "I類（命令）" },
    subjectNew: (p, n) => `${p}：${n}條市政府新記錄`,
    subjectHearing: (p, d) => `${p}：${d}聽證`,
    lead: (n) => `上封郵件以來，市政府有${n}條新記錄。`,
    leadQuiet: "上封郵件以來，市政府沒有新記錄。",
    coming: "即將到來",
    hearing: "OATH聽證",
    hearingNote: "日期以市政府記錄為準。具體時間和地點請查OATH傳票查詢。",
    fresh: "新增",
    stillOpen: "仍未結",
    openLine: (n, parts) => `HPD違規${n}條（${parts}）`,
    openPart: (n, c) => `${c}類${n}條`,
    noOpen: "沒有未結的HPD違規。",
    seeAll: "查看全部記錄",
    late: "市政府的記錄通常在登記幾天後才出現在公開數據裡。Pier每天早上檢查，有新記錄或聽證臨近時，週一發郵件給您。",
    latePro: "市政府的記錄通常在登記幾天後才出現在公開數據裡。訂閱Pro後，記錄出現的當天早上和每次聽證之前，Pier都會發郵件給您。",
    pro: "訂閱Pro：第二天早上就收到，每條附中文說明，每月12美元",
    manage: "管理Pro",
    why: (p) => `您在Pier關注了${p}。`,
    stop: "取消關注",
    change: "換一棟樓",
  },
};

const INTL: Record<MailLang, string> = { en: "en-US", es: "es-US", "zh-hans": "zh-Hans-US", "zh-hant": "zh-Hant-US" };
/** An ISO day as the email's language writes it: "Tue, Jan 6, 2027". */
export const dayText = (iso: string, lang: MailLang, year = true) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(INTL[lang], {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(year ? { year: "numeric" } : {}),
  });

/** Hearings worth a line: from today through the next 60 days, soonest first. */
export const upcoming = (hs: readonly Hearing[], today: string) => {
  const until = new Date(Date.parse(`${today}T12:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
  return hs.filter((h) => h.date >= today && h.date <= until).sort((a, b) => a.date.localeCompare(b.date));
};
/** A hearing within two weeks sends an email even in a week with no new records. */
const near = (hs: readonly Hearing[], today: string) =>
  hs.some((h) => h.date <= new Date(Date.parse(`${today}T12:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10));

/** Whole days from one ISO day to another. */
const daysTo = (today: string, day: string) =>
  Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
/** Pro's hearing reminders: a week before, and the day before. */
export const PRO_REMIND = [7, 1] as const;

const P = (x: string, style = "") =>
  `<p style="font-size:15px;line-height:1.5;color:${INK.fg2};margin:0 0 6px;${style}">${x}</p>`;
const H2 = (x: string) => `<p style="font-size:13px;font-weight:600;color:${INK.fg3};margin:24px 0 8px">${esc(x)}</p>`;
const card = (inner: string, well = false) =>
  `<div style="border:1px solid ${INK.rule};border-radius:12px;padding:12px 14px;margin:0 0 8px;${well ? `background:${INK.well};` : ""}">${inner}</div>`;
const small = (x: string) => `<p style="font-size:13px;color:${INK.fg3};margin:0 0 3px">${esc(x)}</p>`;
const quote = (x: string) =>
  `<p style="font-size:13px;line-height:1.45;color:${INK.fg2};margin:0 0 4px;font-family:ui-monospace,Menlo,monospace">“${esc(x)}”</p>`;

/** One record's lines: what it is, the city's words, and its status. */
/** Pro's plain-language gist of a record, as one line, in Chinese emails only. */
function gistLine(r: NewRecord, lang: MailLang): string[] {
  if (lang !== "zh-hans" && lang !== "zh-hant") return [];
  const g = gist(r.lane, r.rec, lang);
  return g.length ? [`${GIST_LABEL[lang]}：${g.join("")}`] : [];
}

function recordParts(r: NewRecord, w: Words, lang: MailLang, explain = false): { head: string; body: string[] } {
  const { rec } = r;
  const cls = r.lane === "hpdviol" && rec.type ? (w.cls[rec.type] ?? rec.type) : null;
  const head = [dayText(rec.date, lang, false), w.lane[r.lane], cls ?? (r.lane === "hpdcomp" ? null : rec.type)]
    .filter(Boolean)
    .join(" · ");
  const body: string[] = [];
  if (r.lane === "hpdcomp") body.push([rec.type, rec.detail].filter(Boolean).join(" · "));
  else if (rec.detail) body.push(`“${rec.detail}”`);
  if (explain) body.push(...gistLine(r, lang));
  const tail = [rec.id && r.lane !== "bedbug" ? `#${rec.id}` : null, rec.status].filter(Boolean).join(" · ");
  if (tail) body.push(tail);
  return { head, body };
}

/** The open HPD violations as one line, or null when the count isn't published. */
function openLine(open: DigestInput["open"], w: Words, lang: MailLang): string | null {
  if (open == null) return null;
  const parts = (["C", "B", "A"] as const).flatMap((c) => {
    const n = open[c] ?? 0;
    return n > 0 ? [{ c, n }] : [];
  });
  const total = parts.reduce((a, p) => a + p.n, 0);
  if (!total) return w.noOpen;
  return w.openLine(total, parts.map((p) => w.openPart(p.n, p.c)).join(lang.startsWith("zh") ? "，" : ", "));
}

/** The "Coming up" section: HTML and text lines. */
function hearingsPart(hs: readonly Hearing[], w: Words, lang: MailLang): [string, string[]] {
  if (!hs.length) return ["", []];
  let html = H2(w.coming);
  const text = ["", w.coming];
  for (const h of hs) {
    const head = `${dayText(h.date, lang)} · ${w.hearing}`;
    html += card(
      `${small(head)}<p style="font-size:16px;font-weight:600;margin:0 0 4px">${esc(w.lane.ecb)} #${esc(h.id)}</p>${h.detail ? quote(h.detail) : ""}${small(w.hearingNote)}`,
      true,
    );
    text.push(`${head}: ${w.lane.ecb} #${h.id}`, ...(h.detail ? [`“${h.detail}”`] : []), w.hearingNote);
  }
  return [html, text];
}

/** One body line of a record card: the city's words quoted, the status small, a complaint's kind bold. */
const bodyLine = (b: string, last: boolean) => {
  if (b.startsWith("“")) return quote(b.slice(1, -1));
  return last ? small(b) : P(esc(b), "font-weight:600");
};

/** The "New" section: HTML and text lines. */
function recordsPart(recs: readonly NewRecord[], w: Words, lang: MailLang, explain = false): [string, string[]] {
  if (!recs.length) return ["", []];
  let html = H2(w.fresh);
  const text = ["", w.fresh];
  for (const r of recs) {
    const { head, body } = recordParts(r, w, lang, explain);
    html += card(`${small(head)}${body.map((b, i) => bodyLine(b, i === body.length - 1)).join("")}`);
    text.push(head, ...body);
  }
  return [html, text];
}

/** The email, or undefined when there is nothing new and no hearing within two weeks. */
export function digest(d: DigestInput): { subject: string; html: string; text: string } | undefined {
  const w = W[d.lang];
  const hs = upcoming(d.hearings, d.today);
  const due = d.remind ? hs.some((h) => d.remind?.includes(daysTo(d.today, h.date)) === true) : near(hs, d.today);
  if (!d.records.length && !due) return undefined;
  const order = (l: WatchLane) => WATCH_LANES.indexOf(l);
  const recs = [...d.records].sort((a, b) => b.rec.date.localeCompare(a.rec.date) || order(a.lane) - order(b.lane));
  const subject = recs.length
    ? w.subjectNew(d.place, recs.length)
    : w.subjectHearing(d.place, dayText(hs[0]?.date ?? d.today, d.lang, false));
  const lead = recs.length ? w.lead(recs.length) : w.leadQuiet;
  const open = openLine(d.open, w, d.lang);
  const [hHtml, hText] = hearingsPart(hs, w, d.lang);
  const [rHtml, rText] = recordsPart(recs, w, d.lang, d.explain === true);
  let html = `<p style="font-size:13px;color:${INK.fg3};margin:0 0 4px">${esc(dayText(d.today, d.lang))}</p>`;
  html += `<h1 style="font-size:22px;margin:0 0 4px;color:${INK.fg}">${esc(d.place)}</h1>${P(esc(lead), "margin:0 0 8px")}${hHtml}${rHtml}`;
  const text = [d.place, lead, ...hText, ...rText];
  if (open) {
    html += H2(w.stillOpen) + P(esc(open));
    text.push("", w.stillOpen, open);
  }
  html += `<div style="height:16px"></div>${button(d.page, w.seeAll)}`;
  text.push("", `${w.seeAll}: ${d.page}`);
  return { subject, html: emailHtml(d.lang, subject, html, d.footer), text: text.join("\n") + footerText(d.footer) };
}

/** The footer every Watch email carries, in its language. */
export function watchFooter(f: {
  lang: MailLang;
  place: string;
  stop: string;
  page: string;
  postal?: string;
  /** Where to get Pro (an address that doesn't pay yet, while Pro is offered). */
  pro?: string;
  /** Where a Pro subscriber manages or cancels it. */
  manage?: string;
}): Footer {
  const w = W[f.lang];
  const links: [string, string][] = [];
  if (f.pro !== undefined) links.push([w.pro, f.pro]);
  links.push([w.stop, f.stop], [w.change, f.page]);
  if (f.manage !== undefined) links.push([w.manage, f.manage]);
  return {
    lines: [f.manage === undefined ? w.late : w.latePro, w.why(f.place)],
    links,
    ...(f.postal ? { postal: f.postal } : {}),
  };
}
