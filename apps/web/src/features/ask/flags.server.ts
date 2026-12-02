// Ask's public switches, read from the Worker's vars (C9): whether the analysis recipes run here
// (ADR 0039), and whether typed questions go to Ask, which picks among the built-in answers. The root loader hands them to the page, so the box knows which questions to send on.
import { env } from "cloudflare:workers";
import type { AskFlags } from "./flags";

export const currentAskFlags = (): AskFlags => {
  const e = env as { ASK_RECIPES?: string; ASK_PICK?: string };
  return { recipes: e.ASK_RECIPES === "on", pick: e.ASK_PICK === "on" };
};
