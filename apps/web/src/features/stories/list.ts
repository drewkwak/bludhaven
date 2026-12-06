// The stories as cards: what the home page and /stories show for each. A story is listed only once
// the Worker serves its page (paths.ts), so an entry can land before its page without a dead link.
import { isStory } from "./paths";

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
  /** 240×180 crop of the share image's picture, for the home page row. */
  thumb: string;
  /** The story's own share image (1200×630), shown on the /stories page. */
  card: string;
  /** Credit for a picture that needs one, with its licence link. */
  credit?: { text: string; href: string };
}

/** Every story, newest first. */
export const STORIES: StoryCard[] = [
  {
    path: "/s/a-grade-restaurants",
    title: "A third of New York's A-grade restaurants were cited for mice, rats or roaches",
    dek: "City health inspection records: A grades given at inspections that cited pests, by date, borough and score.",
    date: "2026-12-06",
    thumb: "/s/a-grade-restaurants/thumb.jpg",
    card: "/s/a-grade-restaurants/og.jpg?v=1",
  },
  {
    path: "/s/assaults-on-asian-new-yorkers",
    title: "Serious assaults on Asian New Yorkers have doubled",
    dek: "Felony assaults on Asian New Yorkers per resident, 2015 to 2024, from NYPD complaint records.",
    date: "2026-12-06",
    thumb: "/s/assaults-on-asian-new-yorkers/thumb.jpg",
    card: "/s/assaults-on-asian-new-yorkers/og.jpg?v=3",
    credit: {
      text: "Photo: Andrew Ratto, CC BY 2.0",
      href: "https://commons.wikimedia.org/wiki/File:Union_Square_Vigil_(51053904006).jpg",
    },
  },
  {
    path: "/s/building-sales-and-construction",
    title: "When a New York building sells, illegal construction complaints jump. Then came Flatbush.",
    dek: "Construction complaints the month a building sells, and what city records showed before the Flatbush collapse.",
    place: "Flatbush",
    date: "2026-12-05",
    thumb: "/s/building-sales-and-construction/thumb.jpg",
    card: "/s/building-sales-and-construction/og.jpg?v=2",
  },
];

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

/** How many stories the home page lists; the rest are on /stories. */
export const HOME_STORIES = 3;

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
