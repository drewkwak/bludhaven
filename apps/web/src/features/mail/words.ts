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

/** The weekly letter's confirmation email, which also shows the latest stories. */
export interface LetterConfirmWords {
  subject: string;
  pre: string;
  headline: string;
  lead: string;
  button: string;
  latest: string;
  ignore: string;
  /** For an address that is already subscribed: no button, a way out instead. */
  alreadySubject: string;
  alreadyHeadline: string;
  alreadyLead: string;
  stop: string;
}
export const LETTER_CONFIRM: Record<MailLang, LetterConfirmWords> = {
  en: {
    subject: "Confirm your email for Pier’s stories",
    pre: "One tap, then one email on Saturdays when there’s a new story.",
    headline: "One tap and you’re in",
    lead: "Pier reads hundreds of New York City datasets, from 311 calls to building violations to crash reports. When one turns up something surprising, we write it up. Confirm and you’ll get those stories on Saturday morning. In a week with nothing new, we don’t write.",
    button: "Confirm my email",
    latest: "Latest from Pier",
    ignore: "Didn’t sign up? Ignore this email and you won’t hear from us. The link works for 7 days.",
    alreadySubject: "You’re already getting Pier’s stories",
    alreadyHeadline: "You’re already on the list",
    alreadyLead: "This address already gets Pier’s new stories on Saturday morning, so there’s nothing to confirm. To stop them, unsubscribe below.",
    stop: "Unsubscribe",
  },
  es: {
    subject: "Confirma tu correo para las historias de Pier",
    pre: "Un toque, y luego un correo los sábados cuando haya una historia nueva.",
    headline: "Un toque y listo",
    lead: "Pier analiza cientos de bases de datos de Nueva York, desde llamadas al 311 hasta infracciones de edificios y choques. Cuando una revela algo sorprendente, lo contamos. Confirma y recibirás esos reportajes el sábado por la mañana. Si en una semana no hay nada nuevo, no escribimos.",
    button: "Confirmar mi correo",
    latest: "Lo último de Pier",
    ignore: "¿No te suscribiste? Ignora este correo y no sabrás más de nosotros. El enlace vale por 7 días.",
    alreadySubject: "Ya recibes las historias de Pier",
    alreadyHeadline: "Ya estás en la lista",
    alreadyLead: "Este correo ya recibe las historias nuevas de Pier el sábado por la mañana, así que no hay nada que confirmar. Para dejar de recibirlas, cancela la suscripción abajo.",
    stop: "Cancelar suscripción",
  },
  "zh-hans": {
    subject: "确认邮箱，订阅Pier每周报道",
    pre: "点一下确认。有新报道的星期六，我们会发一封邮件。",
    headline: "点一下就订阅好了",
    lead: "Pier分析数百个纽约市数据集，从311投诉到楼宇违规再到交通事故。发现令人意外的事，我们就写成报道。确认后，您会在星期六早上收到这些报道。没有新报道的那一周，我们不发邮件。",
    button: "确认我的邮箱",
    latest: "Pier最新报道",
    ignore: "不是您订阅的？忽略这封邮件即可，我们不会再联系您。链接7天内有效。",
    alreadySubject: "您已订阅Pier每周报道",
    alreadyHeadline: "您已经在订阅名单上了",
    alreadyLead: "这个邮箱已经会在星期六早上收到Pier的新报道，无需再次确认。如需停止接收，请在下方退订。",
    stop: "退订",
  },
  "zh-hant": {
    subject: "確認郵箱，訂閱Pier每週報道",
    pre: "點一下確認。有新報道的星期六，我們會發一封郵件。",
    headline: "點一下就訂閱好了",
    lead: "Pier分析數百個紐約市數據集，從311投訴到樓宇違規再到交通事故。發現令人意外的事，我們就寫成報道。確認後，您會在星期六早上收到這些報道。沒有新報道的那一週，我們不發郵件。",
    button: "確認我的郵箱",
    latest: "Pier最新報道",
    ignore: "不是您訂閱的？忽略這封郵件即可，我們不會再聯繫您。鏈接7天內有效。",
    alreadySubject: "您已訂閱Pier每週報道",
    alreadyHeadline: "您已經在訂閱名單上了",
    alreadyLead: "這個郵箱已經會在星期六早上收到Pier的新報道，無需再次確認。如需停止接收，請在下方退訂。",
    stop: "退訂",
  },
};
