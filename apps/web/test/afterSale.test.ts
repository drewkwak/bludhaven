import { expect, test } from "bun:test";
import { monthIndex, type Lot } from "@bludhaven/schema/building";
import { SALE_ODDS, saleWatch } from "../src/features/dossier/afterSale";

const end = monthIndex(2025, 6);
const lot = (e: Lot["e"], rs?: number[]): Lot => ({
  a: null,
  z: null,
  t: null,
  u: 8,
  ut: 8,
  y: 1931,
  f: 3,
  c: "C1",
  lu: "2",
  lon: null,
  lat: null,
  e,
  ...(rs ? { rs } : {}),
});
const sold = monthIndex(2025, 1);

test("a stabilized building sold within two years gets the warning, with construction complaints counted from the sale", () => {
  const w = saleWatch(
    lot(
      { sales: [sold, 1], dobcomp: [sold - 3, 1, sold + 1, 3], "dobcomp:7J": [sold - 3, 1, sold + 1, 2] },
      [2023, 6, 2024, 6],
    ),
    end,
  );
  expect(w?.construction).toBe(2);
  expect(w?.complaints).toBe(3);
  expect(w?.ago).toBe(5);
  expect(w?.before).toEqual({ year: 2024, units: 6 });
  expect(w?.odds).toBe(SALE_ODDS.some);
});

test("no warning without a recent sale or without stabilized apartments", () => {
  expect(saleWatch(lot({ sales: [monthIndex(2022, 1), 1] }, [2021, 6]), end)).toBeNull();
  expect(saleWatch(lot({ sales: [sold, 1] }), end)).toBeNull();
  expect(saleWatch(lot({ sales: [sold, 1] }, [2023, 0, 2024, 0]), end)).toBeNull();
});

test("a build without the category split says nothing about construction complaints", () => {
  const w = saleWatch(lot({ sales: [sold, 1], dobcomp: [sold + 2, 4] }, [2024, 6]), end);
  expect(w?.construction).toBeNull();
  expect(w?.complaints).toBe(4);
  const quiet = saleWatch(lot({ sales: [sold, 1] }, [2024, 6]), end);
  expect(quiet?.construction).toBe(0);
  expect(quiet?.odds).toBe(SALE_ODDS.none);
});
