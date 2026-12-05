// The story's addresses, apart from story.server.ts so they can be tested without its page.

export const STORY_PATH = "/s/building-sales-and-construction";

/** The story is in English only: its Spanish address sends readers, and link previews, to it. */
export const isStorySpanish = (path: string) => path === `/es${STORY_PATH}` || path === `/es${STORY_PATH}/`;

/** Whether a path is the story (with or without a trailing slash). */
export const isStory = (path: string) => path === STORY_PATH || path === `${STORY_PATH}/`;
