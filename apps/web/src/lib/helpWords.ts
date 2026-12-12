// Free help in the page's language: the kind chips, the kinds of place and the hours' "pantry" or
// "kitchen" are published in English by the help set. Notes the pipeline writes itself are
// translated sentence by sentence; a provider's own words (posted hours, a pantry's note) stay as
// published. Every locale is listed, so adding one fails the typecheck until its words are written.
import { HELP_LABEL, type HelpKind } from "@bludhaven/schema/help";
import { getLocale, type Locale } from "./i18n";

const KIND: Record<Locale, Record<HelpKind, string>> = {
  en: HELP_LABEL,
  es: {
    food: "Comida",
    health: "Salud",
    shelter: "Refugio",
    benefits: "Beneficios",
    wifi: "Wi-Fi",
    pets: "Mascotas",
    legal: "Ayuda legal",
    restrooms: "Baños",
  },
  "zh-hans": {
    food: "食物",
    health: "医疗",
    shelter: "庇护所",
    benefits: "福利",
    wifi: "Wi-Fi",
    pets: "宠物",
    legal: "法律援助",
    restrooms: "洗手间",
  },
  "zh-hant": {
    food: "食物",
    health: "醫療",
    shelter: "庇護所",
    benefits: "福利",
    wifi: "Wi-Fi",
    pets: "寵物",
    legal: "法律援助",
    restrooms: "洗手間",
  },
};

