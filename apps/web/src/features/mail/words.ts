// The words of the confirmation email and the confirm and unsubscribe pages, in each email
// language. Server-side text, so a table here rather than the app's messages. The zh-hant entries
// are scripts/i18n/zh-hant.ts's conversion of the zh-hans ones.
import type { List, MailLang } from "./shape";

export interface ConfirmWords {
  subject: (what: string) => string;
  lead: (what: string) => string;
  button: string;
  replaces: (before: string) => string;
  ignore: string;
}
export interface PageWords {
  confirmTitle: string;
  confirmButton: string;
  confirmLead: (what: string) => string;
  expired: string;
  unsubTitle: string;
  unsubLead: (what: string) => string;
  unsubButton: string;
  unsubDone: string;
  back: string;
}

/** What a list's email is about, named for one subscriber: a Watch's building, or the letter. */
export const WHAT: Record<MailLang, (list: List, place: string) => string> = {
  en: (l, p) => (l === "watch" ? `new city records at ${p}` : "Pier’s weekly stories"),
  es: (l, p) => (l === "watch" ? `los nuevos registros de la ciudad en ${p}` : "las historias semanales de Pier"),
  "zh-hans": (l, p) => (l === "watch" ? `${p}的市政府新记录` : "Pier每周报道"),
  "zh-hant": (l, p) => (l === "watch" ? `${p}的市政府新記錄` : "Pier每週報道"),
};

export const CONFIRM: Record<MailLang, ConfirmWords> = {
  en: {
    subject: (w) => `Confirm: ${w}`,
    lead: (w) => `Tap below to get a weekly email about ${w}.`,
    button: "Confirm",
    replaces: (b) => `This replaces your watch on ${b}. Free covers one building per email.`,
    ignore: "Didn’t ask for this? Ignore this email and nothing more will be sent.",
  },
  es: {
    subject: (w) => `Confirma: ${w}`,
    lead: (w) => `Toca abajo para recibir cada semana un correo sobre ${w}.`,
    button: "Confirmar",
    replaces: (b) => `Esto reemplaza tu seguimiento de ${b}. Gratis para un edificio por correo.`,
    ignore: "¿No lo pediste? Ignora este correo y no te enviaremos nada más.",
  },
  "zh-hans": {
    subject: (w) => `请确认：${w}`,
    lead: (w) => `点击下方按钮，每周收到关于${w}的邮件。`,
    button: "确认",
    replaces: (b) => `这会取代您对${b}的关注。每个邮箱可免费关注一栋楼。`,
    ignore: "如果不是您本人申请，请忽略这封邮件，我们不会再发送。",
  },
  "zh-hant": {
    subject: (w) => `請確認：${w}`,
    lead: (w) => `點擊下方按鈕，每週收到關於${w}的郵件。`,
    button: "確認",
    replaces: (b) => `這會取代您對${b}的關注。每個郵箱可免費關注一棟樓。`,
    ignore: "如果不是您本人申請，請忽略這封郵件，我們不會再發送。",
  },
};

export const PAGE: Record<MailLang, PageWords> = {
  en: {
    confirmTitle: "Confirm your email",
    confirmButton: "Confirm",
    confirmLead: (w) => `You’ll get a weekly email about ${w}.`,
    expired: "This link has expired or was already used. Sign up again from the page.",
    unsubTitle: "Unsubscribe",
    unsubLead: (w) => `Stop emails about ${w}.`,
    unsubButton: "Unsubscribe",
    unsubDone: "Unsubscribed. Nothing more will be sent.",
    back: "Back to Pier",
  },
  es: {
    confirmTitle: "Confirma tu correo",
    confirmButton: "Confirmar",
    confirmLead: (w) => `Recibirás cada semana un correo sobre ${w}.`,
    expired: "Este enlace venció o ya se usó. Suscríbete otra vez desde la página.",
    unsubTitle: "Cancelar suscripción",
    unsubLead: (w) => `Dejar de recibir correos sobre ${w}.`,
    unsubButton: "Cancelar suscripción",
    unsubDone: "Listo. No te enviaremos nada más.",
    back: "Volver a Pier",
  },
  "zh-hans": {
    confirmTitle: "确认邮箱",
    confirmButton: "确认",
    confirmLead: (w) => `您将每周收到关于${w}的邮件。`,
    expired: "链接已过期或已使用。请回到页面重新订阅。",
    unsubTitle: "退订",
    unsubLead: (w) => `不再接收关于${w}的邮件。`,
    unsubButton: "退订",
    unsubDone: "已退订，不会再发送邮件。",
    back: "返回Pier",
  },
  "zh-hant": {
    confirmTitle: "確認郵箱",
    confirmButton: "確認",
    confirmLead: (w) => `您將每週收到關於${w}的郵件。`,
    expired: "鏈接已過期或已使用。請回到頁面重新訂閱。",
    unsubTitle: "退訂",
    unsubLead: (w) => `不再接收關於${w}的郵件。`,
    unsubButton: "退訂",
    unsubDone: "已退訂，不會再發送郵件。",
    back: "返回Pier",
  },
};
