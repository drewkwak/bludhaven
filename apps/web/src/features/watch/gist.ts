// Plain-Chinese gists of city records for Watch Pro emails: what a violation is about, what to do,
// and the usual deadline, read from the city's own English text by keywords. A gist sits beside the
// record, which is still quoted exactly as the city wrote it; the notice's own dates govern.
// Traditional text is written from Simplified by scripts/i18n/zh-hant.ts (ADR 0037).
import type { LotRecord } from "../dossier/lotRecords";
import type { WatchLane } from "./digest";

export type ZhLang = "zh-hans" | "zh-hant";
type Pair = Readonly<Record<ZhLang, string>>;
interface Topic {
  key: string;
  re: RegExp;
  /** What it is about. */
  what: Pair;
  /** What to do. */
  todo: Pair;
}
const topic = (key: string, re: string, hans: [string, string], hant: [string, string]): Topic => ({
  key,
  re: new RegExp(re, "i"),
  what: { "zh-hans": hans[0], "zh-hant": hant[0] },
  todo: { "zh-hans": hans[1], "zh-hant": hant[1] },
});

/** HPD violations, first match wins. */
const HPD: readonly Topic[] = [
  topic(
    "bedbug",
    "BED ?BUG",
    ["未提交年度臭虫报告", "每年12月31日前向HPD提交年度臭虫报告，并在楼内张贴或发给租户"],
    ["未提交年度臭蟲報告", "每年12月31日前向HPD提交年度臭蟲報告，並在樓內張貼或發給租戶"],
  ),
  topic(
    "lead",
    "\\bLEAD",
    ["含铅油漆", "由有资质的人员按安全规程处理含铅油漆，修好后向HPD证明已整改"],
    ["含鉛油漆", "由有資質的人員按安全規程處理含鉛油漆，修好後向HPD證明已整改"],
  ),
  topic(
    "windowguard",
    "WINDOW GUARD|\\bWG\\b",
    ["窗户护栏", "按规定安装或修好窗户护栏"],
    ["窗戶護欄", "按規定安裝或修好窗戶護欄"],
  ),
  topic(
    "pests",
    "MICE|\\bRATS?\\b|RODENT|ROACH|VERMIN|PEST|INFEST",
    ["老鼠、蟑螂等虫害", "请专业人员灭虫，并堵住虫鼠进出的缝隙"],
    ["老鼠、蟑螂等蟲害", "請專業人員滅蟲，並堵住蟲鼠進出的縫隙"],
  ),
  topic("mold", "MOLD", ["霉菌", "找出并修好潮湿的源头，再清除霉菌"], ["黴菌", "找出並修好潮溼的源頭，再清除黴菌"]),
  topic(
    "heat",
    "\\bHEAT|RADIATOR|BOILER",
    ["暖气", "修好暖气设备，按规定温度供暖"],
    ["暖氣", "修好暖氣設備，按規定溫度供暖"],
  ),
  topic(
    "water",
    "HOT WATER|COLD WATER|SUPPLY OF (HOT|COLD)|WATER SUPPLY",
    ["热水或供水", "恢复全天供应冷热水"],
    ["熱水或供水", "恢復全天供應冷熱水"],
  ),
  topic(
    "alarm",
    "SMOKE|CARBON MONOXIDE|DETECTING DEVICE",
    ["烟雾或一氧化碳警报器", "安装或更换能正常工作的警报器"],
    ["煙霧或一氧化碳警報器", "安裝或更換能正常工作的警報器"],
  ),
  topic(
    "egress",
    "FIRE ESCAPE|EGRESS|OBSTRUCT|ENCUMBRANCE",
    ["消防通道", "清除堵塞物，修好消防梯和出口，保持通道畅通"],
    ["消防通道", "清除堵塞物，修好消防梯和出口，保持通道暢通"],
  ),
  topic(
    "conversion",
    "COOKING SPACE|CONVERTED|LEGALIZE|FILE PLANS|ALTERATION",
    ["违规改建", "恢复原状，或向市政府报批使其合法"],
    ["違規改建", "恢復原狀，或向市政府報批使其合法"],
  ),
  topic(
    "leak",
    "LEAK|WATER DAMAGE|SOURCE OF (THE )?WATER",
    ["漏水", "找出并修好漏水的源头，再修复受损的地方"],
    ["漏水", "找出並修好漏水的源頭，再修復受損的地方"],
  ),
  topic("gas", "\\bGAS\\b", ["煤气", "请持牌技工检查并修好煤气设备"], ["煤氣", "請持牌技工檢查並修好煤氣設備"]),
  topic(
    "electric",
    "ELECTRIC|OUTLET|WIRE|WIRING|FIXTURE|RECEPTACLE|SWITCH",
    ["电线或电器", "请持牌电工修好电线、插座或灯具"],
    ["電線或電器", "請持牌電工修好電線、插座或燈具"],
  ),
  topic(
    "plumbing",
    "FLUSH|TOILET|WATER CLOSET|BASIN|SINK|BATHTUB|SHOWER|FAUCET|PLUMB|DRAIN|WASTE LINE|SEWER",
    ["水管或卫浴", "修好水管、马桶、水槽或浴缸"],
    ["水管或衛浴", "修好水管、馬桶、水槽或浴缸"],
  ),
  topic(
    "appliance",
    "STOVE|OVEN|RANGE|REFRIGERATOR",
    ["炉灶或冰箱", "修好或更换房东提供的炉灶或冰箱"],
    ["爐灶或冰箱", "修好或更換房東提供的爐灶或冰箱"],
  ),
  topic(
    "refuse",
    "REFUSE|GARBAGE|RUBBISH|CLEANSE",
    ["垃圾或卫生", "清理垃圾，保持公共区域清洁"],
    ["垃圾或衛生", "清理垃圾，保持公共區域清潔"],
  ),
  topic("selfclose", "SELF.CLOSING", ["自动关闭门", "修好门的自动关闭装置"], ["自動關閉門", "修好門的自動關閉裝置"]),
  topic(
    "door",
    "\\bDOOR|LOCK|PEEPHOLE|CHAIN|HASP|FASTENING",
    ["门或门锁", "修好或更换门和门锁，拆除不合规的锁具"],
    ["門或門鎖", "修好或更換門和門鎖，拆除不合規的鎖具"],
  ),
  topic("window", "WINDOW|SASH|PANE|GLASS", ["窗户", "修好或更换窗户和玻璃"], ["窗戶", "修好或更換窗戶和玻璃"]),
  topic(
    "plaster",
    "PLASTER|PAINT|WALL|CEILING",
    ["墙面、天花板或油漆", "修补墙面和天花板，重新粉刷"],
    ["牆面、天花板或油漆", "修補牆面和天花板，重新粉刷"],
  ),
  topic(
    "floor",
    "FLOOR|TILE|STAIR|STEP|TREAD|BANISTER|BALUSTER|HANDRAIL|SADDLE",
    ["地板或楼梯", "修好地板、楼梯或扶手"],
    ["地板或樓梯", "修好地板、樓梯或扶手"],
  ),
  topic("roof", "ROOF|SKYLIGHT|PARAPET", ["屋顶", "修好屋顶，防止漏水"], ["屋頂", "修好屋頂，防止漏水"]),
  topic("light", "LIGHT|BULB|LAMP|ILLUMINAT", ["照明", "修好公共区域的照明"], ["照明", "修好公共區域的照明"]),
  topic(
    "bell",
    "BELL|BUZZER|INTERCOM|MAILBOX",
    ["门铃、对讲机或信箱", "修好门铃、对讲机或信箱"],
    ["門鈴、對講機或信箱", "修好門鈴、對講機或信箱"],
  ),
  topic(
    "notice",
    "POST|IN A FORM APPROVED|REGISTRATION|REGISTER",
    ["张贴告示或登记", "按HPD要求张贴告示或完成楼宇登记"],
    ["張貼告示或登記", "按HPD要求張貼告示或完成樓宇登記"],
  ),
  topic(
    "access",
    "ACCESS",
    ["提供检查通道", "让检查员能进入相关区域检查"],
    ["提供檢查通道", "讓檢查員能進入相關區域檢查"],
  ),
];

