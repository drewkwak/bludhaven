// Story paths from stories.json (pure, decoupled from HTML files for testing).
import stories from "./stories.json";

export const STORY_PATHS: readonly string[] = stories.map((s) => s.path);
export type StoryPath = string;

const trim = (path: string) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path);
export const storyAt = (path: string): StoryPath | undefined => STORY_PATHS.find((p) => p === trim(path));
export const isStory = (path: string) => storyAt(path) !== undefined;
export const storySpanish = (path: string): StoryPath | undefined => (path.startsWith("/es/") ? storyAt(path.slice(3)) : undefined);
export const isStorySpanish = (path: string) => storySpanish(path) !== undefined;
