// Ask's public switches (features/ask/flags.server.ts), fetched once with the page by the root
// loader and read anywhere with useAskFlags() (useAskFlags.ts). Client navigations never refetch them.
import { createServerFn } from "@tanstack/react-start";
import { currentAskFlags } from "./flags.server";

export interface AskFlags {
  /** The analysis recipes run on this deployment (ADR 0039). */
  recipes: boolean;
  /** Questions go to Ask, which first picks among the built-in answers (AskRequest.fits). */
  pick: boolean;
}

export const getAskFlags = createServerFn({ method: "GET" }).handler(async (): Promise<AskFlags> => currentAskFlags());
