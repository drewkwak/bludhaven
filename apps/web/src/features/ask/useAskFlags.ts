// Ask's switches the root loader fetched with the page (features/ask/flags.ts).
import { useRouterState } from "@tanstack/react-router";
import type { AskFlags } from "./flags";

const OFF: AskFlags = { recipes: false, pick: false };
export const useAskFlags = (): AskFlags =>
  useRouterState({ select: (s) => (s.matches[0]?.loaderData as { ask?: AskFlags } | undefined)?.ask ?? OFF });
