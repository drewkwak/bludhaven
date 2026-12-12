// Story cards metadata for the home page and /stories.
import { isStory } from "./paths";
import stories from "./stories.json";

export interface StoryCard {
  path: string;
  title: string;
  dek: string;
  place?: string;
  date: string;
  thumb: string;
  card: string;
  credit?: { text: string; href: string };
}

export const STORIES: StoryCard[] = stories;
export const HOME_STORIES = 3;
export const liveStories = (all: StoryCard[] = STORIES): StoryCard[] =>
  all.filter((s) => isStory(s.path)).sort((a, b) => b.date.localeCompare(a.date));

declare const __E2E__: boolean | undefined;
const E2E = typeof __E2E__ !== "undefined" && __E2E__;

export const shownStories = (): StoryCard[] =>
  E2E ? STORIES.filter((s) => s.path === "/s/building-sales-and-construction") : liveStories();
export const cardDay = (s: StoryCard, locale: string): string =>
  storyDay(s.date, locale, E2E ? new Date(`${s.date}T12:00:00Z`) : new Date());

export function storyDay(date: string, locale: string, now = new Date()): string {
  const d = new Date(`${date}T12:00:00Z`);
  return d.toLocaleDateString(locale, {
    month: "short",
    day: "numeric",
    ...(d.getUTCFullYear() === now.getUTCFullYear() ? {} : { year: "numeric" }),
    timeZone: "UTC",
  });
}
