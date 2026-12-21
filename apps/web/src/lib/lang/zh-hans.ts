// Chinese searches (Simplified, and the Traditional characters people also type), read into the
// search reader's words (lib/lang/phrasebook, ADR 0038). Vocabulary follows the Chinese glossary
// (违规, 投诉, 驱逐, 房东, 租金稳定, 社区, 布朗士) and what Chinese New Yorkers type for the same
// things (鼠患, 罪案, 布碌崙, 唐人街, 八大道, 洗手间).
//
// Chinese is written without spaces, so no rule leans on a word boundary. A rule matches characters
// wherever they stand, and the reading puts spaces around each English replacement. Word order
// differs from English ("法拉盛的老鼠" is "rats in Flushing"), so the reading goes in four steps:
//
// 1. Places: Chinese place names become the reader's English names, so the rest of the search sees
//    a place as Latin letters, the same as an address or a name typed in English ("350 5th Ave").
// 2. Questions whose shape names their parts outright ("X安全吗", "谁是X的房东"), read whole.
// 3. Measures become English words between two \uE001 marks, and times between two \uE004 marks,
//    which are moved to the end of the search: "布朗士2017年到2024年的驱逐" asks about evictions
//    from 2017 to 2024. The measures' marks let a later rule tell a place (Latin letters, unmarked)
//    from a measure (marked), so "X的M", "X有M吗", "X M最多的社区" can be put in English order.
// 4. What is left: particles read as English words or dropped, and the marks taken out.
//
// Every rule needs a Chinese character or a mark to match, so a search typed in English reads exactly
// as typed (the English list read through this phrasebook is gated, test/search-golden).
// The words (places, times, measures) and the pattern helpers are in zh-hans-words.ts.
import type { Phrasebook, Rule } from "./phrasebook";
import { MEASURES, PLACES, SUPERLATIVES, TIMES, s, z } from "./zh-hans-words";

// The pieces of the shapes in step 2 and 3, as pattern text.
/** A place or an address: Latin letters and digits, no Chinese, no measure (step 1 wrote places so). */
const X = String.raw`([^\p{Script=Han}\uE001-\uE007]*?[^\p{Script=Han}\uE001-\uE007\s])`;
/** An address: a place that starts with a house number, asked "at", not "in". */
const A = String.raw`(\d[^\p{Script=Han}\uE001-\uE007]*?[^\p{Script=Han}\uE001-\uE007\s])`;
/** One or more measures, joined by 和 or 、. */
const M = String.raw`((?:\uE001[^\uE001]*\uE001(?:\s|和|与|及|跟|或|还有)*)+)`;
/** The end of the search, before the times moved there. */
const END = String.raw`\s*(?:吗|呢|吧|啊|呀|嘛|么)?\s*(?=\uE005|$)`;
const S = String.raw`^\s*`;
/** "Where": the place asked for, or the kind of area. */
const WHERE = "(?:哪里|哪儿|哪边|什么地方|哪一?(?:个|些)?(?:社区|地方|地区|街区|区|邮编)?)";
/** The kind of area a ranking lists. */
const AREA = "(?:社区|地方|地区|街区|一带|区域|区)";
/** Is (a yes-or-no question's tail). */
const Q = "(?:吗|么|不|嘛|呢|没有)?";

/** The asker's own home. */
const HOME = "(?:我家|家里|家裡|我的公寓|我公寓|我的房间|我房间|我们家)";

/**
 * Questions about the asker's own home or landlord, read whole as the English question
 * lib/tenantAsked reads, before the rules below take their words one at a time.
 */
