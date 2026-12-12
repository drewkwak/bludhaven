// The words of the Chinese phrasebook (lib/lang/zh-hans): its pattern helpers, the places, the
// superlatives, the times and the measures it reads. The shapes that put them in English order are
// in zh-hans.ts.
import type { Rule } from "./phrasebook";
import { TRAD } from "./zh-trad.gen";

// TRAD (zh-trad.gen.ts): the Traditional forms of each Simplified letter these rules use, written by
// scripts/i18n/zh-hant.ts, so "布魯克林驅逐最多的社區" reads like "布鲁克林驱逐最多的社区".
/** A pattern written in Simplified characters, matching their Traditional forms too. */
// A bundler may write the letters of a String.raw pattern as \uXXXX escapes, so those count too.
const t = (re: string) =>
  re.replace(/\\u([0-9a-fA-F]{4})|\p{Script=Han}/gu, (all, hex: string | undefined) => {
    const ch = hex ? String.fromCharCode(Number.parseInt(hex, 16)) : all;
    const forms = TRAD[ch];
    return forms ? `(?:${[ch, ...forms.split("")].join("|")})` : all;
  });
/** A rule: the pattern (Simplified, Traditional matched too) and the reader's words for it. */
export const z = (re: string, to: string): Rule => [new RegExp(t(re), "gu"), to];
/** A measure: its English words, marked so a later rule knows it is not a place. */
const m = (re: string, en: string): Rule => z(re, `\uE001${en}\uE001`);
/** A time: its English words, marked to be moved to the end of the search. */
const time = (re: string, en: string): Rule => z(re, `\uE004${en}\uE004`);
/**
 * A question read whole: its words start with a mark no later shape matches, so a reading is never
 * read again ("buildings with the most violations" is not a place, "buildings with the most").
 */
export const s = (re: string, to: string): Rule => z(re, `\uE007${to}`);

/** Chinese names of places, longest first where one holds another, each read as the reader's name. */
export const PLACES: [string, string][] = [
  ["法拉盛华埠|法拉盛唐人街|法拉盛中国城|法拉盛", "flushing"],
  ["布鲁克林华埠|布碌仑华埠|布鲁克林唐人街|布鲁克林中国城|八大道|8大道", "sunset park"],
  ["日落公园", "sunset park"],
  ["曼哈顿华埠|华埠|唐人街|中国城|华人街", "chinatown"],
  ["南布朗士|南布朗克斯|南布朗区", "the south bronx"],
  ["布朗士区|布朗克斯区|布朗士|布朗克斯|布朗区", "the bronx"],
  ["东纽约", "east new york"],
  ["纽约市|纽约|全市|五大区|整个城市", "nyc"],
  ["布鲁克林区|布鲁克林|布碌仑|布碌崙|布克林", "brooklyn"],
  ["曼哈顿区|曼哈顿|曼克顿|曼克頓|曼哈頓", "manhattan"],
  ["皇后区|皇后", "queens"],
  ["史泰登岛|史丹顿岛|史坦顿岛|斯塔滕岛|斯坦顿岛", "staten island"],
  ["艾姆赫斯特|埃尔姆赫斯特|艾姆赫斯|爱姆赫斯特|可乐娜以北", "elmhurst"],
  ["可乐娜|科罗纳", "corona"],
  ["班森赫斯特|本森赫斯特|班森贺斯特|班森", "bensonhurst"],
  ["长岛市", "long island city"],
  ["阿斯托利亚|阿斯托里亚|艾斯托利亚|亚斯托利亚|阿斯多利亚", "astoria"],
  ["威廉斯堡|威廉斯伯格|威廉堡", "williamsburg"],
  ["东哈林|东哈莱姆|西班牙哈林", "east harlem"],
  ["哈林区|哈莱姆区|哈林|哈莱姆|哈林姆", "harlem"],
  ["上东区|上东城", "upper east side"],
  ["上西区|上西城", "upper west side"],
  ["下东区|下东城", "lower east side"],
  ["华尔街|金融区", "financial district"],
  ["中城区|中城", "midtown"],
  ["布什维克|布希维克|布殊域", "bushwick"],
  ["公园坡", "park slope"],
  ["绿点|格林点", "greenpoint"],
  ["皇冠高地", "crown heights"],
  ["杰克逊高地|积臣高地", "jackson heights"],
  ["华盛顿高地", "washington heights"],
  ["东村", "east village"],
  ["西村|格林威治村", "greenwich village"],
  ["布朗斯维尔|布朗斯威尔", "brownsville"],
  ["湾脊|海湾岭", "bay ridge"],
  ["羊头湾|羊头湾区", "sheepshead bay"],
  ["布莱顿海滩", "brighton beach"],
  ["康尼岛|康尼岛区", "coney island"],
  ["森林小丘", "forest hills"],
  ["贝德福德史岱文森|贝德史岱文森|贝福德史岱文森", "bed-stuy"],
  ["联合广场", "union square"],
  ["时代广场", "times square"],
  ["布莱恩公园|布赖恩特公园", "bryant park"],
  // Landmarks New Yorkers name in Chinese: the reader knows them by their English names.
  ["帝国大厦", "the empire state building"],
  ["克莱斯勒大厦|克莱斯勒大楼", "the chrysler building"],
  ["熨斗大厦|熨斗大楼", "the flatiron building"],
  ["巴克莱中心", "barclays center"],
  ["洛克菲勒中心", "rockefeller center"],
  ["中央车站|大中央车站", "grand central"],
  ["史岱文森镇|斯泰弗森特镇", "stuyvesant town"],
  // The building or block the search is typed about.
  ["这栋大楼|这座大楼|这栋楼|这座楼|这幢楼|这个大楼|这个楼|这栋建筑|这座建筑|这个建筑", "this building"],
  ["我住的大楼|我住的楼|我的大楼|我的楼|我家大楼|我家的楼|我的公寓|我住的公寓|我家", "my building"],
];

