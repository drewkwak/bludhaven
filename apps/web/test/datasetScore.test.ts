import { expect, test } from "bun:test";
import { datasetScore, topicWords, type AskDataset } from "../src/ask/catalog";

const ds = (id: string, name: string): AskDataset => ({ id, name, noun: "records", kind: "count", levels: ["tract"], years: [2020, 2024], categories: [], words: [] });
const aed = ds("aed", "New York City Automated External Defibrillator (AED) Inventory");
const bronx = ds("bp", "Bronx Borough President Capital Budget");

test("plural topic words meet a singular name", () => {
  expect(datasetScore(aed, "where are the defibrillators in Manhattan")).toBe(1);
});

test("borough and question words don't count toward a match", () => {
  expect(datasetScore(bronx, "fire stations in the Bronx")).toBe(0);
  expect(topicWords("where are the fire stations in the Bronx")).toEqual(["fire", "station"]);
});

test("pre-k reads as one word", () => {
  expect(datasetScore(ds("upk", "Universal Pre-K (UPK) School Locations"), "pre-k programs in Queens")).toBe(1);
});
