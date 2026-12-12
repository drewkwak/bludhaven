// Serves hand-built HTML stories under /s/ with origin-rewritten OG tags and inline beacon.
import { STORY_POLICY } from "../../security";
import { storyBeacon } from "./beacon";
import type { StoryPath } from "./paths";

export { isStory, isStorySpanish, storyAt, storySpanish } from "./paths";

const PAGES: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob<string>("./*.html", { query: "?raw", import: "default", eager: true })).map(
    ([file, html]) => [`/s/${file.slice(2, -5)}`, html],
  ),
);

export function storyResponse(path: StoryPath, origin: string): Response {
  const page = PAGES[path];
  if (page === undefined) return new Response("Not found", { status: 404 });
  const html = page.replaceAll("__ORIGIN__", origin).replace("</body>", `${storyBeacon(path)}</body>`);
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "content-security-policy": STORY_POLICY },
  });
}
