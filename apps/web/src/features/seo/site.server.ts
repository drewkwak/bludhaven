// The deployment's public origin and whether search engines may index it, read from the Worker's
// vars (C9). Staging leaves INDEXING unset, so every page says noindex and robots.txt disallows all.
import { env } from "cloudflare:workers";
import { getRequestUrl } from "@tanstack/react-start/server";
import { siteFrom } from "./head";

export const currentSite = () => siteFrom(env, getRequestUrl().href);
export const siteFor = (requestUrl: string) => siteFrom(env, requestUrl);
