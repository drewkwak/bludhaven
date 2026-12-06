// The stories' addresses, apart from story.server.ts so they can be tested without their pages.

/** The building-sales story. */
export const STORY_PATH = "/s/building-sales-and-construction";
/** The story on felony assaults on Asian New Yorkers. */
export const ASIAN_ASSAULTS_PATH = "/s/assaults-on-asian-new-yorkers";
/** The story on A-grade restaurants cited for mice, rats or roaches. */
export const A_GRADE_PATH = "/s/a-grade-restaurants";

/** Every hand-built story, by address. */
export const STORY_PATHS = [STORY_PATH, ASIAN_ASSAULTS_PATH, A_GRADE_PATH] as const;
export type StoryPath = (typeof STORY_PATHS)[number];

const trim = (path: string) => (path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path);

/** The story a path names (with or without a trailing slash), if any. */
export const storyAt = (path: string): StoryPath | undefined =>
  STORY_PATHS.find((p) => p === trim(path));

/** Whether a path is a story. */
export const isStory = (path: string) => storyAt(path) !== undefined;

/** The stories are in English only: a Spanish address names the English story it sends readers to. */
export const storySpanish = (path: string): StoryPath | undefined =>
  path.startsWith("/es/") ? storyAt(path.slice(3)) : undefined;

/** Whether a path is a story's Spanish address. */
export const isStorySpanish = (path: string) => storySpanish(path) !== undefined;