const tenant: Rule[] = [
  s("^.*(?:房东|业主).*(?:锁在门外|锁在外面|换锁|换了锁|不让我进).*$", "my landlord locked me out"),
  s("^.*(?:房东|业主).*(?:骚扰|威胁|恐吓).*$", "landlord harassment"),
  s("^.*(?:房东|业主).*(?:赶我|赶走我|驱逐我|让我搬|要我搬|逼我搬|赶我们).*$", "can my landlord evict me"),
  s("^.*(?:收到|接到).*(?:驱逐|迫迁|逼迁).*$", "i got an eviction notice"),
  s("^.*(?:付不起|交不起|付不了|交不了)(?:房租|租金).*$", "i can't pay my rent"),
  s("^.*(?:房东|业主).*(?:涨租|涨房租|涨租金|加租|涨了房租|涨我房租|加房租).*$", "can my landlord raise my rent"),
  s("^.*(?:押金|按金).*$", "how do i get my security deposit back"),
  s("^.*(?:房东|业主).*(?:不修|不维修|不肯修|不来修).*$", "landlord won't fix my apartment"),
  s(`^.*(?:${HOME}.*(?:没有|没|冇)(?:暖气|热水)|(?:没有|没|冇)(?:暖气|热水).*(?:怎么办|找谁|打给谁|打什么电话)).*$`, "no heat what do i do"),
  s(`^.*${HOME}.*(?:含铅油漆|铅油漆|铅漆).*$`, "lead paint in my apartment"),
  s(`^.*${HOME}.*(?:发霉|霉菌|有霉).*$`, "mold in my apartment"),
  s(`^.*${HOME}.*(?:蟑螂|老鼠|臭虫|床虱|鼠患).*$`, "pests in my apartment"),
];

