// The Chinese golden search list: searches as Chinese-speaking New Yorkers type them on /zh-hans
// pages (Simplified, some in Traditional characters, with and without spaces or Chinese
// punctuation), each with what it should show, graded like the English list (cases.ts) after the
// Chinese phrasebook (lib/lang/zh-hans) reads them. The grades are the English list's: the same
// answer kinds, subjects and places. A search that gets better moves its floor up (baseline.zh-hans.json).
import type { Case } from "./cases";

const c =
  (group: string) =>
  (q: string, want: string, about?: string, at?: string): Case => ({ q, want, about, at, group });

const building = c("building");
const place = c("place");
const measure = c("measure");
const kind = c("kind");
const help = c("help");
const verdict = c("verdict");
const rank = c("rank");
const compare = c("compare");
const trend = c("trend");
const special = c("special");
const nothave = c("dont-have");
const chain = c("chain");
const traditional = c("traditional");
/** Typed in the search bar of a building's page (lib/handoff), as cases.ts's onEsb. */
const onEsb = (q: string, want: string, about?: string): Case => ({
  q,
  want,
  about,
  group: "page",
  from: { ref: "bbl:1009720001", label: "350 5th Avenue" },
});

export const CASES_ZH_HANS: Case[] = [
  // A building by its address, the address in English as people type it.
  building("350 5th Ave", "building|choose"),
  building("350 5th Ave 有什么违规", "building", "strip"),
  building("350 5th Ave的违规", "building", "strip"),
  building("谁是350 5th Ave的房东？", "building|say|model"),
  building("350 5th Ave有臭虫吗", "building", "lane-bedbug"),
  building("350 5th Ave有多少驱逐", "building", "lane-evict"),
  building("350 5th Ave的暖气投诉", "building", "heat|strip"),
  building("350 5th Ave会淹水吗", "page|building", "flood"),
  building("离350 5th Ave最近的地铁站", "building", "transit"),
  building("350 5th Ave卖了多少钱", "building", "sale"),
  building("350 5th Ave有多少阳光", "building", "sunlight"),
  building("350 5th Ave是租金稳定的吗", "building", "stabilized"),
  building("350 5th Ave附近安全吗", "page|building|area", "safety|nypd"),
  building("350 5th Ave附近有什么学校", "page|building", "schools"),
  building("1 Stuyvesant Oval的老鼠", "building"),
  building("帝国大厦的业主是谁", "building", "owner"),
  building("帝国大厦1924年是什么样子", "building"),
  building("我的楼有暖气投诉吗", "need|building"),
  onEsb("这栋楼1924年是什么样子", "building", "then"),
  onEsb("这栋楼的老照片", "building", "then"),
  onEsb("这里以前是什么？", "building", "then"),

  // A place on its own, by its Chinese name.
  place("法拉盛", "place", undefined, "flushing"),
  place("日落公园", "place", undefined, "sunset park"),
  place("华埠", "place", undefined, "chinatown"),
  place("唐人街", "place", undefined, "chinatown"),
  place("中国城", "place", undefined, "chinatown"),
  place("布鲁克林", "place", undefined, "brooklyn"),
  place("布朗士", "place", undefined, "the bronx"),
  place("史泰登岛", "place", undefined, "staten island"),
  place("艾姆赫斯特", "place", undefined, "elmhurst"),
  place("班森赫斯特", "place", undefined, "bensonhurst"),
  place("长岛市", "place", undefined, "long island city"),
  place("上东区", "place", undefined, "upper east side"),
  place("下东区", "place", undefined, "lower east side"),
  place("金融区", "place", undefined, "financial district"),
  place("中城", "place", undefined, "midtown"),
  place("介绍一下法拉盛", "place|verdict", undefined, "flushing"),
  place("谁住在法拉盛？", "place", "people", "flushing"),
  place("法拉盛的亚裔人口", "place", "people", "flushing"),

  // A measure in a place: "X的M", "XM", with times.
  measure("法拉盛的老鼠", "area|verdict|compare", "rodent|311", "flushing"),
  measure("日落公园租金", "place|area|verdict|compare", "rent", "sunset park"),
  measure("上东区租金", "place|area|verdict|compare", "rent", "upper east side"),
  measure("布什维克的噪音投诉", "area|verdict|compare", "noise|311", "bushwick"),
  measure("哈林的犯罪", "area|verdict|compare|dots", "nypd|crime", "harlem"),
  measure("布朗士的驱逐", "area|verdict|compare", "eviction", "the bronx"),
  measure("法拉盛的311投诉", "area|verdict|compare", "311", "flushing"),
  measure("Bed-Stuy的臭虫", "area|verdict|compare", "bedbug", "bed-stuy"),
  measure("班森赫斯特的树", "area|verdict|compare|dots", "tree", "bensonhurst"),
  measure("艾姆赫斯特的收入", "area|verdict|place|compare", "income|acs|people", "elmhurst"),
  measure("阿斯托利亚的违规停车", "area|verdict|compare", "311", "astoria"),
  measure("哈林的租金稳定公寓", "area|verdict|compare|rank", "rentstab", "harlem"),
  measure("布朗士的暖气投诉", "area|verdict|compare", "heat|311|hpd", "the bronx"),
  measure("布什维克晚上的噪音", "area|verdict|compare|trend", "noise", "bushwick"),
  measure("威廉斯堡最近的噪音投诉", "area|verdict|compare|trend", "noise|311", "williamsburg"),
  measure("2019年以来布什维克的老鼠", "area|verdict|compare|trend|place", "rodent|311", "bushwick"),
  measure("布什维克的老鼠和噪音", "area|verdict|compare", undefined, "bushwick"),
  measure("布朗斯维尔的枪击", "dots|area|verdict|compare", "shoot|violence", "brownsville"),

  // Judgments.
  verdict("布什维克安全吗？", "verdict|area|compare", "nypd|crime|safe", "bushwick"),
  verdict("日落公园安全吗", "verdict|area|compare", "nypd|crime|safe", "sunset park"),
  verdict("公园坡治安怎么样", "verdict|area|compare", "nypd|crime|safe", "park slope"),
  verdict("哈林危险吗", "verdict|area|compare", "nypd|crime|safe", "harlem"),
  verdict("威廉斯堡吵吗", "verdict|area|compare", "noise|311", "williamsburg"),
  verdict("公园坡贵吗", "verdict|area|compare", "rent", "park slope"),
  verdict("阿斯托利亚适合居住吗", "verdict|place|area|compare", undefined, "astoria"),
  verdict("法拉盛老鼠多吗", "verdict|area|compare", "rodent|rat|311", "flushing"),

  // Ranks.
  rank("布鲁克林驱逐最多的社区", "rank|chain", "evict", "brooklyn"),
  rank("皇后区哪里最安全", "rank", "nypd|crime|safe", "queens"),
  rank("皇后区最便宜的社区", "rank", "rent", "queens"),
  rank("曼哈顿最安静的社区", "rank|area", "noise", "manhattan"),
  rank("布朗士最危险的社区", "rank", "nypd|crime|safe", "the bronx"),
  rank("布朗士最差的房东", "rank", "landlord", "bronx"),
  rank("违规最多的大楼", "rank", "building|hpd|open"),
  rank("哪里老鼠最多", "rank|area", "rodent|rat|311"),
  rank("布朗士有多少租金稳定公寓", "rank", "rentstab", "bronx"),
  rank("皇后区的中国移民", "rank", "birthplace:china", "queens"),
  rank("华人住在哪里", "rank", "birthplace:china"),
  rank("多米尼加人住在哪里", "rank", "birthplace:dominican-republic"),
  rank("皇后区的仇恨犯罪", "rank", "hate", "queens"),
  rank("法拉盛针对亚裔的仇恨犯罪", "rank", "hate", "flushing"),
  rank("哪个邮编中餐馆最多", "rank", "cuisines:zip-most-chinese"),

  // Comparisons and trends.
  compare("比较威廉斯堡和布什维克", "compare", undefined, "bushwick"),
  compare("威廉斯堡还是布什维克更安全", "compare", "nypd", "bushwick"),
  compare("阿斯托利亚对比长岛市", "compare", undefined, "astoria"),
  trend("皇冠高地犯罪在上升吗", "trend", "nypd|crime", "crown heights"),
  trend("布朗士驱逐在增加吗", "trend", "eviction", "the bronx"),
  trend("布朗士2017年到2024年的驱逐", "trend", "eviction", "the bronx"),

  // Kinds of place and help.
  kind("法拉盛的学校", "dots", "school", "flushing"),
  kind("法拉盛的中餐馆", "dots", "restaurant|chinese", "flushing"),
  kind("法拉盛的餐馆评级", "dots", "restaurant", "flushing"),
  help("华埠免费食物", "help", "food"),
  help("法拉盛附近的食物银行", "help", "food"),
  help("布朗士的无家可归者收容所", "help", "shelter"),
  help("布鲁克林免费律师", "help", "legal"),
  help("皇后区心理健康帮助", "help|dots", "health|mental"),
  help("联合广场附近的公共厕所", "help", "restroom"),
  help("离我最近的厕所", "help|page", "restroom"),
  help("我饿了", "help", "food"),
  help("我需要帮助", "help"),

  // Pages.
  special("家里没有暖气怎么办", "page", "tenant-help#heat"),
  special("房东可以赶我走吗", "page", "tenant-help#eviction"),
  special("房东涨房租怎么办", "page", "tenant-help#rent"),
  special("房东不退押金", "page", "tenant-help#deposit"),
  rank("布什维克的空气质量", "rank", "environment:pm25", "bushwick"),
  special("我符合哪些福利？", "page", "benefits"),
  special("我有资格领食品券吗", "page", "benefits"),
  special("怎么申请Medicaid", "page", "benefits"),
  special("隔街停车", "page|dont-have", "asp"),
  special("02B是什么意思", "page", "restaurant-grades"),
  special("餐馆评级是怎么评的", "page", "restaurant-grades"),
  special("捐款", "page", "donate"),
  special("报道", "page", "stories"),
  special("你是什么模型", "model"),

  // What Pier holds no data for.
  nothave("布鲁克林的天气", "dont-have"),
  nothave("L线在运行吗", "dont-have"),
  nothave("地铁延误", "dont-have"),
  nothave("布鲁克林的工作", "dont-have"),
  nothave("阿斯托利亚的出租公寓", "dont-have|rank|area", "rent"),

  // Chained searches (lib/chainRead), read through the phrasebook.
  chain("驱逐多、收入低的社区", "chain", "^nta city evictions:d:above~acs\\.median_household_income:d:below"),
  chain("老鼠和违规都多的社区", "chain", "^nta city rodents:d:above~hpd:d:above"),

  // Traditional characters, as some type them.
  traditional("布魯克林驅逐最多的社區", "rank|chain", "evict", "brooklyn"),
  traditional("350 5th Ave有什麼違規？", "building", "strip"),
  traditional("皇后區哪裡最安全", "rank", "nypd|crime|safe", "queens"),
  traditional("華埠免費食物", "help", "food"),
  traditional("布朗士的暖氣投訴", "area|verdict|compare", "heat|311|hpd", "the bronx"),
  traditional("法拉盛的噪音投訴", "area|verdict|compare", "noise|311", "flushing"),
  traditional("布碌崙的驅逐", "area|verdict|compare", "eviction", "brooklyn"),
];
