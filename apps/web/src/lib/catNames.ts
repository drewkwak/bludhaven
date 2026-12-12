// Category names from the published data ("Noise", "Failed for Rat Activity") in the page's
// language. The pipeline writes them in English; a name with no entry here keeps that English.
// Every locale is listed, so adding one fails the typecheck until its names are written.
import { getLocale, type Locale } from "./i18n";

const NAMES: Record<Locale, Readonly<Record<string, string>>> = {
  en: {},
  es: {
    // 311 complaint types (311x)
    Noise: "Quejas por ruido",
    "Illegal Parking": "Quejas por estacionamiento ilegal",
    "Heat/hot water": "Quejas por falta de calefacción o agua caliente",
    "Blocked Driveway": "Entradas bloqueadas",
    "Unsanitary condition": "Condiciones insalubres",
    "Request Large Bulky Item Collection": "Recolección de objetos grandes",
    Plumbing: "Problemas de plomería",
    "Water System": "Problemas con el agua",
    "Abandoned Vehicle": "Vehículos abandonados",
    "Street Condition": "Calles en mal estado",
    "Paint/plaster": "Pintura o yeso en mal estado",
    Other: "Otras quejas",
    // Rodent inspections
    "Failed for Rat Activity": "Inspecciones con actividad de ratas",
    Passed: "Inspecciones aprobadas",
    "Bait applied": "Visitas con cebo para ratas",
    "Monitoring visit": "Visitas de seguimiento",
    "Cleanup done": "Limpiezas realizadas",
    // NYPD complaint levels
    Felony: "Delitos graves",
    Misdemeanor: "Delitos menores",
    Violation: "Infracciones",
    "Infraction": "Faltas",
    // 311 noise complaints by time of day
    Night: "Quejas de ruido de noche",
    Day: "Quejas de ruido de día",
    Unknown: "Sin dato",
    // Storefronts
    Vacant: "Locales vacíos",
    Occupied: "Locales ocupados",
    // Citi Bike trips
    Member: "Viajes de miembros",
    Casual: "Viajes ocasionales",
    // Certificates of occupancy
    "Major alteration (A1)": "Reformas mayores (A1)",
    "New building": "Edificios nuevos",
    // Street trees
    Good: "Árboles en buen estado",
    Fair: "Árboles en estado regular",
    Poor: "Árboles en mal estado",
    // Land use (tax lots)
    "One and two family": "Casas de una y dos familias",
    "Multi-family walk-up": "Edificios multifamiliares sin ascensor",
    "Multi-family elevator": "Edificios multifamiliares con ascensor",
    "Mixed residential and commercial": "Uso mixto, residencial y comercial",
    "Commercial and office": "Comercios y oficinas",
    "Industrial and manufacturing": "Industria y manufactura",
    "Transportation and utility": "Transporte y servicios públicos",
    "Public facilities and institutions": "Instalaciones públicas e instituciones",
    "Open space and outdoor recreation": "Espacios abiertos y recreación al aire libre",
    Parking: "Estacionamientos",
    "Vacant land": "Terrenos baldíos",
    // Collisions
    "Pedestrians injured": "Peatones heridos",
    "Cyclists injured": "Ciclistas heridos",
    "Motorists injured": "Ocupantes de vehículos heridos",
  },
  "zh-hans": {
    // 311 complaint types (311x)
    Noise: "噪音投诉",
    "Illegal Parking": "违章停车投诉",
    "Heat/hot water": "暖气和热水投诉",
    "Blocked Driveway": "车道被堵投诉",
    "Unsanitary condition": "卫生条件差投诉",
    "Request Large Bulky Item Collection": "大件垃圾收集请求",
    Plumbing: "水管问题",
    "Water System": "供水问题",
    "Abandoned Vehicle": "弃置车辆",
    "Street Condition": "街道路况问题",
    "Paint/plaster": "油漆或灰泥问题",
    Other: "其他投诉",
    // Rodent inspections
    "Failed for Rat Activity": "发现老鼠活动的检查",
    Passed: "合格的检查",
    "Bait applied": "投放鼠饵",
    "Monitoring visit": "跟进巡查",
    "Cleanup done": "已完成清理",
    // NYPD complaint levels
    Felony: "重罪",
    Misdemeanor: "轻罪",
    Violation: "违规行为",
    "Infraction": "违例",
    // 311 noise complaints by time of day
    Night: "夜间噪音投诉",
    Day: "日间噪音投诉",
    Unknown: "无资料",
    // Storefronts
    Vacant: "空置店面",
    Occupied: "有人使用的店面",
    // Citi Bike trips
    Member: "会员骑行",
    Casual: "非会员骑行",
    // Certificates of occupancy
    "Major alteration (A1)": "重大改建（A1）",
    "New building": "新建大楼",
    // Street trees
    Good: "状况良好的树木",
    Fair: "状况一般的树木",
    Poor: "状况差的树木",
    // Land use (tax lots)
    "One and two family": "一至两户住宅",
    "Multi-family walk-up": "无电梯多户住宅楼",
    "Multi-family elevator": "有电梯多户住宅楼",
    "Mixed residential and commercial": "住宅商业混合",
    "Commercial and office": "商业和办公",
    "Industrial and manufacturing": "工业和制造业",
    "Transportation and utility": "交通和公用设施",
    "Public facilities and institutions": "公共设施和机构",
    "Open space and outdoor recreation": "开放空间和户外休闲",
    Parking: "停车场",
    "Vacant land": "空地",
    // Collisions
    "Pedestrians injured": "受伤行人",
    "Cyclists injured": "受伤骑车人",
    "Motorists injured": "受伤机动车乘员",
  },
  "zh-hant": {
    // 311 complaint types (311x)
    Noise: "噪音投訴",
    "Illegal Parking": "違章停車投訴",
    "Heat/hot water": "暖氣和熱水投訴",
    "Blocked Driveway": "車道被堵投訴",
    "Unsanitary condition": "衛生條件差投訴",
    "Request Large Bulky Item Collection": "大件垃圾收集請求",
    Plumbing: "水管問題",
    "Water System": "供水問題",
    "Abandoned Vehicle": "棄置車輛",
    "Street Condition": "街道路況問題",
    "Paint/plaster": "油漆或灰泥問題",
    Other: "其他投訴",
    // Rodent inspections
    "Failed for Rat Activity": "發現老鼠活動的檢查",
    Passed: "合格的檢查",
    "Bait applied": "投放鼠餌",
    "Monitoring visit": "跟進巡查",
    "Cleanup done": "已完成清理",
    // NYPD complaint levels
    Felony: "重罪",
    Misdemeanor: "輕罪",
    Violation: "違規行為",
    "Infraction": "違例",
    // 311 noise complaints by time of day
    Night: "夜間噪音投訴",
    Day: "日間噪音投訴",
    Unknown: "無資料",
    // Storefronts
    Vacant: "空置店面",
    Occupied: "有人使用的店面",
    // Citi Bike trips
    Member: "會員騎行",
    Casual: "非會員騎行",
    // Certificates of occupancy
    "Major alteration (A1)": "重大改建（A1）",
    "New building": "新建大樓",
    // Street trees
    Good: "狀況良好的樹木",
    Fair: "狀況一般的樹木",
    Poor: "狀況差的樹木",
    // Land use (tax lots)
    "One and two family": "一至兩戶住宅",
    "Multi-family walk-up": "無電梯多戶住宅樓",
    "Multi-family elevator": "有電梯多戶住宅樓",
    "Mixed residential and commercial": "住宅商業混合",
    "Commercial and office": "商業和辦公",
    "Industrial and manufacturing": "工業和製造業",
    "Transportation and utility": "交通和公用設施",
    "Public facilities and institutions": "公共設施和機構",
    "Open space and outdoor recreation": "開放空間和戶外休閒",
    Parking: "停車場",
    "Vacant land": "空地",
    // Collisions
    "Pedestrians injured": "受傷行人",
    "Cyclists injured": "受傷騎車人",
    "Motorists injured": "受傷機動車乘員",
  },
};

/** A category's name in the page's language, or as published when it has none. */
export const catName = (label: string, l: Locale = getLocale()): string => NAMES[l][label] ?? label;

const OWN = Object.fromEntries(Object.entries(NAMES).map(([l, t]) => [l, new Set(Object.values(t))])) as Record<Locale, Set<string>>;

/** Whether a label is already one of this language's own names (not a published English one). */
export const isCatName = (label: string, l: Locale = getLocale()): boolean => OWN[l].has(label);