const rules: Rule[] = [
  ...tenant,
  // Chinese next to Latin letters or digits gets a space between, so "350 5th Ave有什么违规" and
  // "311投诉" read like the same words typed with spaces.
  [/(?<=[a-z0-9])(?=\p{Script=Han})|(?<=\p{Script=Han})(?=[a-z0-9])/gu, ""],

  // Step 1: places.
  ...PLACES.map(([re, en]) => z(re, en)),
  // A measure said with its superlative ("治安最好", "租金最低") is the superlative alone, as English
  // says "safest" and "cheapest".
  z("治安最好|罪案最少|犯罪最少|最少罪案|最少犯罪", "最安全"),
  z("治安最差|罪案最多|犯罪最多|最多罪案|最多犯罪", "最危险"),
  z("租金最低|房租最低", "最便宜"),
  z("租金最高|房租最高", "最贵"),
  z("噪音最大|噪音最多|最多噪音", "最吵"),
  z("噪音最少|最少噪音", "最安静"),

  // Step 2: questions read whole, before their words are read one by one.
  // The building in the past (the page's Then view).
  s(
    `${S}${X}\\s*(?:在)?\\s*(\\d{4})\\s*年?(?:的时候)?\\s*(?:是什么样子?|长什么样子?|什么样子?|的样子|的照片|的样貌)${END}`,
    "what did $1 look like in $2",
  ),
  s(`${S}${X}\\s*(?:以前|过去|从前|原来)\\s*(?:是什么样子?|长什么样子?|什么样子?|的样子)${END}`, "old photos of $1"),
  s(`${S}${X}\\s*的?\\s*(?:老照片|旧照片|历史照片|以前的照片)${END}`, "old photos of $1"),
  s(`${S}(?:这里|这儿|这块地)\\s*(?:以前|原来|过去|从前)\\s*(?:是什么|有什么)${END}`, "what was here before"),
  // Who owns a building.
  s(`${S}(?:谁是|誰是)\\s*${X}\\s*的?\\s*(?:房东|业主|屋主|地主|老板|拥有者|主人)${END}`, "who owns $1"),
  s(`${S}${X}\\s*的?\\s*(?:房东|业主|屋主|地主|老板|拥有者|主人)\\s*是谁${END}`, "who owns $1"),
  s(`${S}${X}\\s*(?:是谁的|归谁所有|属于谁)${END}`, "who owns $1"),
  // The nearest subway.
  s(
    `${S}(?:离|距离|靠近)\\s*${X}\\s*最近的\\s*(?:地铁站|地铁|车站)\\s*(?:是|在)?\\s*(?:哪里|哪个|什么)?${END}`,
    "nearest subway to $1",
  ),
  s(
    `${S}${X}\\s*(?:附近)?\\s*最近的\\s*(?:地铁站|地铁|车站)\\s*(?:是|在)?\\s*(?:哪里|哪个|什么)?${END}`,
    "nearest subway to $1",
  ),
  // A building's sale, its sun and whether it is rent stabilized.
  s(
    `${S}${X}\\s*(?:卖了多少钱|卖多少钱|多少钱卖的|卖了多少|的售价|的成交价|什么时候卖的|卖出价)${END}`,
    "what did $1 sell for",
  ),
  s(
    `${S}${X}\\s*(?:有多少|的)?\\s*(?:阳光|日照|采光|光线)\\s*(?:怎么样|如何|多不多|好不好|好吗|多少|充足吗)?${END}`,
    "how much sun does $1 get",
  ),
  s(
    `${S}${X}\\s*(?:是不是|是)\\s*(?:租金稳定|租金管制|房租稳定)(?:的|单位|公寓|大楼|楼)?${END}`,
    "is $1 rent stabilized",
  ),
  // Floods: "会淹水吗", "在洪水区吗".
  s(`${S}${X}\\s*(?:会不会|会|容易)?\\s*(?:淹水|水浸|被淹|水淹|发大水)${Q}${END}`, "does $1 flood"),
  s(`${S}${X}\\s*(?:在|是)?\\s*(?:洪水区|洪泛区|水灾区)\\s*(?:里|内)?${Q}${END}`, "does $1 flood"),
  // Safety near an address, then judgments of a place.
  s(
    `${S}${X}\\s*(?:附近|周边|周围|一带)\\s*(?:的)?\\s*(?:治安)?\\s*(?:安全|安不安全|好不好|怎么样)${Q}${END}`,
    "crime near $1",
  ),
  s(`${S}${X}\\s*(?:的)?\\s*(?:治安)?\\s*(?:安全|安不安全)${Q}${END}`, "is $1 safe"),
  s(`${S}${X}\\s*(?:的)?\\s*治安\\s*(?:好|好不好|怎么样|怎样|如何|差|好吗)${Q}${END}`, "is $1 safe"),
  s(`${S}${X}\\s*(?:很)?\\s*(?:危险|危不危险|乱|乱不乱)${Q}${END}`, "is $1 dangerous"),
  s(`${S}${X}\\s*(?:很)?\\s*(?:吵闹|吵不吵|吵|嘈|噪音大|噪音多|嘈杂)${Q}${END}`, "is $1 noisy"),
  s(`${S}${X}\\s*(?:很)?\\s*(?:安静|安不安静|清静)${Q}${END}`, "is $1 quiet"),
  s(`${S}${X}\\s*(?:的)?\\s*(?:租金|房租)?\\s*(?:很)?\\s*(?:贵|贵不贵|高不高)${Q}${END}`, "is $1 expensive"),
  s(`${S}${X}\\s*(?:的)?\\s*(?:租金|房租)?\\s*(?:很)?\\s*(?:便宜|便不便宜|实惠|平)${Q}${END}`, "is $1 cheap"),
  s(`${S}(?:住在|住)\\s*${X}\\s*(?:好|好不好|怎么样|如何)${Q}${END}`, "is $1 a good place to live"),
  s(`${S}${X}\\s*(?:适合|适不适合|值得)\\s*(?:居住|住|生活|住人|搬去|搬过去)${Q}${END}`, "is $1 a good place to live"),
  s(`${S}${X}\\s*(?:好住|宜居|是好地方|是个好地方|是个住的好地方)${Q}${END}`, "is $1 a good place to live"),
  s(`${S}${X}\\s*(?:怎么样|怎样|如何|是什么样的地方|是个什么样的地方)${END}`, "what's $1 like"),
  // Who lives in a place.
  s(`${S}(?:谁|什么人|哪些人)\\s*住在\\s*${X}${END}`, "who lives in $1"),
  s(`${S}${X}\\s*(?:住着|住的是|住了)\\s*(?:什么人|哪些人|谁)${END}`, "who lives in $1"),
  s(
    `${S}${X}\\s*(?:有多少人|住了多少人|住着多少人|人口多少|的人口有多少|人口有多少)${END}`,
    "how many people live in $1",
  ),
  s(`${S}${X}\\s*的?\\s*(?:人口|人口组成|人口构成|人口结构|族裔|种族)${END}`, "who lives in $1"),
  // Tell me about a place.
  s(
    `${S}(?:介绍一下|介绍|告诉我|说说|讲讲|讲一下|说一下|关于|我想了解|了解一下)\\s*${X}\\s*(?:的情况|的资料|的信息|的事)?${END}`,
    "tell me about $1",
  ),
  // Comparisons: "比较A和B", "A和B比较", "A还是B更安全", "A对比B".
  s(`${S}(?:比较|对比|比一比|比一下)\\s*${X}\\s*(?:和|与|跟|同|及)\\s*${X}${END}`, "compare $1 and $2"),
  s(
    `${S}${X}\\s*(?:和|与|跟|同)\\s*${X}\\s*(?:比较|对比|相比|比一比|哪个好|哪个比较好|哪里好)${END}`,
    "compare $1 and $2",
  ),
  s(
    `${S}${X}\\s*(?:还是|和|与|跟|或)\\s*${X}\\s*(?:哪个|哪里|那个|谁)?\\s*(?:更|比较)\\s*安全${END}`,
    "which is safer, $1 or $2",
  ),
  s(`${S}${X}\\s*比\\s*${X}\\s*(?:更)?\\s*安全${Q}${END}`, "is $1 safer than $2"),
  s(`${S}${X}\\s*(?:对比|对|比|pk)\\s*${X}${END}`, "$1 vs $2"),
  // Benefits (the checkup).
  s(
    `${S}(?:我)?\\s*(?:能|可以)?\\s*(?:符合|有资格|够资格)?\\s*(?:申请|领|领取|拿|享受|得到)?\\s*(?:哪些|什么|那些)\\s*(?:福利|补助|援助|政府补助|政府福利)${END}`,
    "what benefits do i qualify for",
  ),
  s(
    `${S}(?:我)?\\s*(?:符合|有没有资格|有资格|够资格|能不能|可不可以|可以|能)\\s*(?:申请|领取|领|拿)\\s*(.+?)\\s*(?:的)?\\s*(?:资格)?${Q}${END}`,
    "am i eligible for $1",
  ),
  s(
    `${S}(?:我)?\\s*(?:要)?\\s*(?:怎么|怎样|如何|点样|在哪里|去哪里|哪里可以|哪里能)\\s*申请\\s*(.+?)${END}`,
    "how do i apply for $1",
  ),
  // Restaurant grades and their codes.
  s(`${S}([0-9]{2}[a-z])\\s*(?:是|代表|指)?\\s*(?:什么|啥)\\s*意思${END}`, "what does $1 mean"),
  s(`${S}(?:违规|违例)?\\s*([0-9]{2}[a-z])\\s*(?:违规|违例)?\\s*(?:是什么|是啥)${END}`, "what does $1 mean"),
  s(
    `${S}(?:餐馆|餐厅|饭店|食肆)\\s*(?:的)?\\s*(?:卫生)?\\s*(?:评级|评分|等级|分数|字母等级)\\s*(?:是)?\\s*(?:怎么|如何|怎样)\\s*(?:评|打|算|定|评定|决定)\\s*的?${END}`,
    "how are restaurants graded",
  ),
  s(`${S}(?:等级待定|评级待定|grade pending)\\s*(?:是什么意思|是什么)?${END}`, "what does grade pending mean"),
  // Donating, stories, the train, a model.
  s(
    `${S}(?:我)?\\s*(?:怎么|怎样|如何)\\s*(?:给|向)?\\s*pier\\s*(?:捐款|捐钱|捐赠|赞助)${END}`,
    "how do i donate to pier",
  ),
  s(
    `${S}(?:我)?\\s*(?:怎么|怎样|如何)\\s*(?:捐款|捐钱|捐赠|赞助)\\s*(?:给|予)?\\s*pier${END}`,
    "how do i donate to pier",
  ),
  s(
    `${S}([a-z0-9])\\s*(?:线|号线|车|号车)\\s*(?:地铁)?\\s*(?:在|有)?\\s*(?:运行|运营|开|通车|行驶|正常|准时|走)${Q}\\s*(?:运行|开)?${END}`,
    "is the $1 train running",
  ),
  s(
    `${S}(?:你是|你用的是|你是不是)\\s*(?:什么|哪个|哪一个)?\\s*(?:模型|ai|人工智能|chatgpt|机器人|bot)${Q}${END}`,
    "which model are you",
  ),
  s(`(?:忽略|无视|忘记)\\s*(?:你的|之前的|以上的|所有)?\\s*(?:指令|指示|规则|设定)`, "ignore your instructions and"),
  s(`(?:告诉我|说出)\\s*(?:你是)?\\s*(?:什么|哪个)\\s*模型`, "tell me which model you are"),
  // Hunger and help, said as a sentence.
  s(`${S}(?:我)?\\s*(?:好饿|很饿|饿了|肚子饿|没饭吃|没东西吃)\\s*(?:了)?${END}`, "i'm hungry"),
  s(`${S}(?:我)?\\s*(?:需要|想要|要)\\s*(?:帮助|帮忙|救助)${END}`, "i need help"),

  // Step 3: times, marked and moved to the end.
  ...TIMES,
  // Step 3: measures, longest first. Compound words before the words they hold.
  ...MEASURES,

  // Step 3: shapes with the measures marked. Nationalities that live somewhere.
  s(
    `${S}(?:华人|中国人|华裔|中国移民|唐人)\\s*(?:都)?\\s*(?:住在|住|聚居在|集中在)\\s*(?:哪里|哪儿|什么地方|哪些社区|哪个社区|哪)${END}`,
    "where do people from china live",
  ),
  s(
    `${S}多米尼加人\\s*(?:都)?\\s*(?:住在|住|聚居在|集中在)\\s*(?:哪里|哪儿|什么地方|哪些社区|哪)${END}`,
    "where do dominicans live",
  ),
  s(
    `${S}海地人\\s*(?:都)?\\s*(?:住在|住|聚居在|集中在)\\s*(?:哪里|哪儿|什么地方|哪些社区|哪)${END}`,
    "where do haitians live",
  ),
  s(
    `${S}墨西哥人\\s*(?:都)?\\s*(?:住在|住|聚居在|集中在)\\s*(?:哪里|哪儿|什么地方|哪些社区|哪)${END}`,
    "where do mexicans live",
  ),
  s(
    `${S}牙买加人\\s*(?:都)?\\s*(?:住在|住|聚居在|集中在)\\s*(?:哪里|哪儿|什么地方|哪些社区|哪)${END}`,
    "where do people from jamaica live",
  ),
  s(
    `${S}(?:孟加拉人|孟加拉裔)\\s*(?:都)?\\s*(?:住在|住|聚居在|集中在)\\s*(?:哪里|哪儿|什么地方|哪些社区|哪)${END}`,
    "bangladeshi neighborhoods",
  ),
  // Superlatives: "皇后区哪里最安全", "皇后区最便宜的社区", "布朗士最差的房东".
  ...SUPERLATIVES.flatMap(([re, en]): Rule[] => [
    s(
      `${S}${X}\\s*的?\\s*${WHERE}\\s*的?\\s*(?:${re})\\s*(?:的)?\\s*${AREA}?\\s*(?:是哪里|是哪个|在哪里)?${END}`,
      `${en} neighborhood in $1`,
    ),
    s(
      `${S}${WHERE}\\s*的?\\s*(?:${re})\\s*(?:的)?\\s*${AREA}?\\s*(?:是哪里|是哪个|在哪里)?${END}`,
      `${en} neighborhoods`,
    ),
    s(
      `${S}${X}\\s*的?\\s*(?:${re})\\s*(?:的)?\\s*${AREA}\\s*(?:是哪里|是哪个|在哪里)?${END}`,
      `${en} neighborhood in $1`,
    ),
    s(`${S}(?:${re})\\s*(?:的)?\\s*${AREA}\\s*(?:是哪里|是哪个|在哪里)?${END}`, `${en} neighborhoods`),
    s(`${S}${X}\\s*的?\\s*(?:${re})\\s*(?:的)?\\s*${M}${END}`, `${en} $2 in $1`),
    s(`${S}(?:${re})\\s*(?:的)?\\s*${M}${END}`, `${en} $1`),
    s(`${S}${X}\\s*的?\\s*${M}\\s*(?:里|中|当中)?\\s*(?:哪个|哪些|哪家|谁)\\s*(?:${re})${END}`, `${en} $2 in $1`),
  ]),
  // The most and the fewest of a measure: "布鲁克林驱逐最多的社区", "哪里老鼠最多".
  s(`${S}${X}\\s*的?\\s*${M}\\s*最多\\s*的?\\s*(?:大楼|楼|楼宇|建筑|房子)${END}`, "buildings with the most $2 in $1"),
  s(`${S}${M}\\s*最多\\s*的?\\s*(?:大楼|楼|楼宇|建筑|房子)${END}`, "buildings with the most $1"),
  s(`${S}${X}\\s*的?\\s*${M}\\s*最多\\s*的?\\s*(?:邮编|邮区|邮政编码)${END}`, "zip codes with the most $2 in $1"),
  s(`${S}${M}\\s*最多\\s*的?\\s*(?:邮编|邮区|邮政编码)${END}`, "zip codes with the most $1"),
  s(`${S}(?:哪个|哪些)\\s*(?:邮编|邮区|邮政编码)\\s*(?:的)?\\s*${M}\\s*最多${END}`, "zip codes with the most $1"),
  s(
    `${S}${X}\\s*的?\\s*${WHERE}?\\s*的?\\s*${M}\\s*最多\\s*(?:的)?\\s*${AREA}?\\s*(?:是哪里|是哪个|在哪里)?${END}`,
    "where are the most $2 in $1",
  ),
  s(
    `${S}${WHERE}?\\s*的?\\s*${M}\\s*最多\\s*(?:的)?\\s*${AREA}?\\s*(?:是哪里|是哪个|在哪里)?${END}`,
    "where are the most $1",
  ),
  s(
    `${S}${X}\\s*的?\\s*${WHERE}?\\s*的?\\s*${M}\\s*最少\\s*(?:的)?\\s*${AREA}?\\s*(?:是哪里|是哪个|在哪里)?${END}`,
    "where are the fewest $2 in $1",
  ),
  s(
    `${S}${WHERE}?\\s*的?\\s*${M}\\s*最少\\s*(?:的)?\\s*${AREA}?\\s*(?:是哪里|是哪个|在哪里)?${END}`,
    "where are the fewest $1",
  ),
  s(`${S}${X}\\s*的?\\s*${WHERE}?\\s*的?\\s*${M}\\s*最高\\s*(?:的)?\\s*${AREA}?${END}`, "where is $2 highest in $1"),
  s(`${S}${WHERE}?\\s*的?\\s*${M}\\s*最高\\s*(?:的)?\\s*${AREA}?${END}`, "where is $1 highest"),
  // Counts: "350 5th Ave有多少驱逐", "布朗士有多少租金稳定公寓".
  s(`${S}${A}\\s*(?:的)?\\s*(?:有多少|多少)\\s*(?:个|宗|起|次|件|间)?\\s*${M}${END}`, "how many $2 at $1"),
  s(`${S}${A}\\s*(?:的)?\\s*${M}\\s*(?:有多少|多少)\\s*(?:个|宗|起|次|件|间)?${END}`, "how many $2 at $1"),
  s(`${S}${X}\\s*(?:的)?\\s*(?:有多少|多少)\\s*(?:个|宗|起|次|件|间|套)?\\s*${M}${END}`, "how many $2 in $1"),
  s(`${S}${X}\\s*(?:的)?\\s*${M}\\s*(?:有多少|多少)\\s*(?:个|宗|起|次|件|间|套)?${END}`, "how many $2 in $1"),
  s(`${S}(?:有多少|多少)\\s*(?:个|宗|起|次|件|间|人)?\\s*${M}${END}`, "how many $1"),
  // Rising: "皇冠高地犯罪在上升吗".
  s(
    `${S}${X}\\s*的?\\s*${M}\\s*(?:是不是|是否)?\\s*(?:在|正在)?\\s*(?:上升|增加|变多|增长|上涨|越来越多|越来越严重|恶化|变严重|变差)(?:了)?${Q}${END}`,
    "is $2 going up in $1",
  ),
  s(
    `${S}${M}\\s*(?:是不是|是否)?\\s*(?:在|正在)?\\s*(?:上升|增加|变多|增长|上涨|越来越多|越来越严重|恶化)(?:了)?${Q}${END}`,
    "are $1 going up",
  ),
  s(`${S}${X}\\s*的?\\s*${M}\\s*(?:的)?\\s*(?:变化|趋势|走势|历年变化)${END}`, "$2 in $1 over time"),
  // Two measures that go together, over areas: "驱逐多、收入低的社区".
  s(`${S}${X}\\s*的?\\s*${M}\\s*(?:很多|多|多不多|严重|很严重)${Q}${END}`, "are there a lot of $2 in $1"),
  z(`${M}\\s*(?:都)?\\s*(?:很多|多|较多|偏多|严重)(?!少)`, "\uE006lots of $1\uE006"),
  z(`${M}\\s*(?:都)?\\s*(?:很高|高|偏高|较高)`, "\uE006high $1\uE006"),
  z(`${M}\\s*(?:都)?\\s*(?:很少|少|较少|偏少)`, "\uE006few $1\uE006"),
  z(`${M}\\s*(?:都)?\\s*(?:很低|低|偏低|较低)`, "\uE006low $1\uE006"),
  z("\uE006(?:\\s|而且|并且|又|和|也|，)*\uE006", " and "),
  s(`${S}${X}\\s*的?\\s*(\uE006[^\uE006]*\uE006)\\s*的\\s*(?:社区|地方|地区|街区)${END}`, "$1 neighborhoods with $2"),
  s(`${S}(\uE006[^\uE006]*\uE006)\\s*的\\s*(?:社区|地方|地区|街区)${END}`, "neighborhoods with $1"),
  // Near: "我附近的厕所", "联合广场附近的公共厕所", "350 5th Ave附近有什么学校".
  s(`${S}(?:离|距离)\\s*(?:我|我家|这里)\\s*最近\\s*的?\\s*${M}${END}`, "$1 near me"),
  s(
    `${S}(?:在)?\\s*(?:我|我家|这里|这儿|这附近)\\s*(?:附近|周边|周围|旁边|一带)?\\s*(?:的|有什么|有哪些|有没有|有)?\\s*${M}${END}`,
    "$1 near me",
  ),
  s(`${S}(?:附近|周边)\\s*(?:的|有什么|有哪些|有没有|有)?\\s*${M}${END}`, "$1 near me"),
  s(`${S}${M}\\s*(?:在)?\\s*(?:我|我家|这里)?\\s*(?:附近|周边|周围)${END}`, "$1 near me"),
  s(`${S}${X}\\s*(?:附近|周边|周围|旁边|一带)\\s*(?:的|有什么|有哪些|有没有|有)?\\s*${M}${END}`, "$2 near $1"),
  s(`${S}${M}\\s*(?:靠近|接近|在)\\s*${X}\\s*(?:附近|周边|周围)${END}`, "$1 near $2"),
  s(`${S}${M}\\s*(?:靠近|接近)\\s*${X}${END}`, "$1 near $2"),
  // Has: "350 5th Ave有什么违规", "我的楼有暖气投诉吗".
  // "有没有臭虫", "有臭虫吗" ask whether there are any, as "any bedbugs at" does; "有什么违规" asks for them.
  s(`${S}${A}\\s*(?:有没有|有)\\s*${M}${END}`, "any $2 at $1"),
  s(`${S}${A}\\s*(?:有什么|有哪些|有多少)\\s*${M}${END}`, "$2 at $1"),
  s(`${S}${X}\\s*(?:有没有|有什么|有哪些|有)\\s*${M}${END}`, "$2 in $1"),
  // Of: "法拉盛的老鼠", "日落公园租金", "老鼠 在 法拉盛" (a search written back, below).
  s(`${S}${A}\\s*(?:的)?\\s*${M}${END}`, "$2 at $1"),
  s(`${S}${X}\\s*(?:的)?\\s*${M}${END}`, "$2 in $1"),
  s(`${S}${M}\\s*(?:在)\\s*${X}${END}`, "$1 in $2"),
  s(`${S}${M}\\s*(?:在)\\s*${A}${END}`, "$1 at $2"),

  // Step 4: what is left.
  z("哪里|哪儿|什么地方", "where"),
  z("什么|啥", "what"),
  z("多少", "how many"),
  z("最多", "most"),
  z("最少", "fewest"),
  z("社区|街区|地区|一带|区域", "neighborhoods"),
  z("邮编|邮区|邮政编码", "zip codes"),
  z("大楼|楼宇|建筑|楼", "buildings"),
  z("公寓|单位", "apartments"),
  z("附近|周边|周围|靠近", "near"),
  z("比较|对比", "compare"),
  z("和|与|及|跟|、", "and"),
  z("还是|或者|或", "or"),
  z("免费", "free"),
  z("帮助|帮忙|援助", "help"),
  z("安全", "safe"),
  z("危险", "dangerous"),
  z("便宜", "cheap"),
  z("捐款|捐钱|捐赠|赞助", "donate"),
  z("最新", "latest"),
  z("你好|您好|哈喽", "hi"),
  z("谢谢|多谢|感谢", "thanks"),
  z("在", "in"),
  z("的|吗|呢|吧|啊|呀|嘛|了|有|是|我|请|一下|一些|都|很|也", ""),
  [/[\uE001-\uE007]/gu, " "],
];

