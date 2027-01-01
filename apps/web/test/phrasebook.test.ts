import { beforeAll, describe, expect, test } from "bun:test";
import { inLanguage, phrasebookFor, readerWords } from "../src/lib/lang";
import { normalize } from "../src/lib/lang/phrasebook";

beforeAll(() => Promise.all([phrasebookFor("es"), phrasebookFor("zh-hans")]));

test("normalize drops accents, Spanish marks and case", () => {
  expect(normalize("¿Es SEGURO Bushwick?")).toBe("es seguro bushwick");
});

test("normalize drops Chinese punctuation", () => {
  expect(normalize("布什维克安全吗？")).toBe("布什维克安全吗");
  expect(normalize("老鼠、噪音，暖气。「法拉盛」（皇后区）！：；")).toBe("老鼠 噪音 暖气 法拉盛 皇后区");
});

test("English searches pass through untouched", async () => {
  expect(await readerWords("Is Bushwick safe?", "en")).toBe("Is Bushwick safe?");
});

test.each([
  ["¿Es seguro Bushwick?", "is bushwick safe"],
  ["¿Es Astoria un buen lugar para vivir?", "is astoria a good place to live"],
  ["¿Cuántos desalojos hay en 350 5th Ave?", "how many evictions at 350 5th ave"],
  ["quejas de ruido en Astoria", "noise complaints in astoria"],
  ["Ratas cerca de 350 5th Ave", "rats near 350 5th ave"],
  ["¿Está funcionando el tren L?", "is the l train running"],
  // "mí" loses its accent in normalize; a "mi" that ends the search has no noun, so it is "me".
  ["ayuda gratis cerca de mí", "free help near me"],
  ["baños cerca de mí", "restrooms near me"],
  ["mi edificio", "my building"],
  // "seguro" before a kind of insurance is insurance, not "safe".
  ["seguro médico", "health insurance"],
  ["seguro de inquilino", "renters insurance"],
  ["¿Es seguro Bushwick?", "is bushwick safe"],
  // A five-digit number after "en" is a ZIP, not a house number; a street address still is one.
  ["renta en 11211", "rent in 11211"],
  ["ratas en 350 5th Ave", "rats at 350 5th ave"],
  // Place names said in Spanish keep their words, so the reader's aliases can place them.
  ["¿Es seguro El Barrio?", "is el barrio safe"],
  ["renta en el barrio chino", "rent in the barrio chino"],
])("reads %p as %p", async (es, en) => {
  expect(await readerWords(es, "es")).toBe(en);
});

test("a place name and an address keep their words", async () => {
  expect(await readerWords("Bed-Stuy", "es")).toBe("bed-stuy");
  expect(await readerWords("350 5th Ave", "es")).toBe("350 5th ave");
});

test("Try suggestions are written back in Spanish", () => {
  expect(inLanguage("noise complaints in Astoria", "es")).toBe("quejas de ruido en Astoria");
  expect(inLanguage("noise complaints in Astoria", "en")).toBe("noise complaints in Astoria");
});

test("a follow-up's clauses stay apart, so the next turn replaces the last one", async () => {
  expect(await readerWords("ratas en Bushwick, en 2019", "es")).toBe("rats in bushwick, in 2019");
  // Read again, as a follow-up fired as a search is, it is unchanged.
  expect(await readerWords("rats in bushwick, in 2019", "es")).toBe("rats in bushwick, in 2019");
});

describe("Chinese", () => {
  test.each([
    // A place's measure, written place first, with or without 的.
    ["法拉盛的老鼠", "rats in flushing"],
    ["日落公园租金", "rent in sunset park"],
    ["华埠免费食物", "free food in chinatown"],
    // An address, typed in English inside the Chinese, with or without spaces.
    ["350 5th Ave 有什么违规", "violations at 350 5th ave"],
    ["350 5th Ave有什么违规？", "violations at 350 5th ave"],
    ["350 5th Ave有臭虫吗", "any bedbugs at 350 5th ave"],
    ["350 5th Ave有多少驱逐", "how many evictions at 350 5th ave"],
    ["谁是350 5th Ave的房东", "who owns 350 5th ave"],
    ["我的楼有暖气投诉吗", "heat complaints in my building"],
    // Ranks: the most of a measure, a superlative, where.
    ["布鲁克林驱逐最多的社区", "where are the most evictions in brooklyn"],
    ["皇后区哪里最安全", "safest neighborhood in queens"],
    ["皇后区最便宜的社区", "cheapest neighborhood in queens"],
    ["布朗士最差的房东", "worst landlords in the bronx"],
    ["违规最多的大楼", "buildings with the most violations"],
    // Judgments, comparisons, trends and times (moved to the end, as English says them).
    ["布什维克安全吗？", "is bushwick safe"],
    ["阿斯托利亚适合居住吗", "is astoria a good place to live"],
    ["比较威廉斯堡和布什维克", "compare williamsburg and bushwick"],
    ["皇冠高地犯罪在上升吗", "is crime going up in crown heights"],
    ["2019年以来布什维克的老鼠", "rats in bushwick since 2019"],
    ["布朗士2017年到2024年的驱逐", "evictions in the bronx from 2017 to 2024"],
    ["威廉斯堡最近的噪音投诉", "noise complaints in williamsburg lately"],
    // "最近的" before a place to go is the nearest, not lately.
    ["离350 5th Ave最近的地铁站", "nearest subway to 350 5th ave"],
    ["离我最近的厕所", "restrooms near me"],
    // Two measures over areas, a chain.
    ["驱逐多、收入低的社区", "neighborhoods with lots of evictions and low income"],
    // Place names: Mandarin, Cantonese and the city's Chinese press spellings.
    ["布朗克斯的驱逐", "evictions in the bronx"],
    ["布碌崙的驱逐", "evictions in brooklyn"],
    ["唐人街", "chinatown"],
    ["中国城的租金", "rent in chinatown"],
    ["华尔街", "financial district"],
    // Traditional characters read as Simplified do.
    ["布魯克林驅逐最多的社區", "where are the most evictions in brooklyn"],
    ["350 5th Ave有什麼違規？", "violations at 350 5th ave"],
    ["皇后區哪裡最安全", "safest neighborhood in queens"],
    ["華埠免費食物", "free food in chinatown"],
  ])("reads %p as %p", async (zh, en) => {
    expect(await readerWords(zh, "zh-hans")).toBe(en);
  });

  test("English searches on a Chinese page read as typed", async () => {
    expect(await readerWords("rats in bushwick, in 2019", "zh-hans")).toBe("rats in bushwick, in 2019");
    expect(await readerWords("350 5th Ave", "zh-hans")).toBe("350 5th ave");
  });

  test("a Chinese search on another page is read as Chinese", async () => {
    expect(await readerWords("法拉盛的老鼠", "en")).toBe("rats in flushing");
    expect(await readerWords("法拉盛的老鼠", "es")).toBe("rats in flushing");
  });

  test("Try suggestions are written back in Chinese, and read back the same", async () => {
    const zh = inLanguage("noise complaints in Astoria", "zh-hans");
    expect(zh).toBe("噪音投诉 在 Astoria");
    expect(await readerWords(zh, "zh-hans")).toBe("noise complaints in astoria");
    expect(await readerWords(inLanguage("rats near 350 5th Ave", "zh-hans"), "zh-hans")).toBe("rats near 350 5th ave");
  });
});