/** DOB violations and ECB summonses, first match wins. */
const DOB: readonly Topic[] = [
  topic(
    "certify",
    "CERTIFICATE OF CORRECTION|CERTIFY CORRECTION|FAIL TO CERTIFY",
    ["未提交整改证明", "向建筑局（DOB）提交整改证明（Certificate of Correction）"],
    ["未提交整改證明", "向建築局（DOB）提交整改證明（Certificate of Correction）"],
  ),
  topic(
    "facade",
    "FACADE|EXTERIOR WALL|CRITICAL EXAMINATION|FISP|SWARMP|CYCLE \\d",
    ["外墙检查", "请专业工程师检查外墙，按期提交报告并修好不安全的地方"],
    ["外牆檢查", "請專業工程師檢查外牆，按期提交報告並修好不安全的地方"],
  ),
  topic("boiler", "BOILER", ["锅炉年检", "安排锅炉年检并向DOB提交报告"], ["鍋爐年檢", "安排鍋爐年檢並向DOB提交報告"]),
  topic(
    "retaining",
    "RETAINING WALL",
    ["挡土墙检查", "请专业工程师检查挡土墙并按期提交报告"],
    ["擋土牆檢查", "請專業工程師檢查擋土牆並按期提交報告"],
  ),
  topic("elevator", "ELEVATOR|ESCALATOR", ["电梯", "安排电梯检查并修好问题"], ["電梯", "安排電梯檢查並修好問題"]),
  topic(
    "gaspipe",
    "GAS PIPING|\\bGAS\\b|LL ?152",
    ["煤气管道检查", "请持牌水管工检查煤气管道并提交报告"],
    ["煤氣管道檢查", "請持牌水管工檢查煤氣管道並提交報告"],
  ),
  topic(
    "fire",
    "FIRE STOP|SPRINKLER|STANDPIPE|FIRE ALARM|FIRE SAFETY",
    ["消防设施", "修好防火和消防设施"],
    ["消防設施", "修好防火和消防設施"],
  ),
  topic(
    "exits",
    "EXIT|EGRESS|ILLUMINATION",
    ["出口和照明", "修好出口标志和走廊照明"],
    ["出口和照明", "修好出口標誌和走廊照明"],
  ),
  topic(
    "site",
    "GUARDRAIL|EXCAVATION|JOBSITE|SITE SAFETY|WORKER|SOE|STOP WORK",
    ["施工安全", "停工整改，按规定做好工地安全措施"],
    ["施工安全", "停工整改，按規定做好工地安全措施"],
  ),
  topic(
    "landmark",
    "LANDMARK",
    ["地标保护", "改动前须取得地标保护委员会（LPC）批准"],
    ["地標保護", "改動前須取得地標保護委員會（LPC）批准"],
  ),
  topic(
    "permit",
    "PERMIT|WORK WITHOUT|UNLAWFUL|ILLEGAL|CONVERSION|OCCUPANCY",
    ["无证施工或违规使用", "停止无证施工，补办许可或恢复原状"],
    ["無證施工或違規使用", "停止無證施工，補辦許可或恢復原狀"],
  ),
  topic(
    "shed",
    "SIDEWALK SHED|SCAFFOLD|FENCE",
    ["人行道棚架或围栏", "按规定搭建或维护棚架和围栏"],
    ["人行道棚架或圍欄", "按規定搭建或維護棚架和圍欄"],
  ),
  topic(
    "unsafe",
    "UNSAFE|HAZARD",
    ["不安全状况", "尽快请专业人员处理不安全的地方"],
    ["不安全狀況", "儘快請專業人員處理不安全的地方"],
  ),
  topic("plumbing", "PLUMB", ["水管工程", "请持牌水管工处理"], ["水管工程", "請持牌水管工處理"]),
  topic("maintain", "MAINTAIN|FAILURE TO", ["楼宇维护", "按建筑规范维护楼宇"], ["樓宇維護", "按建築規範維護樓宇"]),
];

