// The hand-built stories under /s/: interactive pages outside the app shell (building sales and
// construction complaints; assaults on Asian New Yorkers; A-grade restaurants cited for pests). Each one's images, fonts and data are
// static files under public/s/<slug>/. The Worker serves the page itself so the share
// tags carry this site's own origin, and so it can keep a policy of its own: the page's script and
// style sheet are inline, which the app's nonce policy would block.
import aGrade from "./a-grade-restaurants.html?raw";
import asianAssaults from "./asian-assaults.html?raw";
import buildingSales from "./building-sales.html?raw";
import { A_GRADE_PATH, ASIAN_ASSAULTS_PATH, STORY_PATH, type StoryPath } from "./paths";

export { STORY_PATH, isStory, isStorySpanish, storyAt, storySpanish } from "./paths";

const PAGES: Record<StoryPath, string> = {
  [STORY_PATH]: buildingSales,
  [ASIAN_ASSAULTS_PATH]: asianAssaults,
  [A_GRADE_PATH]: aGrade,
};


/** The story's policy: everything from this origin, its own inline script and styles, nothing else. */
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * A story page, published and indexable; `origin` is the site's own
 * (SITE_ORIGIN, else the request's), so a shared link's card and image point back here.
 */
export function storyResponse(path: StoryPath, origin: string): Response {
  return new Response(PAGES[path].replaceAll("__ORIGIN__", origin), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=300",
      "content-security-policy": POLICY,
    },
  });
}