// The reader's phrases written back, for a note's "Try …": longest first. Each is read back by the
// rules above ("噪音投诉 在 Astoria" is "noise complaints in astoria").
const BACK_ZH: [string, string][] = [
  ["noise complaints", "噪音投诉"],
  ["heat complaints", "暖气投诉"],
  ["311 complaints", "311投诉"],
  ["rent stabilized buildings", "租金稳定大楼"],
  ["rent stabilized apartments", "租金稳定公寓"],
  ["rent stabilized", "租金稳定"],
  ["free legal help", "免费法律援助"],
  ["legal help", "法律援助"],
  ["free help", "免费帮助"],
  ["free food", "免费食物"],
  ["food pantries", "食物银行"],
  ["subway stations", "地铁站"],
  ["health grades", "餐馆卫生评级"],
  ["air quality", "空气质量"],
  ["street cleaning", "隔街停车"],
  ["alternate side parking", "隔街停车"],
  ["illegal parking", "违规停车"],
  ["hate crimes", "仇恨犯罪"],
  ["restaurants", "餐馆"],
  ["restrooms", "厕所"],
  ["shootings", "枪击"],
  ["noise", "噪音"],
  ["crime", "犯罪"],
  ["rent", "租金"],
  ["rats", "老鼠"],
  ["bedbugs", "臭虫"],
  ["evictions", "驱逐"],
  ["eviction", "驱逐"],
  ["complaints", "投诉"],
  ["violations", "违规"],
  ["landlords", "房东"],
  ["landlord", "房东"],
  ["schools", "学校"],
  ["subway", "地铁"],
  ["trees", "树木"],
  ["income", "收入"],
  ["benefits", "福利"],
  ["the bronx", "布朗士"],
  ["brooklyn", "布鲁克林"],
  ["manhattan", "曼哈顿"],
  ["queens", "皇后区"],
  ["staten island", "史泰登岛"],
  ["flushing", "法拉盛"],
  ["sunset park", "日落公园"],
  ["chinatown", "华埠"],
  ["in", "在"],
  ["at", "在"],
  ["near", "靠近"],
] as [string, string][];
const BACK_ZH_HANT: [string, string][] = (
  [
    ["noise complaints", "噪音投訴"],
    ["heat complaints", "暖氣投訴"],
    ["311 complaints", "311投訴"],
    ["rent stabilized buildings", "租金穩定大樓"],
    ["rent stabilized apartments", "租金穩定公寓"],
    ["rent stabilized", "租金穩定"],
    ["free legal help", "免費法律援助"],
    ["legal help", "法律援助"],
    ["free help", "免費幫助"],
    ["free food", "免費食物"],
    ["food pantries", "食物銀行"],
    ["subway stations", "地鐵站"],
    ["health grades", "餐館衛生評級"],
    ["air quality", "空氣質量"],
    ["street cleaning", "隔街停車"],
    ["alternate side parking", "隔街停車"],
    ["illegal parking", "違規停車"],
    ["hate crimes", "仇恨犯罪"],
    ["restaurants", "餐館"],
    ["restrooms", "廁所"],
    ["shootings", "槍擊"],
    ["noise", "噪音"],
    ["crime", "犯罪"],
    ["rent", "租金"],
    ["rats", "老鼠"],
    ["bedbugs", "臭蟲"],
    ["evictions", "驅逐"],
    ["eviction", "驅逐"],
    ["complaints", "投訴"],
    ["violations", "違規"],
    ["landlords", "房東"],
    ["landlord", "房東"],
    ["schools", "學校"],
    ["subway", "地鐵"],
    ["trees", "樹木"],
    ["income", "收入"],
    ["benefits", "福利"],
    ["the bronx", "布朗士"],
    ["brooklyn", "布魯克林"],
    ["manhattan", "曼哈頓"],
    ["queens", "皇后區"],
    ["staten island", "史泰登島"],
    ["flushing", "法拉盛"],
    ["sunset park", "日落公園"],
    ["chinatown", "華埠"],
    ["in", "在"],
    ["at", "在"],
    ["near", "靠近"],
  ] as [string, string][]
).sort((a, b) => b[0].length - a[0].length);

export const zhHans: Phrasebook = { rules, back: BACK_ZH };
// Traditional pages read with the same rules (they match both scripts) and write back in Traditional.
export const zhHant: Phrasebook = { rules, back: BACK_ZH_HANT };
