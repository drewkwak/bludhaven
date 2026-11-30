// The public money config (ADR 0030), fetched once with the page by the root loader and read
// anywhere with useMoney() (useMoney.ts). Client navigations never refetch it.
import { createServerFn } from "@tanstack/react-start";
import type { Money } from "./config";
import { currentMoney } from "./money.server";

export const getMoney = createServerFn({ method: "GET" }).handler(async (): Promise<Money> => currentMoney());
