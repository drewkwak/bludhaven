import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { benefitsTitleSize } from "../src/benefits";

const LOCALES = ["en", "es", "zh-hans", "zh-hant"];
async function msg(l: string): Promise<Record<string, unknown>> {
  const data: unknown = JSON.parse(await Bun.file(resolve(import.meta.dir, `../../web/messages/${l}.json`)).text());
  return Object.fromEntries(Object.entries(data !== null && typeof data === "object" ? data : {}));
}

describe("benefits share card", () => {
  test("every language has its card's words and a drawn card", async () => {
    for (const l of LOCALES) {
      const m = await msg(l);
      expect(m.benefits_og_title).toBeTruthy();
      // No program count: the checkup keeps growing, and a shared card stays cached for days.
      expect(String(m.benefits_og_sub)).not.toMatch(/\d|\{n\}/);
      expect(existsSync(resolve(import.meta.dir, `../../web/public/og/benefits${l === "en" ? "" : `-${l}`}.png`))).toBe(
        true,
      );
    }
  });

  test("the title sizes down to stay on two lines, Chinese a step smaller", () => {
    expect(benefitsTitleSize("Free help you may qualify for.")).toBe(76);
    expect(benefitsTitleSize("Ayuda gratis que podrías recibir.")).toBe(68);
    expect(benefitsTitleSize("您可能符合资格的免费援助")).toBe(68);
    expect(benefitsTitleSize("A much longer title that would never fit on two lines at the largest size")).toBeLessThan(
      76,
    );
  });
});
