// The building page's record types in everyday words, for someone who doesn't know the agencies:
// "Housing code violations" before "HPD violations". The agency's own name stays in the tooltip.
import { getLocale, intlLocale, type Locale } from "../../lib/i18n";
export const PLAIN: Record<Locale, Record<string, { many: string; one: string }>> = {
  en: {
    hpdviol: { many: "Housing code violations", one: "housing code violation" },
    // The dataset has one row per problem, and one call to HPD often lists several, so a row is a problem, not a complaint.
    hpdcomp: { many: "Housing problems reported", one: "housing problem reported" },
    litig: { many: "Housing court cases", one: "housing court case" },
    bedbug: { many: "Bedbug filings", one: "bedbug filing" },
    rodent: { many: "Rat inspections", one: "rat inspection" },
    dobviol: { many: "Building code violations", one: "building code violation" },
    ecb: { many: "Building code fines", one: "building code fine" },
    dobcomp: { many: "Building complaints", one: "building complaint" },
    permits: { many: "Permits issued", one: "permit issued" },
    filings: { many: "Construction filings", one: "construction filing" },
    sales: { many: "Sales", one: "sale" },
    evict: { many: "Evictions", one: "eviction" },
    // "161 311 calls" ran two numbers together (QA r60).
    "311": { many: "Requests to 311", one: "request to 311" },
  },
  es: {
    hpdviol: { many: "Infracciones del código de vivienda", one: "infracción del código de vivienda" },
    hpdcomp: { many: "Problemas de vivienda reportados", one: "problema de vivienda reportado" },
    litig: { many: "Casos en la corte de vivienda", one: "caso en la corte de vivienda" },
    bedbug: { many: "Informes de chinches", one: "informe de chinches" },
    rodent: { many: "Inspecciones de ratas", one: "inspección de ratas" },
    dobviol: { many: "Infracciones del código de construcción", one: "infracción del código de construcción" },
    ecb: { many: "Multas del código de construcción", one: "multa del código de construcción" },
    dobcomp: { many: "Quejas sobre el edificio", one: "queja sobre el edificio" },
    permits: { many: "Permisos emitidos", one: "permiso emitido" },
    filings: { many: "Solicitudes de obra", one: "solicitud de obra" },
    sales: { many: "Ventas", one: "venta" },
    evict: { many: "Desalojos", one: "desalojo" },
    "311": { many: "Solicitudes al 311", one: "solicitud al 311" },
  },
  "zh-hans": {
    hpdviol: { many: "住房法规违规", one: "住房法规违规" },
    hpdcomp: { many: "报告的住房问题", one: "报告的住房问题" },
    litig: { many: "房屋法庭案件", one: "房屋法庭案件" },
    bedbug: { many: "臭虫申报", one: "臭虫申报" },
    rodent: { many: "老鼠检查", one: "老鼠检查" },
    dobviol: { many: "建筑法规违规", one: "建筑法规违规" },
    ecb: { many: "建筑法规罚款", one: "建筑法规罚款" },
    dobcomp: { many: "大楼投诉", one: "大楼投诉" },
    permits: { many: "已发出的许可证", one: "已发出的许可证" },
    filings: { many: "施工申请", one: "施工申请" },
    sales: { many: "出售记录", one: "出售记录" },
    evict: { many: "驱逐记录", one: "驱逐记录" },
    "311": { many: "311服务请求", one: "311服务请求" },
  },
  "zh-hant": {
    hpdviol: { many: "住房法規違規", one: "住房法規違規" },
    hpdcomp: { many: "報告的住房問題", one: "報告的住房問題" },
    litig: { many: "房屋法庭案件", one: "房屋法庭案件" },
    bedbug: { many: "臭蟲申報", one: "臭蟲申報" },
    rodent: { many: "老鼠檢查", one: "老鼠檢查" },
    dobviol: { many: "建築法規違規", one: "建築法規違規" },
    ecb: { many: "建築法規罰款", one: "建築法規罰款" },
    dobcomp: { many: "大樓投訴", one: "大樓投訴" },
    permits: { many: "已發出的許可證", one: "已發出的許可證" },
    filings: { many: "施工申請", one: "施工申請" },
    sales: { many: "出售記錄", one: "出售記錄" },
    evict: { many: "驅逐記錄", one: "驅逐記錄" },
    "311": { many: "311服務請求", one: "311服務請求" },
  },
};
/** English, the table the other languages follow key for key. */
export const PLAIN_LANES = PLAIN.en;
/** The record types in everyday words, in the page's language. */
export const plainLanes = () => PLAIN[getLocale()];

/** The plain name for a lane, falling back to its own label. */
export const plainLane = (key: string, label: string) => plainLanes()[key]?.many ?? label;

/** "2 housing code violations", "1 housing problem reported": the count's noun in plain words. */
export const plainCount = (key: string, label: string, n: number) => {
  const p = plainLanes()[key];
  if (!p) return label.toLowerCase();
  return new Intl.PluralRules(intlLocale()).select(n) === "one" ? p.one : p.many.replace(/^(?!\d)\w/, (c) => c.toLowerCase());
};
