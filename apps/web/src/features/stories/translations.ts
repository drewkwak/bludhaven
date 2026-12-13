// The stories' cards in the languages a story has been translated into (its page is
// stories/<lang>/<slug>.html, served at /<lang>/s/<slug>). A story without one keeps its English
// card, marked as English, and its address sends readers to the English page.
import type { Locale } from "../../lib/i18n";
import type { StoryCard } from "./list";

/** What a card says, in the story's own translation. */
export interface StoryWords {
  title: string;
  dek: string;
  coverAlt: string;
}

const ES: Record<string, StoryWords> = {
  "/s/no-heat-complaints-record-winter": {
    title: "Las quejas por falta de calefacción en Nueva York batieron un récord el invierno pasado. Dos de cada cinco vinieron de 1,247 edificios.",
    dek: "342,547 llamadas por falta de calefacción o agua caliente de octubre a mayo, un 22% más en un año. Busca el invierno de tu edificio.",
    coverAlt: "Nieve que sopla sobre un andén elevado del metro de noche, con gente esperando bajo las luces",
  },
  "/s/fifth-avenue-redesign": {
    title: "El plan de Mamdani para la Quinta Avenida les quita dos carriles a los carros. Así es la calle hoy.",
    dek: "El plan para la Quinta Avenida de la calle 40 a la 60, carril por carril, y lo que dicen hoy los registros de autobuses, choques y multas.",
    coverAlt: "La Quinta Avenida vista desde arriba: taxis amarillos y carros en los carriles junto a un carril rojo para autobuses, con cruces peatonales y azoteas a los dos lados",
  },
  "/s/less-fuel-colder-apartments": {
    title: "La ley climática de Nueva York buscaba edificios eficientes. Donde bajó el consumo de energía, las quejas por falta de calefacción subieron un 75%",
    dek: "En edificios parecidos, un 3%. Y en el diciembre más frío en 25 años, los edificios que recortaron apenas quemaron más combustible.",
    coverAlt: "La fachada de ladrillo de un edificio de apartamentos sin ascensor en Nueva York, con escaleras de incendio y aires acondicionados en las ventanas",
  },
  "/s/subway-crime-after-midnight": {
    title: "Una cuarta parte del crimen violento en el metro ocurre entre la medianoche y las 5 a.m., cuando se hacen 2 de cada 100 viajes",
    dek: "Denuncias del NYPD frente al número de pasajeros de la MTA: cuándo, dónde y qué tipo de violencia ocurre en el metro.",
    coverAlt: "La estación elevada 176 Street de la línea 4 de noche, con unos pocos pasajeros en el andén",
  },
  "/s/a-grade-restaurants": {
    title: "Un tercio de los restaurantes con A en Nueva York tuvo infracciones por ratones, ratas o cucarachas",
    dek: "Registros de inspecciones de salud de la ciudad: calificaciones A dadas en inspecciones que encontraron plagas, por fecha, condado y puntaje.",
    coverAlt: "El cartel de calificación A de un restaurante en una ventana, impreso sobre el sello de la Ciudad de Nueva York",
  },
  "/s/assaults-on-asian-new-yorkers": {
    title: "Se duplicaron las agresiones graves contra neoyorquinos asiáticos",
    dek: "Agresiones graves contra neoyorquinos asiáticos por residente, de 2015 a 2024, según las denuncias del NYPD.",
    coverAlt: "Manifestantes con mascarilla en una vigilia nocturna sostienen un cartel de cartón que dice We too are American",
  },
  "/s/building-sales-and-construction": {
    title: "Cuando se vende un edificio en Nueva York, se disparan las quejas por construcción ilegal. Luego vino Flatbush.",
    dek: "Las quejas por construcción el mes en que se vende un edificio, y lo que mostraban los registros de la ciudad antes del derrumbe en Flatbush.",
    coverAlt: "Vista aérea de las cuadras de Brooklyn donde Flatbush Avenue cruza Bedford Avenue, con casas en hilera y edificios de apartamentos",
  },
};

