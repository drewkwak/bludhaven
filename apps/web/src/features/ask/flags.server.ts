// Ask's public switches, read from the Worker's vars (C9): whether the analysis recipes run here
// (ADR 0039). The root loader hands them to the page, so the box knows which questions to send on.
import { env } from "cloudflare:workers";
import type { AskFlags } from "./flags";

export const currentAskFlags = (): AskFlags => ({ recipes: (env as { ASK_RECIPES?: string }).ASK_RECIPES === "on" });