/** "最X": the reader's superlative for it. */
export const SUPERLATIVES: [string, string][] = [
  ["最便宜|最实惠|最划算|最平", "cheapest"],
  ["最贵", "most expensive"],
  ["最安全", "safest"],
  ["最危险|最不安全|最乱", "most dangerous"],
  ["最安静|最宁静|最清静", "quietest"],
  ["最吵闹|最嘈杂|最吵|最嘈", "noisiest"],
  ["最差劲|最差|最坏|最烂|最糟糕|最糟|最恶劣|最黑心", "worst"],
  ["最好的|最好", "best"],
  ["最干净|最乾淨", "cleanest"],
  ["最脏|最髒", "dirtiest"],
];

/** Times, marked and moved to the end of the search ("布朗士2017年到2024年的驱逐"). */
export const TIMES: Rule[] = [
  time("(?:从|自)?\\s*(\\d{4})\\s*年?\\s*(?:到|至|-|~|—)\\s*(\\d{4})\\s*年?", "from $1 to $2"),
  time("(?:从|自)?\\s*(\\d{4})\\s*年?\\s*(?:以来|以后|之后|起|开始)", "since $1"),
  time("(?:在)?\\s*(\\d{4})\\s*年", "in $1"),
  time("今年", "this year"),
  time("去年|上一年", "last year"),
  time("这个月|本月", "this month"),
  time("上个月", "last month"),
  time("最近几周|过去几周|最近几个星期", "in the past few weeks"),
  time("上周|上星期|过去一周|最近一周", "in the past week"),
  time("最近(?!的?\\s*(?:地铁|车站|站|医院|诊所|厕所|洗手间|公园|学校|超市|药房|图书馆|食物))|近来|近期", "lately"),
  time("(?:在)?(?:晚上|夜间|夜晚|半夜|深夜|夜里)", "at night"),
  time("(?:在)?(?:早上|上午|早晨)", "in the morning"),
  time("(?:在)?(?:下午)", "in the afternoon"),
  time("(?:在)?(?:冬天|冬季)", "in winter"),
  time("(?:在)?(?:夏天|夏季)", "in summer"),
  time("(?:在)?(?:周末)", "on weekends"),
  time("(?:现在|目前|当前)", "now"),
  [/\uE004([^\uE004]*)\uE004(.*)$/gu, "$2 \uE005 $1"],
];

