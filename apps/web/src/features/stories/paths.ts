// The stories' addresses, apart from story.server.ts so they can be tested without their pages.
// Every story is one entry in stories.json; its page is stories/<slug>.html and its files are under
// public/s/<slug>/. Publishing a story touches only those, never code.
import stories from "./stories.json";

/** Every hand-built story, by address. */
export const STORY_PATHS: readonly string[] = stories.map((s) => s.path);
/** A story's address, "/s/<slug>". */
export type StoryPath = string;

const trim = (path: string) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path);

/** The story a path names (with or without a trailing slash), if any. */
export const storyAt = (path: string): StoryPath | undefined =>
  STORY_PATHS.find((p) => p === trim(path));

/** Whether a path is a story. */
export const isStory = (path: string) => storyAt(path) !== undefined;

/**
 * A Spanish or Chinese address of a story with no translation in that language (story.server
 * TRANSLATED) names the English story it sends readers to.
 */
export const storySpanish = (path: string): StoryPath | undefined => {
  const lang = /^\/(?:es|zh-hans|zh-hant)(?=\/)/.exec(path);
  return lang ? storyAt(path.slice(lang[0].length)) : undefined;
};

/** Whether a path is a story's Spanish address. */
export const isStorySpanish = (path: string) => storySpanish(path) !== undefined;