const WORDS: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  es: {
    // Kinds of place
    "SNAP center": "Centro de SNAP",
    "Benefits Access Center": "Centro de Acceso a Beneficios",
    "Medicaid office": "Oficina de Medicaid",
    "Public hospital": "Hospital público",
    "Community health center": "Centro de salud comunitario",
    Library: "Biblioteca",
    LinkNYC: "LinkNYC",
    "Family Justice Center": "Centro de Justicia Familiar",
    "Drop-in center": "Centro de acogida",
    "Cooling center": "Centro de enfriamiento",
    "Food pantry": "Despensa de alimentos",
    "Soup kitchen": "Comedor comunitario",
    "Pantry and kitchen": "Despensa y comedor",
    // What a schedule is for
    Pantry: "Despensa",
    Kitchen: "Comedor",
    // Restroom places
    Park: "Parque",
    Plaza: "Plaza",
    "Public space": "Espacio público",
    Transit: "Transporte",
    Other: "Otro",
    // Notes the help set writes
    "Free Wi-Fi and computers": "Wi-Fi y computadoras gratis",
    "Free Wi-Fi, phone calls and charging": "Wi-Fi, llamadas y carga de teléfono gratis",
    "Showers, meals, a place to rest; help finding a bed":
      "Duchas, comidas, un lugar para descansar; ayuda para encontrar cama",
    "Free, confidential help with domestic and gender-based violence: legal help, counseling, safety planning":
      "Ayuda gratis y confidencial ante la violencia doméstica y de género: ayuda legal, consejería, plan de seguridad",
    "Walk in, any immigration status": "Sin cita, sea cual sea tu estatus migratorio",
    "Care whatever your insurance or immigration status; NYC Care if you can't get insurance":
      "Atención sin importar tu seguro o estatus migratorio; NYC Care si no puedes conseguir seguro",
    "Emergency room open 24 hours": "Sala de emergencias abierta las 24 horas",
    "Opens only when the city opens cooling centers in a heat emergency; call 311 to check":
      "Abre solo cuando la ciudad abre los centros de enfriamiento en una emergencia de calor; llama al 311 para confirmar",
    "Pets welcome": "Se admiten mascotas",
    "Wheelchair accessible": "Accesible en silla de ruedas",
  },
  "zh-hans": {
    // Kinds of place
    "SNAP center": "SNAP中心",
    "Benefits Access Center": "福利申领中心",
    "Medicaid office": "Medicaid（医疗补助）办公室",
    "Public hospital": "公立医院",
    "Community health center": "社区医疗中心",
    Library: "图书馆",
    LinkNYC: "LinkNYC",
    "Family Justice Center": "家庭司法中心",
    "Drop-in center": "免预约中心",
    "Cooling center": "避暑中心",
    "Food pantry": "食物银行",
    "Soup kitchen": "免费餐食供应点",
    "Pantry and kitchen": "食物银行和免费餐食",
    // What a schedule is for
    Pantry: "食物银行",
    Kitchen: "免费餐食",
    // Restroom places
    Park: "公园",
    Plaza: "广场",
    "Public space": "公共空间",
    Transit: "交通站点",
    Other: "其他",
    // Notes the help set writes
    "Free Wi-Fi and computers": "免费Wi-Fi和电脑",
    "Free Wi-Fi, phone calls and charging": "免费Wi-Fi、电话和充电",
    "Showers, meals, a place to rest; help finding a bed": "淋浴、餐食、休息的地方；协助寻找床位",
    "Free, confidential help with domestic and gender-based violence: legal help, counseling, safety planning":
      "为家庭暴力和性别暴力受害者提供免费、保密的协助：法律援助、心理辅导、安全计划",
    "Walk in, any immigration status": "无需预约，不论移民身份",
    "Care whatever your insurance or immigration status; NYC Care if you can't get insurance":
      "不论保险或移民身份都可就医；无法取得保险者可使用NYC Care",
    "Emergency room open 24 hours": "急诊室24小时开放",
    "Opens only when the city opens cooling centers in a heat emergency; call 311 to check":
      "仅在市府因高温紧急情况开放避暑中心时开放；请致电311查询",
    "Pets welcome": "欢迎携带宠物",
    "Wheelchair accessible": "轮椅可通行",
  },
  "zh-hant": {
    // Kinds of place
    "SNAP center": "SNAP中心",
    "Benefits Access Center": "福利申領中心",
    "Medicaid office": "Medicaid（醫療補助）辦公室",
    "Public hospital": "公立醫院",
    "Community health center": "社區醫療中心",
    Library: "圖書館",
    LinkNYC: "LinkNYC",
    "Family Justice Center": "家庭司法中心",
    "Drop-in center": "免預約中心",
    "Cooling center": "避暑中心",
    "Food pantry": "食物銀行",
    "Soup kitchen": "免費餐食供應點",
    "Pantry and kitchen": "食物銀行和免費餐食",
    // What a schedule is for
    Pantry: "食物銀行",
    Kitchen: "免費餐食",
    // Restroom places
    Park: "公園",
    Plaza: "廣場",
    "Public space": "公共空間",
    Transit: "交通站點",
    Other: "其他",
    // Notes the help set writes
    "Free Wi-Fi and computers": "免費Wi-Fi和電腦",
    "Free Wi-Fi, phone calls and charging": "免費Wi-Fi、電話和充電",
    "Showers, meals, a place to rest; help finding a bed": "淋浴、餐食、休息的地方；協助尋找床位",
    "Free, confidential help with domestic and gender-based violence: legal help, counseling, safety planning":
      "為家庭暴力和性別暴力受害者提供免費、保密的協助：法律援助、心理輔導、安全計劃",
    "Walk in, any immigration status": "無需預約，不論移民身份",
    "Care whatever your insurance or immigration status; NYC Care if you can't get insurance":
      "不論保險或移民身份都可就醫；無法取得保險者可使用NYC Care",
    "Emergency room open 24 hours": "急診室24小時開放",
    "Opens only when the city opens cooling centers in a heat emergency; call 311 to check":
      "僅在市府因高溫緊急情況開放避暑中心時開放；請致電311查詢",
    "Pets welcome": "歡迎攜帶寵物",
    "Wheelchair accessible": "輪椅可通行",
  },
};

/** A help kind's chip label. */
export const helpKind = (kind: HelpKind, l: Locale = getLocale()) => KIND[l][kind];

/** A kind of place, a schedule's "Pantry" or a restroom's place type, or as published when it has no entry. */
export const helpWord = (word: string, l: Locale = getLocale()) => WORDS[l][word] ?? word;

/** A note, sentence by sentence; a sentence with no entry stays as published. */
export const helpNote = (note: string, l: Locale = getLocale()) =>
  l === "en"
    ? note
    : note
        .split(". ")
        .map((x) => helpWord(x, l))
        .join(l.startsWith("zh") ? "。" : ". ");
