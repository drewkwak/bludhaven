import { describe, expect, test } from "bun:test";
import { digest, watchFooter } from "../src/features/watch/digest";
import { gist, topicOf } from "../src/features/watch/gist";

const hpd = (type: string, detail: string) => ({ type, detail });

describe("Chinese gists", () => {
  test("HPD texts land on the right topic", () => {
    const cases: [string, string][] = [
      ["A HMC: FILE AN ANNUAL BEDBUG REPORT WITH HPD", "bedbug"],
      ["§ 27-2017.4 ADM CODE ABATE THE NUISANCE CONSISTING OF MICE IN THE ENTIRE APARTMENT", "pests"],
      ["§ 27-2005, 2007 ADM CODE REMOVE THE ENCUMBRANCE OBSTRUCTING EGRESS FROM FIRE ESCAPES", "egress"],
      ["§ 27-2056.6 ADM CODE - CORRECT THE LEAD-BASED PAINT HAZARD", "lead"],
      ["§ 27-2031 ADM CODE PROVIDE HOT WATER AT ALL HOURS", "water"],
      ["§ 27-2005 ADM CODE PROPERLY SECURE THE LOOSE RADIATOR", "heat"],
      ["§ 27-2005 ADM CODE REPAIR THE BROKEN OR DEFECTIVE PLASTERED SURFACES AND PAINT", "plaster"],
      ["§ 27-2073 ADM CODE - DISCONTINUE UNLAWFUL COOKING SPACE OR FILE PLANS", "conversion"],
      ["§ 27-2045 ADM CODE REPAIR OR REPLACE THE SMOKE DETECTOR", "alarm"],
    ];
    for (const [d, k] of cases) expect(topicOf("hpdviol", hpd("B", d))?.key).toBe(k);
  });

  test("an HPD gist says what, what to do, the usual deadline and to certify", () => {
    const g = gist("hpdviol", hpd("C", "ABATE THE NUISANCE CONSISTING OF MICE"), "zh-hans");
    expect(g[0]).toBe("老鼠、蟑螂等虫害：请专业人员灭虫，并堵住虫鼠进出的缝隙。");
    expect(g[1]).toBe("C类违规，通常须在21天内修好。期限以违规通知上的日期为准。");
    expect(g[2]).toContain("eCertification");
    expect(gist("hpdviol", hpd("C", "PROVIDE HOT WATER"), "zh-hant")[1]).toContain("立即");
    expect(gist("hpdviol", hpd("A", "REPAIR THE FLOOR"), "zh-hans")[1]).toContain("90天");
  });

  test("ECB summonses always carry the hearing warning; unknown texts get no guess", () => {
    const g = gist(
      "ecb",
      {
        type: "Construction",
        detail: "FAILURE TO COMPLY WITH THE COMMISSIONER'S ORDER TO FILE A CERTIFICATE OF CORRECTION",
      },
      "zh-hans",
    );
    expect(g[0]).toContain("整改证明");
    expect(g.at(-1)).toContain("OATH");
    expect(gist("hpdcomp", { type: "HEAT", detail: null }, "zh-hans")).toEqual([]);
    expect(gist("hpdviol", hpd("", "SOMETHING UNHEARD OF"), "zh-hans")).toEqual([]);
  });

  test("only Pro's Chinese emails show the gist", () => {
    const input = (lang: "zh-hans" | "en", explain: boolean) => ({
      lang,
      place: "1 Main St",
      page: "https://pier.nyc/b/1",
      today: "2026-12-14",
      records: [
        {
          lane: "hpdviol" as const,
          rec: {
            date: "2026-12-10",
            id: "1",
            type: "B",
            detail: "MICE IN THE KITCHEN",
            status: null,
            apt: null,
            amount: null,
          },
        },
      ],
      hearings: [],
      open: null,
      footer: watchFooter({ lang, place: "1 Main St", stop: "s", page: "p" }),
      explain,
    });
    expect(digest(input("zh-hans", true))?.text).toContain("中文说明：老鼠");
    expect(digest(input("zh-hans", false))?.text).not.toContain("中文说明");
    expect(digest(input("en", true))?.text).not.toContain("中文");
  });
});
