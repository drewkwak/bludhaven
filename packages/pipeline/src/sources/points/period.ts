// The period a generated (tier 2) dataset describes, when its publisher's title names one: "1995
// Street Tree Census", "2012 - 2013 School Locations", "Senior Center ... FY 2020". Such a file is a
// list as of that year, so the catalog bar and every answer show that year, not the year the
// portal last touched the file (a snapshot's default) or the spread of a date column inside it
// (the schools' opening dates). Titles that name a series ("Beginning 2005"), a law ("Local Law 8
// of 2020") or several unrelated years name no single period.

import type { PointSource } from "./sources";

export interface NamedPeriod {
  year: number;
  label: string;
}

const SERIES = /\b(beginning|since|through|from|to date|present|historical|trend)\b/i;
const LAW = /\b(local law|ll|law)\s*\d+\s*(of|\/)\s*(19|20)\d{2}\b/gi;
const YEAR = /\b(19|20)\d{2}\b/g;
const SPAN = /\b((?:19|20)\d{2})\s*(?:-|–|\/)\s*((?:19|20)?\d{2})\b/;
const CALENDAR = /\bcalendar year\s+((?:19|20)\d{2})\b/i;

export function namedPeriod(title: string): NamedPeriod | undefined {
  if (SERIES.test(title)) return undefined;
  const calendar = CALENDAR.exec(title);
  if (calendar) return { year: Number(calendar[1]), label: calendar[1]! };
  const t = title.replace(LAW, "");
  const span = SPAN.exec(t);
  if (span) {
    const a = Number(span[1]);
    const b = Number(span[2]!.length === 2 ? `${span[1]!.slice(0, 2)}${span[2]}` : span[2]);
    // A school or fiscal year (2012-13, FY 2010/2011): the later year, labeled as the span.
    if (b !== a + 1) return undefined;
    return { year: b, label: `${a}–${String(b).slice(2)}` };
  }
  const years = [...new Set(t.match(YEAR) ?? [])];
  if (years.length !== 1) return undefined;
  return { year: Number(years[0]), label: years[0]! };
}

/**
 * A generated source whose title names its period. A snapshot is dated to that year; a source no
 * longer updated is counted as one snapshot of that year instead of by a date column inside it.
 */
export function periodOf(s: PointSource, title: string, archived: boolean): Partial<PointSource> {
  const p = namedPeriod(title);
  if (!p || p.year > new Date().getFullYear()) return {};
  if (!s.date) return { from: Math.min(s.from, p.year), snapshotYear: p.year, snapshotLabel: p.label };
  if (!archived) return {};
  // A new query (no date column): revision re-pulls the file once as a snapshot.
  return {
    date: null,
    whole: undefined,
    from: Math.min(s.from, p.year),
    snapshotYear: p.year,
    snapshotLabel: p.label,
    revision: (s.revision ?? 0) + 1,
  };
}
