// bun apps/og/scripts/benefits.ts: draws the benefits checkup's share card in every language, into
// apps/web/public/og/benefits[-{locale}].png (static files, served before the app Worker). Run it again
// when the card's words, the program list or the design change, and bump OG_VERSION.
//
// Hanken has no Chinese, so the Chinese cards add Noto Sans SC/TC, fetched from Google Fonts
// subset to just the characters on the card (network needed only when drawing them).
import { resolve } from "node:path";
import { PROGRAMS } from "../../web/src/lib/benefits/rules";
import { benefitsTree, type BenefitsCopy } from "../src/benefits";
import { renderTree, type ExtraFont } from "../src/render";
import { assets } from "./render";

const LOCALES = ["en", "es", "zh-hans", "zh-hant"] as const;
type Locale = (typeof LOCALES)[number];
/** The programs the list shows: one from each area, the ones most people have heard of. */
const ROWS = ["snap", "medicaid", "fairFares", "heap", "threeK", "idnyc"];
const TABS = ["all", "food", "health", "money"];
const CJK: Partial<Record<Locale, string>> = { "zh-hans": "Noto Sans SC", "zh-hant": "Noto Sans TC" };

const web = resolve(import.meta.dir, "../../web");
export const benefitsImage = (l: Locale) => `/og/benefits${l === "en" ? "" : `-${l}`}.png`;

/** A language's messages, as strings. */
async function messages(l: Locale): Promise<(key: string) => string> {
  const data: unknown = JSON.parse(await Bun.file(resolve(web, `messages/${l}.json`)).text());
  const all = new Map(
    Object.entries(data !== null && typeof data === "object" ? data : {}).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );
  return (key) => {
    const v = all.get(key);
    if (v === undefined) throw new Error(`${l}: no message ${key}`);
    return v;
  };
}

function copyFor(t: (key: string) => string): BenefitsCopy {
  const n = String(PROGRAMS.length);
  const [all, ...tabs] = TABS.map((k) => t(`benefits_area_${k}`));
  return {
    kicker: t("benefits_title"),
    title: t("benefits_og_title"),
    sub: t("benefits_og_sub").replace("{n}", n),
    tabs: [`${all} ${n}`, ...tabs],
    rows: ROWS.map((id) => ({ name: t(`benefits_p_${id}`), what: t(`benefits_d_${id}`) })),
    apply: t("benefits_col_apply"),
  };
}

/** A Google Fonts subset holding only `text`'s characters, as TrueType (what satori reads). */
async function subset(family: string, weight: 400 | 500 | 600, text: string): Promise<ExtraFont> {
  const chars = [...new Set(text)].filter((ch) => ch.charCodeAt(0) > 0x2e7f).join("");
  const css = await (
    await fetch(
      `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${weight}&text=${encodeURIComponent(chars)}`,
    )
  ).text();
  const url = /url\((https:[^)]+)\) format\('truetype'\)/.exec(css)?.[1];
  if (!url) throw new Error(`no ${family} ${weight} subset`);
  return { name: family, weight, data: await (await fetch(url)).arrayBuffer() };
}

if (import.meta.main) {
  const a = await assets();
  for (const l of LOCALES) {
    const copy = copyFor(await messages(l));
    const family = CJK[l];
    const text = [
      copy.kicker,
      copy.title,
      copy.sub,
      copy.apply,
      ...copy.tabs,
      ...copy.rows.flatMap((r) => [r.name, r.what]),
    ].join("");
    const extra = family ? await Promise.all(([400, 500, 600] as const).map((w) => subset(family, w, text))) : [];
    const out = resolve(web, `public${benefitsImage(l)}`);
    await Bun.write(out, await renderTree(benefitsTree(copy), a, extra));
    console.log(`og: wrote ${out}`);
  }
}