const X = {
  certifyHpd: {
    "zh-hans": "修好后在截止日期前向HPD证明已整改（eCertification），否则违规单不会关闭。",
    "zh-hant": "修好後在截止日期前向HPD證明已整改（eCertification），否則違規單不會關閉。",
  },
  hearing: {
    "zh-hans": "这张传票有OATH听证会。不出席会被缺席判罚，罚款通常更高。",
    "zh-hant": "這張傳票有OATH聽證會。不出席會被缺席判罰，罰款通常更高。",
  },
  dueA: { "zh-hans": "A类违规，通常须在90天内修好。", "zh-hant": "A類違規，通常須在90天內修好。" },
  dueB: { "zh-hans": "B类违规，通常须在30天内修好。", "zh-hant": "B類違規，通常須在30天內修好。" },
  dueC: { "zh-hans": "C类违规，通常须在24小时内修好。", "zh-hant": "C類違規，通常須在24小時內修好。" },
  dueC21: { "zh-hans": "C类违规，通常须在21天内修好。", "zh-hant": "C類違規，通常須在21天內修好。" },
  dueNow: { "zh-hans": "C类违规，须立即修好。", "zh-hant": "C類違規，須立即修好。" },
  dueC14: { "zh-hans": "C类违规，通常须在14天内修好。", "zh-hant": "C類違規，通常須在14天內修好。" },
  notice: { "zh-hans": "期限以违规通知上的日期为准。", "zh-hant": "期限以違規通知上的日期為準。" },
  label: { "zh-hans": "中文说明", "zh-hant": "中文說明" },
} as const satisfies Record<string, Pair>;

