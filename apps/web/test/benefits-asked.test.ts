import { expect, test } from "bun:test";
import { benefitsAsked } from "../src/lib/benefits/asked";
import { helpKindsOf } from "../src/lib/helpAsk";

test("asking what help a household can get opens the checkup", () => {
  for (const q of [
    "benefits",
    "what benefits do i qualify for",
    "am I eligible for SNAP?",
    "do i qualify for food stamps",
    "how do i apply for medicaid",
    "can we get WIC",
    "how to sign up for fair fares",
    "help paying my heating bill",
    "nyc benefits",
    "government assistance programs I'm eligible for",
    "am i eligible for section 8",
    "how do i apply for head start",
    "do i qualify for the medicare savings program",
    "how to apply for unemployment",
    "can i get a free eviction lawyer",
    "how do i sign up for syep",
    "am i eligible for sche",
    "how to apply for a free air conditioner",
  ])
    expect([q, benefitsAsked(q)]).toEqual([q, true]);
});

test("asking where the help is stays with the map, and other uses of the words stay out", () => {
  for (const q of [
    "snap office near me",
    "where can i apply for food stamps",
    "benefits center in the bronx",
    "medicaid office in brooklyn",
    "benefits of living in astoria",
    "who qualifies for rent stabilization",
    "is 350 5th ave rent stabilized",
    "food pantry near me",
    "section 8 apartments in queens",
    "head start near me",
  ])
    expect([q, benefitsAsked(q)]).toEqual([q, false]);
  expect(helpKindsOf("where can i apply for food stamps")).toEqual(["benefits"]);
});