/** Measures and things, longest first: compound words before the words they hold. */
export const MEASURES: Rule[] = [
  m(
    "租金稳定的?(?:公寓|单位|房子|房屋)|租金管制的?(?:公寓|单位)|房租稳定的?(?:公寓|单位)|稳租(?:公寓|单位|房)",
    "rent stabilized apartments",
  ),
  m("租金稳定的?(?:大楼|楼)", "rent stabilized buildings"),
  m("租金稳定|租金管制|房租稳定|房租管制|稳租|租金管控", "rent stabilized"),
  m("(?:暖气|供暖|暖汽)\\s*(?:和|与|及)?\\s*热水\\s*(?:投诉|申诉)", "heat complaints"),
  m("(?:暖气|供暖|暖汽|没暖气|冇暖气)\\s*(?:投诉|申诉)", "heat complaints"),
  m("(?:没有|没|冇|缺)\\s*(?:暖气|供暖)", "no heat"),
  m("(?:噪音|噪声|吵闹)\\s*(?:投诉|申诉)", "noise complaints"),
  m("311\\s*(?:投诉|申诉|电话|报告)", "311 complaints"),
  m("hpd\\s*(?:违规|违章|违例)", "hpd violations"),
  m("(?:房屋|住房|楼宇)\\s*(?:违规|违章|违例)", "housing violations"),
  m("(?:老鼠|鼠患|鼠害)\\s*(?:投诉|申诉)", "rat complaints"),
  m("(?:老鼠|鼠患)\\s*(?:检查|巡查)", "rat inspections"),
  m("违规停车|违章停车|违例泊车|违法停车|乱停车|违泊", "illegal parking"),
  m("隔街停车|隔街泊车|轮换停车|街道清扫|扫街", "alternate side parking"),
  m(
    "(?:针对|反|仇视|歧视)\\s*(?:亚裔|亚洲人|华人|华裔)\\s*(?:的)?\\s*(?:仇恨犯罪|仇恨罪行|仇恨罪案|仇恨事件)|(?:亚裔|亚洲人|华人)\\s*仇恨(?:犯罪|罪行|罪案|事件)",
    "anti-asian hate crimes",
  ),
  m(
    "(?:针对|攻击|袭击)\\s*(?:亚裔|亚洲人|华人|华裔)\\s*(?:的)?\\s*(?:袭击|攻击|暴力)?|(?:袭击|攻击)\\s*亚裔(?:的事件)?",
    "attacks against asians",
  ),
  m("反犹(?:太)?\\s*(?:的)?\\s*(?:仇恨犯罪|事件|仇恨事件)?", "antisemitic incidents"),
  m("仇恨犯罪|仇恨罪行|仇恨罪案|仇恨事件|仇恨案", "hate crimes"),
  m("餐馆评级|餐厅评级|餐馆卫生评级|餐厅卫生评级|卫生评级|卫生等级|餐馆等级|餐馆卫生", "health grades"),
  m("中餐馆|中餐厅|中国餐馆|中国餐厅|中国菜|中餐", "chinese restaurants"),
  m("(?:中国|华人|华裔)\\s*移民|中国出生的人|在中国出生的人|中国出生", "chinese immigrants"),
  m("移民|外国出生的人|外国出生|出生地|在外国出生", "immigrants"),
  m("亚裔人口|亚洲人口|亚裔居民|华人人口|华裔人口", "asian population"),
  m("地铁延误|地铁误点|地铁晚点|地铁延迟", "subway delays"),
  m("地铁站|地铁车站", "subway stations"),
  m("地铁", "subway"),
  m("出租(?:的)?(?:公寓|房子|房屋|单位)|(?:公寓|房子|房屋)出租|租房|找房", "apartments for rent"),
  m("房价|楼价|房屋价格|售价", "home prices"),
  m(
    "(?:免费|免費)?\\s*(?:食物银行|食物站|食品银行|食物发放|派食物|派餐|救济食物|粮食站)|免费(?:食物|食品|饭|餐|午餐|晚餐)",
    "free food",
  ),
  m("施粥|救济餐|爱心餐", "soup kitchen"),
  m("食品券|粮食券|食物券|粮票|snap\\s*(?:福利|补助)?", "food stamps"),
  m("(?:公共|公众)\\s*(?:厕所|洗手间|卫生间|公厕)|公厕", "public restrooms"),
  m("厕所|洗手间|卫生间|厕所在哪", "restrooms"),
  m("免费(?:的)?\\s*(?:律师|法律援助|法律帮助|法律服务|法律咨询)|法律援助", "free legal help"),
  m("(?:租客|租户)?\\s*律师|法律帮助|法律服务|法律咨询", "legal help"),
  m("(?:无家可归者?|露宿者?|流浪汉)?\\s*(?:收容所|庇护所|避难所|庇护中心)|无家可归", "homeless shelter"),
  m("心理健康\\s*(?:帮助|服务|援助|辅导)?|心理辅导|心理咨询", "mental health help"),
  m("免费(?:的)?\\s*(?:诊所|看病|医疗|医生)", "free clinic"),
  m("免费(?:的)?\\s*(?:wifi|无线网|上网|网络)", "free wifi"),
  m("免费(?:的)?\\s*(?:帮助|援助|服务)", "free help"),
  m("空气质量|空气品质|空气污染|空气", "air quality"),
  m("车祸|交通事故|撞车|车辆碰撞", "car crashes"),
  m("建筑许可|施工许可|许可证|建筑工程|施工", "construction permits"),
  m("天气|气温|天气预报", "weather"),
  m("找工作|工作机会|职位|工作|招聘", "jobs"),
  m("(?:老鼠|鼠患|鼠害|耗子|鼠)", "rats"),
  m("臭虫|床虱|木虱", "bedbugs"),
  m("蟑螂|曱甴|甲由", "roaches"),
  m("霉菌|发霉|霉", "mold"),
  m("含铅油漆|铅漆|铅", "lead paint"),
  m("噪音|噪声|吵闹声|嘈音", "noise"),
  m("暖气|供暖|暖汽", "heat"),
  m("热水", "hot water"),
  m("违规|违章|违例|违反规定", "violations"),
  m("投诉|申诉|抱怨|举报|报告", "complaints"),
  m("驱逐|迫迁|逼迁|赶走|赶出去|被赶|驱逐令|收楼", "evictions"),
  m("房屋法庭|房屋法院|租务法庭", "housing court cases"),
  m("租金中位数|租金|房租|租价|月租", "rent"),
  m("房东|业主|地主|屋主", "landlords"),
  m("枪击案?|枪案|开枪|枪战", "shootings"),
  m("谋杀案?|凶杀案?|命案", "murders"),
  m("抢劫案?|打劫|抢案", "robberies"),
  m("逮捕|拘捕|被捕", "arrests"),
  m("重罪", "felonies"),
  m("犯罪率|犯罪|罪案|刑事案件|案件|治安", "crime"),
  m("洪水区|洪泛区|水灾区|洪水|淹水|水浸|水灾|水淹", "flooding"),
  m("餐馆|餐厅|饭店|食肆|饭馆|酒楼", "restaurants"),
  m("咖啡店|咖啡馆|咖啡厅", "cafes"),
  m("披萨店|披萨|比萨", "pizza places"),
  m("面包店|饼店|西饼店", "bakeries"),
  m("酒吧|酒馆", "bars"),
  m("洗衣店|洗衣房|自助洗衣", "laundromats"),
  m("图书馆", "libraries"),
  m("超市|超级市场|杂货店|菜市场", "grocery stores"),
  m("药房|药店|药局", "pharmacies"),
  m("医院", "hospitals"),
  m("诊所", "clinics"),
  m("托儿所|幼儿园|日托", "daycare"),
  m("老人中心|长者中心|耆英中心|老年中心", "senior centers"),
  m("投票站|投票点", "polling sites"),
  m("游泳池|泳池", "public pools"),
  m("游乐场|儿童乐园", "playgrounds"),
  m("社区花园", "community gardens"),
  m("公园", "parks"),
  m("学校|中学|小学|高中", "schools"),
  m("树木|树", "trees"),
  m("收入|家庭收入|入息", "income"),
  m("阳光|日照|采光", "sunlight"),
  m("停车|泊车|车位", "parking"),
  m("福利|补助|政府援助|救济", "benefits"),
  m("自行车道|单车道|脚踏车道", "bike lanes"),
  m("共享单车|citi\\s*bike", "citi bike"),
  m("可负担住房|平价房|廉价房|经济适用房|可负担房屋", "affordable housing"),
  m("救护车", "ambulance calls"),
  m("报道|文章|新闻|故事", "stories"),
];
