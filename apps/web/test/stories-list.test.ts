import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { HOME_STORIES, liveStories, STORIES, storyDay } from "../src/features/stories/list";
import { isStory } from "../src/features/stories/paths";
import { storiesAsked } from "../src/lib/storiesAsked";

const pub = join(import.meta.dir, "../public");

describe("story cards", () => {
  test("only stories the Worker serves are listed, newest first", () => {
    const live = liveStories();
    expect(live.length).toBeGreaterThan(0);
    for (const s of live) expect(isStory(s.path)).toBe(true);
    expect(live.map((s) => s.date)).toEqual(
      live
        .map((s) => s.date)
        .toSorted()
        .toReversed(),
    );
    const [first] = STORIES;
    if (first) expect(liveStories([{ ...first, path: "/s/not-a-story" }])).toEqual([]);
  });
  test("every card's pictures are in public/", () => {
    for (const s of STORIES) expect(existsSync(join(pub, s.cover))).toBe(true);
    for (const s of STORIES) expect(s.coverAlt.trim().length).toBeGreaterThan(20);
    // The share image comes with the story's page.
    for (const s of liveStories()) expect(existsSync(join(pub, s.card.split("?")[0] ?? ""))).toBe(true);
  });
  test("the home page lists a few", () => {
    expect(HOME_STORIES).toBeGreaterThanOrEqual(2);
    expect(HOME_STORIES).toBeLessThanOrEqual(4);
    // An even count, so the phone's two columns end on a full row.
    expect(HOME_STORIES % 2).toBe(0);
  });
  test("a story's day", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    expect(storyDay("2026-12-06", "en-US", now)).toBe("Dec 6");
    expect(storyDay("2025-12-06", "en-US", now)).toBe("Dec 6, 2025");
  });
});

describe("searching for the stories", () => {
  test("the whole search asks for them", () => {
    for (const q of [
      "stories",
      "Stories",
      "latest stories",
      "pier articles",
      "all the stories",
      "news",
      "reportajes",
      "últimos reportajes",
    ])
      expect(storiesAsked(q)).toBe(true);
  });
  test("a question about data is not this", () => {
    for (const q of [
      "stories about rats",
      "rats in Bushwick",
      "two story house",
      "new stories in Astoria",
      "news stand near me",
    ])
      expect(storiesAsked(q)).toBe(false);
  });
});