/** Topics whose Class C deadline is not 24 hours (HPD's correction periods). */
const C21 = new Set(["lead", "windowguard", "mold", "pests"]);
const CNOW = new Set(["heat", "water"]);

function due(cls: string | null, key: string): Pair | null {
  if (cls === "A") return X.dueA;
  if (cls === "B") return X.dueB;
  if (cls !== "C") return null;
  if (C21.has(key)) return X.dueC21;
  if (CNOW.has(key)) return X.dueNow;
  return key === "selfclose" ? X.dueC14 : X.dueC;
}

export const GIST_LABEL = X.label;

/** The topic a record's text is about, or undefined when no keyword matches. */
export function topicOf(lane: WatchLane, rec: Pick<LotRecord, "type" | "detail">): Topic | undefined {
  const text = `${lane === "hpdviol" ? "" : (rec.type ?? "")} ${rec.detail ?? ""}`;
  const list: Partial<Record<WatchLane, readonly Topic[]>> = { hpdviol: HPD, ecb: DOB, dobviol: DOB };
  return list[lane]?.find((t) => t.re.test(text));
}

/** The gist's lines for one record in a Chinese email; empty for lanes and texts it doesn't cover. */
export function gist(lane: WatchLane, rec: Pick<LotRecord, "type" | "detail">, lang: ZhLang): string[] {
  const t = topicOf(lane, rec);
  const lines: string[] = [];
  if (t) lines.push(`${t.what[lang]}：${t.todo[lang]}。`);
  if (lane === "hpdviol") {
    const d = due(rec.type, t?.key ?? "");
    if (d) lines.push(`${d[lang]}${X.notice[lang]}`);
    if (t || d) lines.push(X.certifyHpd[lang]);
  }
  if (lane === "ecb") lines.push(X.hearing[lang]);
  return lines;
}
