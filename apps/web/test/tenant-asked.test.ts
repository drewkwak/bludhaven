import { describe, expect, test } from "bun:test";
import { readerWords } from "../src/lib/lang";
import { tenantAsked, type TenantTopic } from "../src/lib/tenantAsked";

const ASKED: Record<TenantTopic, string[]> = {
  heat: [
    "no heat what do i do",
    "my heat is not working",
    "my apartment is freezing",
    "is it illegal to have no hot water",
    "we have no heat",
    "landlord won't turn on the heat",
  ],
  eviction: [
    "can my landlord evict me",
    "i got an eviction notice",
    "how do i fight an eviction",
    "i can't pay my rent",
    "landlord wants to kick me out",
  ],
  lockout: ["my landlord locked me out", "landlord changed the locks", "illegal eviction"],
  rent: [
    "can my landlord raise my rent 10%",
    "how much can a landlord raise the rent",
    "landlord raised my rent",
    "is my rent increase legal",
  ],
  repairs: ["landlord won't fix my ceiling", "how do i get my landlord to make repairs", "leak in my apartment"],
  mold: ["mold in my apartment", "what do i do about mold"],
  pests: ["bedbugs what do i do", "roaches in my apartment", "my landlord won't exterminate"],
  lead: ["lead paint in my apartment", "peeling paint what are my rights"],
  deposit: ["how do i get my security deposit back", "landlord kept my deposit"],
  harassment: ["landlord harassment", "my landlord is threatening me", "landlord offered me a buyout"],
};

describe("tenantAsked", () => {
  for (const [topic, qs] of Object.entries(ASKED))
    test(topic, () => {
      for (const q of qs) expect(`${q}: ${tenantAsked(q)}`).toBe(`${q}: ${topic}`);
    });

  test("counts, places, records and offices are not this", () => {
    const other = [
      "evictions in bushwick",
      "evictions",
      "no heat",
      "heat complaints in the bronx",
      "worst landlords",
      "rent increases by neighborhood",
      "where is rent rising fastest",
      "does my building have bedbugs",
      "are there rats in my building",
      "mold complaints at 350 5th ave",
      "tenant lawyer",
      "free lawyer for my eviction in brooklyn",
      "my heat doesn't work at Stuyvesant Town",
      "rats near union square",
      "bike repair shops",
      "bedbugs in astoria",
      "lead paint violations",
      "rent in astoria",
    ];
    for (const q of other) expect([q, tenantAsked(q)]).toEqual([q, undefined]);
  });

  test("Spanish and Chinese questions reach the same topic", async () => {
    const said: [string, "es" | "zh-hans", TenantTopic][] = [
      ["no tengo calefacción, ¿qué hago?", "es", "heat"],
      ["¿Mi casero me puede desalojar?", "es", "eviction"],
      ["mi casero me subió la renta", "es", "rent"],
      ["mi casero cambió la cerradura", "es", "lockout"],
      ["hay moho en mi apartamento", "es", "mold"],
      ["cómo recupero mi depósito", "es", "deposit"],
      ["mi casero no arregla nada", "es", "repairs"],
      ["tengo chinches en mi apartamento", "es", "pests"],
      ["mi casero me acosa", "es", "harassment"],
      ["pintura con plomo en mi apartamento", "es", "lead"],
      ["家里没有暖气怎么办", "zh-hans", "heat"],
      ["房东可以赶我走吗", "zh-hans", "eviction"],
      ["房东涨房租怎么办", "zh-hans", "rent"],
      ["房东把我锁在门外", "zh-hans", "lockout"],
      ["家里发霉怎么办", "zh-hans", "mold"],
      ["房东不退押金", "zh-hans", "deposit"],
      ["房东不修东西怎么办", "zh-hans", "repairs"],
      ["家里有蟑螂怎么办", "zh-hans", "pests"],
      ["房东骚扰我", "zh-hans", "harassment"],
      ["家里有含铅油漆怎么办", "zh-hans", "lead"],
    ];
    for (const [q, lang, topic] of said) expect([q, tenantAsked(await readerWords(q, lang))]).toEqual([q, topic]);
  });
});
