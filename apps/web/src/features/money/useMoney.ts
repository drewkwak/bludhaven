// The money config the root loader fetched with the page (features/money/money.ts).
import { useRouterState } from "@tanstack/react-router";
import type { Money } from "./config";

const EMPTY: Money = {};
export const useMoney = (): Money =>
  useRouterState({ select: (s) => (s.matches[0]?.loaderData as { money?: Money } | undefined)?.money ?? EMPTY });
