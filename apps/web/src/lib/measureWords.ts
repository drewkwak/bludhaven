// What a count counts, in the page's language: "noise requests" for `requests.noise` in English,
// "quejas por ruido" in Spanish. The pipeline names each count's unit in English (the first part of
// a cube's measure, "inspections", "requests"); a unit with no entry keeps that English word.
// Every locale is listed, so adding one fails the typecheck until its words are written.
// Shared by the browser and the Ask server, so it imports no messages.
import { catName, isCatName } from "./catNames";
import type { Locale } from "./i18n";

const UNITS: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  es: {
    affordable_units_started: "viviendas asequibles iniciadas",
    arrests: "arrestos",
    buildings: "edificios",
    cases: "casos",
    certificates: "certificados",
    complaints: "quejas",
    crimes: "delitos",
    events: "eventos",
    filings: "trámites",
    graded_inspections: "inspecciones con calificación",
    incidents: "incidentes",
    inspections: "inspecciones",
    licenses: "licencias",
    lots: "lotes",
    "median rent": "renta mediana",
    permits: "permisos",
    permits_issued: "permisos emitidos",
    problems: "problemas",
    programs: "programas",
    records: "registros",
    requests: "solicitudes",
    residential_evictions: "desalojos residenciales",
    riders: "pasajeros",
    sales: "ventas",
    shootings: "tiroteos",
    storefronts: "locales comerciales",
    trees: "árboles",
    trips: "viajes",
    units: "viviendas",
    violations: "infracciones",
  },
  "zh-hans": {
    affordable_units_started: "已动工的可负担住房单位",
    arrests: "逮捕",
    buildings: "大楼",
    cases: "案件",
    certificates: "证书",
    complaints: "投诉",
    crimes: "犯罪",
    events: "活动",
    filings: "申请",
    graded_inspections: "评级检查",
    incidents: "事件",
    inspections: "检查",
    licenses: "执照",
    lots: "地块",
    "median rent": "租金中位数",
    permits: "许可证",
    permits_issued: "已发出的许可证",
    problems: "问题",
    programs: "项目",
    records: "记录",
    requests: "服务请求",
    residential_evictions: "住宅驱逐",
    riders: "乘客",
    sales: "出售",
    shootings: "枪击",
    storefronts: "店面",
    trees: "树木",
    trips: "行程",
    units: "住房单位",
    violations: "违规",
  },
  "zh-hant": {
    affordable_units_started: "已動工的可負擔住房單位",
    arrests: "逮捕",
    buildings: "大樓",
    cases: "案件",
    certificates: "證書",
    complaints: "投訴",
    crimes: "犯罪",
    events: "活動",
    filings: "申請",
    graded_inspections: "評級檢查",
    incidents: "事件",
    inspections: "檢查",
    licenses: "執照",
    lots: "地塊",
    "median rent": "租金中位數",
    permits: "許可證",
    permits_issued: "已發出的許可證",
    problems: "問題",
    programs: "項目",
    records: "記錄",
    requests: "服務請求",
    residential_evictions: "住宅驅逐",
    riders: "乘客",
    sales: "出售",
    shootings: "槍擊",
    storefronts: "店面",
    trees: "樹木",
    trips: "行程",
    units: "住房單位",
    violations: "違規",
  },
};

/** A unit ("inspections", "residential_evictions") in the page's language, lowercase. */
export function unitWord(unit: string, l: Locale): string {
  const base = unit.split(".")[0]!;
  return UNITS[l][base] ?? UNITS[l][base.replace(/_/g, " ")] ?? base.replace(/_/g, " ");
}

/**
 * A count with its kind, as words inside a sentence. English puts the kind first ("noise
 * requests"); another language uses the category's own name when it has one ("quejas por ruido"),
 * else the unit with the published kind beside it ("inspecciones (Passed)").
 */
export function measureWords(ev: { unit: string; catLabel?: string }, l: Locale): string {
  if (l === "en") {
    const [base, ...rest] = ev.unit.split(/[._]/);
    const kind = (ev.catLabel ?? rest.join(" ")).replace(/[-_]+/g, " ").trim().toLowerCase();
    return kind && base && !kind.includes(base) ? `${kind} ${base}` : (base ?? ev.unit);
  }
  const unit = unitWord(ev.unit, l);
  if (!ev.catLabel) return unit;
  const named = isCatName(ev.catLabel, l) ? ev.catLabel : catName(ev.catLabel, l);
  return isCatName(named, l) ? named.charAt(0).toLowerCase() + named.slice(1) : `${unit} (${ev.catLabel})`;
}