const ZH_HANS: Record<string, StoryWords> = {
  "/s/assaults-on-asian-new-yorkers": {
    title: "亚裔纽约人遭受的严重伤害案翻了一倍",
    dek: "按人口计算的亚裔纽约人重罪伤害案，2015年至2024年，数据来自纽约市警察局报案记录。",
    coverAlt: "戴口罩的悼念游行者举着写有“我们也是美国人”的标语牌",
  },
  "/s/no-heat-complaints-record-winter": {
    title: "纽约去年冬天的暖气投诉创下纪录，五分之二来自1,247栋楼",
    dek: "10月至5月共有342,547宗没有暖气或热水的投诉，一年内增加22%。查一查您大楼的冬天。",
    coverAlt: "夜里雪花吹过高架地铁站台，人们在灯下候车",
  },
  "/s/fifth-avenue-redesign": {
    title: "曼达尼的第五大道方案从汽车手中拿走两条车道。这条街现在是这个样子。",
    dek: "第五大道40街至60街的方案，逐条车道解读，以及巴士、车祸和罚单记录显示的这条街现状。",
    coverAlt: "从正上方俯瞰第五大道：黄色出租车和汽车行驶在红色巴士专用道旁，两侧是人行横道和屋顶",
  },
  "/s/less-fuel-colder-apartments": {
    title: "纽约气候法要让大楼更节能。能耗下降的大楼，无暖气投诉增加了75%",
    dek: "同类大楼只增加3%。在25年来最冷的12月，削减能耗的大楼几乎没有多烧燃料。",
    coverAlt: "纽约一栋无电梯公寓楼的砖墙正面，有消防梯，窗上装着空调",
  },
  "/s/subway-crime-after-midnight": {
    title: "地铁暴力犯罪有四分之一发生在午夜到凌晨5点，而这段时间的乘客只占2%",
    dek: "纽约市警察局报案记录对照MTA客流量：地铁暴力事件在什么时间、什么地点、以什么形式发生。",
    coverAlt: "夜晚的4号线高架176 Street站，站台上只有几名乘客",
  },
  "/s/a-grade-restaurants": {
    title: "纽约三分之一的A级餐馆曾因老鼠或蟑螂被开罚单",
    dek: "市卫生检查记录：在发现虫害的检查中给出的A级评级，按日期、区和分数列出。",
    coverAlt: "餐馆橱窗里的A级卫生评级牌，印在纽约市市徽上",
  },
  "/s/building-sales-and-construction": {
    title: "纽约大楼一转手，违章施工投诉就激增。然后发生了Flatbush事件。",
    dek: "大楼出售当月的施工投诉，以及Flatbush大楼倒塌前市府记录显示了什么。",
    coverAlt: "布鲁克林Flatbush Avenue与Bedford Avenue交汇处街区的航拍图，有联排房屋和公寓楼",
  },
};

const ZH_HANT: Record<string, StoryWords> = {
  "/s/assaults-on-asian-new-yorkers": {
    title: "亞裔紐約人遭受的嚴重傷害案翻了一倍",
    dek: "按人口計算的亞裔紐約人重罪傷害案，2015年至2024年，數據來自紐約市警察局報案記錄。",
    coverAlt: "戴口罩的悼念遊行者舉著寫有“我們也是美國人”的標語牌",
  },
  "/s/no-heat-complaints-record-winter": {
    title: "紐約去年冬天的暖氣投訴創下紀錄，五分之二來自1,247棟樓",
    dek: "10月至5月共有342,547宗沒有暖氣或熱水的投訴，一年內增加22%。查一查您大樓的冬天。",
    coverAlt: "夜裡雪花吹過高架地鐵站台，人們在燈下候車",
  },
  "/s/fifth-avenue-redesign": {
    title: "曼達尼的第五大道方案從汽車手中拿走兩條車道。這條街現在是這個樣子。",
    dek: "第五大道40街至60街的方案，逐條車道解讀，以及巴士、車禍和罰單記錄顯示的這條街現狀。",
    coverAlt: "從正上方俯瞰第五大道：黃色出租車和汽車行駛在紅色巴士專用道旁，兩側是人行橫道和屋頂",
  },
  "/s/less-fuel-colder-apartments": {
    title: "紐約氣候法要讓大樓更節能。能耗下降的大樓，無暖氣投訴增加了75%",
    dek: "同類大樓只增加3%。在25年來最冷的12月，削減能耗的大樓幾乎沒有多燒燃料。",
    coverAlt: "紐約一棟無電梯公寓樓的磚牆正面，有消防梯，窗上裝著空調",
  },
  "/s/subway-crime-after-midnight": {
    title: "地鐵暴力犯罪有四分之一發生在午夜到凌晨5點，而這段時間的乘客只佔2%",
    dek: "紐約市警察局報案記錄對照MTA客流量：地鐵暴力事件在什麼時間、什麼地點、以什麼形式發生。",
    coverAlt: "夜晚的4號線高架176 Street站，站台上只有幾名乘客",
  },
  "/s/a-grade-restaurants": {
    title: "紐約三分之一的A級餐館曾因老鼠或蟑螂被開罰單",
    dek: "市衛生檢查記錄：在發現蟲害的檢查中給出的A級評級，按日期、區和分數列出。",
    coverAlt: "餐館櫥窗裡的A級衛生評級牌，印在紐約市市徽上",
  },
  "/s/building-sales-and-construction": {
    title: "紐約大樓一轉手，違章施工投訴就激增。然後發生了Flatbush事件。",
    dek: "大樓出售當月的施工投訴，以及Flatbush大樓倒塌前市府記錄顯示了什麼。",
    coverAlt: "布魯克林Flatbush Avenue與Bedford Avenue交匯處街區的航拍圖，有聯排房屋和公寓樓",
  },
};

/** Translated cards by language; English is stories.json itself. */
export const TRANSLATED_CARDS: Partial<Record<Locale, Record<string, StoryWords>>> = {
  es: ES,
  "zh-hans": ZH_HANS,
  "zh-hant": ZH_HANT,
};

/**
 * A card as a page in this language shows it: whether its words (and its page) are in that
 * language, and whether to mark it as English, which a language with some translated stories does
 * (one with none says so once, above the list).
 */
export function storyIn(st: StoryCard, l: Locale): StoryCard & { translated: boolean; markEnglish: boolean } {
  const table = TRANSLATED_CARDS[l];
  const w = table?.[st.path];
  // The share image carries the English headline; a translated card shows the cover picture instead.
  if (w) return { ...st, ...w, card: st.cover, translated: true, markEnglish: false };
  return { ...st, translated: l === "en", markEnglish: table !== undefined };
}
