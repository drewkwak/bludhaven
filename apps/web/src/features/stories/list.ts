// The stories as cards: what the home page and /stories show for each, from stories.json.
import { isStory } from "./paths";
import stories from "./stories.json";

export interface StoryCard {
  path: string;
  /** The story's headline, as its page has it. The stories are written in English. */
  title: string;
  /** One line on what the story covers, for the /stories page. */
  dek: string;
  /** The neighborhood it is about; none for a citywide story. */
  place?: string;
  /** The day it was published (YYYY-MM-DD). */
  date: string;
  /** The day its numbers or text last changed (YYYY-MM-DD), when after `date`: the page's dateModified and the sitemap's lastmod. */
  updated?: string;
  /** 640×360 picture (no words on it), for the home page's story cards. */
  cover: string;
  /** What the cover picture shows, for screen readers and search engines. */
  coverAlt: string;
  /** The story's own share image (1200×630), shown on the /stories page. */
  card: string;
  /** Credit for a picture that needs one, with its licence link. */
  credit?: { text: string; href: string };
  /** The data pages that link to it as a related story (related.ts PAGE_KINDS). */
  on?: string[];
  /** What it is about (related.ts TOPICS), matched against what a page's records show. */
  topics?: string[];
  /** The neighborhoods (NTA 2020 codes) it is about; none for a citywide story. */
  areas?: string[];
}

/** Every story (stories.json, newest first). */
export const STORIES: StoryCard[] = stories;

/** The stories that are live, newest first. */
export const liveStories = (all: StoryCard[] = STORIES): StoryCard[] =>
  all.filter((s) => isStory(s.path)).sort((a, b) => b.date.localeCompare(a.date));

/** True in the end-to-end build (vite.config.ts); undefined under bun test. */
declare const __E2E__: boolean | undefined;
const E2E = typeof __E2E__ !== "undefined" && __E2E__;

/**
 * The stories the pages show. The end-to-end build shows one fixed story, so publishing a story
 * moves no screenshot.
 */
export const shownStories = (): StoryCard[] =>
  E2E ? STORIES.filter((s) => s.path === "/s/building-sales-and-construction") : liveStories();

/** A card's day; in the end-to-end build it never gains a year as the calendar turns. */
export const cardDay = (s: StoryCard, locale: string): string =>
  storyDay(s.date, locale, E2E ? new Date(`${s.date}T12:00:00Z`) : new Date());

/** How many stories the home page shows; the rest are on /stories. */
export const HOME_STORIES = 4;

/** A story's day, as "Dec 6" (the year when it is not this year's). */
export function storyDay(date: string, locale: string, now = new Date()): string {
  const d = new Date(`${date}T12:00:00Z`);
  const sameYear = d.getUTCFullYear() === now.getUTCFullYear();
  return d.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}
