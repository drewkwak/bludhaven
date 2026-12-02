// Open HPD violations by name (the `hpdopen` set): the worst still-open violations at a lot, class C
// first, so "are the violations fixed?" names what isn't. Pure, so the page and tests share it.
import { m } from "../../paraglide/messages.js";

/** A published row: [violation id, class, description, apartment, story, issued YYYY-MM-DD, current status, rent impairing]. */
export type OpenViolationRow = [string, string, string | null, string | null, string | null, string | null, string | null, boolean | null];
export interface OpenViolationsLot { open: Partial<Record<"C" | "B" | "A" | "I", number>>; worst: OpenViolationRow[] }

export interface OpenViolation {
  id: string; cls: string; text: string; where: string | null; issued: string | null; status: string | null; rentImpairing: boolean;
  /** The floor HPD recorded, when it is a whole number above zero ("0" and blanks mean none). */
  story: number | null;
  /** The apartment and the story as HPD wrote them, for `whereWords`. */
  apt: string | null;
  storyText: string | null;
}

const CLASS_WORDS: Record<string, () => string> = { C: m.bld_class_c, B: m.bld_class_b, A: m.bld_class_a, I: m.bld_class_i };
/** HPD's class letter in words, in the page's language. */
export const classWords = (c: string) => CLASS_WORDS[c]?.() ?? m.bld_class_other({ c });

/** Where in the building, in the page's language: the apartment, else the floor HPD recorded. */
export const whereWords = (x: Pick<OpenViolation, "apt" | "storyText">) =>
  x.apt ? m.bld_where_apt({ apt: x.apt }) : x.storyText ? m.bld_where_floor({ floor: x.storyText }) : null;

/**
 * HPD's order text in plain words: the code citation ("SECTION 27-2005 ADM CODE", "§ 27-2017.1 HMC:")
 * and the location tail ("LOCATED AT APT 3F, 3rd STORY…") dropped, shouted capitals in sentence case.
 */
export function plainViolation(desc: string | null): string {
  if (!desc) return "No description on file";
  let s = desc.replace(/\s+/g, " ").trim();
  s = s.replace(/^(§|SECTION|SEC\.?)\s*[\d.\-–]+[A-Z]?(\s*\([^)]*\))*\s*(ADM\.?\s*CODE|HMC|MDL|ADMIN\.? CODE)?\s*[:,.-]?\s*/i, "");
  s = s.replace(/^(HMC|ADM\.? CODE|MDL)\s*[\d.\-–]*\s*[:,.-]?\s*/i, "");
  s = s.replace(/^[A-Z]?\d[\d.\-–]*[A-Z]?(\s*\([^)]*\))*\s*(ADM\.?\s*CODE|HMC|MDL)\s*[:,.-]?\s*/i, "");
  s = s.replace(/\s*,?\s*\bLOCATED (AT|IN)\b.*$/i, "");
  s = s.replace(/[\s,;:.]+$/, "");
  if (!s) return "No description on file";
  if (s === s.toUpperCase()) s = s.toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** HPD's story as a floor number: "3" is 3; "0", blanks and words ("BSMT", "ROOF") are none. */
export function storyOf(s: string | null | undefined): number | null {
  const t = (s ?? "").trim();
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
}

/** The rows in order, worded; `n` at most. */
export function openViolationsOf(f: OpenViolationsLot | undefined, n = 5): OpenViolation[] {
  return (f?.worst ?? []).slice(0, n).map(([id, cls, desc, apt, story, issued, status, ri]) => ({
    id, cls, text: plainViolation(desc),
    where: apt && apt.trim() ? `Apartment ${apt.trim()}` : story && story.trim() ? `Floor ${story.trim()}` : null,
    issued, status, rentImpairing: ri === true, story: storyOf(story),
    apt: apt?.trim() || null, storyText: story?.trim() || null,
  }));
}
