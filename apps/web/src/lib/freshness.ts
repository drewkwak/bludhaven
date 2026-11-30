// What the catalog says about a dataset's age: the city's own last update, then our refresh. Only
// our refresh date was shown, so a directory the city stopped updating in 2017 read as fresh
// (freshness check, Nov 30: 243 sources untouched on the portal for over 30 days).
const DAY = 864e5;
const fmt = (t: number, withYear: boolean) =>
  new Date(t).toLocaleDateString("en-US", {
    month: "short",
    ...(withYear ? { year: "numeric" } : { day: "numeric" }),
    timeZone: "America/New_York",
  });

export function freshText(refreshedAt: string, sourceAt: string | undefined, now = Date.now()) {
  const ours = `refreshed ${fmt(Date.parse(refreshedAt), false)}`;
  const t = sourceAt ? Date.parse(sourceAt) : NaN;
  if (!Number.isFinite(t)) return { text: ours, old: false };
  const age = (now - t) / DAY;
  if (age > 365) return { text: `not updated by the city since ${fmt(t, true)} · ${ours}`, old: true };
  return { text: `city's last update ${fmt(t, age > 30)} · ${ours}`, old: false };
}

/** The newest parseable source date. Dates only ("2026-11-10") count as that day. */
export function sourceAt(src: Readonly<Record<string, string>>): { source_at?: string } {
  const t = Object.values(src)
    .map((v) => Date.parse(v))
    .filter((x) => Number.isFinite(x));
  return t.length ? { source_at: new Date(Math.max(...t)).toISOString() } : {};
}
