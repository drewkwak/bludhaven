// Traditional Chinese is written from Simplified by scripts/i18n/zh-hant.ts (ADR 0037): the message
// file, the catalog's names and the phrasebook's letter table are its output, and every code table's
// zh-hant entry must be its zh-hans entry converted.
import { expect, test } from "bun:test";
import { missingHant, sync, toHant } from "../../../scripts/i18n/zh-hant";

test("zh-hant is up to date with zh-hans (run bun scripts/i18n/zh-hant.ts)", () => {
  expect(sync(true)).toEqual([]);
});

test("the conversion keeps New York's words and Taiwan letterforms", () => {
  expect(toHant("皇后区的租金稳定公寓里，房东违规最多")).toBe("皇后區的租金穩定公寓裡，房東違規最多");
  expect(toHant("华埠、布朗士、台")).toBe("華埠、布朗士、台");
  expect(missingHant('{ "zh-hans": "大楼", "zh-hant": "大樓" }')).toEqual([]);
  expect(missingHant('{ "zh-hans": "大楼", "zh-hant": "建築" }')).toEqual(["大楼"]);
});
