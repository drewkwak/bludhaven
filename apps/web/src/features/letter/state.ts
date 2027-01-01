// A week's letter as it moves from draft to sent: the stories the owner approved, and how far the
// Saturday runs have got. Kept as one small file in the bucket (send.server.ts).
import { STORIES, type StoryCard } from "../stories/list";

export interface LetterState {
  /** The letter's Saturday (week.ts letterKey). */
  key: string;
  /** The stories the owner saw, in order. */
  paths: string[];
  approved: boolean;
  /** The last address sent to, in the list's order. */
  cursor: string;
  sent: number;
  done: boolean;
}

/** A draft's stories, in the order the owner saw them; a story since taken down is left out. */
export const storiesOf = (paths: string[], all: StoryCard[] = STORIES): StoryCard[] =>
  paths.map((p) => all.find((s) => s.path === p)).filter((s): s is StoryCard => !!s);

/** What the owner's page says about a letter. */
export function statusLine(s: LetterState | undefined, subscribers: number, on: boolean): string {
  const who = `${subscribers} subscriber${subscribers === 1 ? "" : "s"}`;
  if (!on) return `Mail is off here (MAIL_DOMAIN unset). ${who}.`;
  if (!s?.approved) return `Not approved. Goes to ${who} Saturday 9 AM once approved.`;
  if (s.done) return `Sent to ${s.sent}.`;
  return s.sent ? `Sending: ${s.sent} so far of ${who}.` : `Approved. Goes to ${who} Saturday 9 AM.`;
}
