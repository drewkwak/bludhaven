// The private question report (ADR 0017): pure functions from question-log and event rows to a
// report, its "what to support next" list, and the page /ops/questions shows. scripts/analytics
// fetches the rows and the embeddings; the app Worker only renders a stored report.

export interface QuestionRec {
  text: string;
  display: string;
  outcome: string;
  route: string;
  reason: string;
  template: string;
  grammar: string;
  session: string;
  qid: string;
  ms: number;
  cost: number;
  /** Analytics Engine's sample interval: how many questions this row stands for. */
  w: number;
  /** Unix ms. */
  at: number;
  /** What a typed search turned into, "kind:name" (ADR 0035); empty for Ask and older rows. */
  resolved?: string;
}

export interface EventRec { kind: string; route: string; detail: string; qid: string; w: number }
export interface VitalRec { route: string; device: string; metric: string; p75: number; n: number }

export interface Cluster {
  /** The cluster's most-asked wording. */
  title: string;
  n: number;
  sessions: number;
  reasons: Record<string, number>;
  examples: string[];
}

/** One thing people searched for, with how many searches and how many different visitors. */
export interface Searched { kind: string; name: string; n: number; visitors: number }

export interface Report {
  generated: string;
  /** The fewest visitors a search, question or cluster needs before the report shows its words (ADR 0035). */
  minVisitors?: number;
  /** What people searched for, by what it turned into (ADR 0035). */
  searches?: {
    /** Searches and visitors by kind, all counted (no words). */
    kinds: Searched[];
    /** Items at least minVisitors visitors searched, most visitors first. */
    top: Searched[];
    /** Searches that found nothing, as words without house numbers, at least minVisitors visitors. */
    none: Searched[];
    /** Items left out for having fewer visitors. */
    hidden: number;
  };
  days: number;
  /** "embeddings" (Workers AI) or "words" (overlap, when embeddings were unavailable). */
  clustering: string;
  totals: {
    questions: number; sessions: number; outcomes: Record<string, number>; routes: Record<string, number>;
    p50ms: number; p95ms: number; cost: number; followupRate: number; drillRate: number;
  };
  top: { q: string; n: number; outcome: string }[];
  trending: { term: string; now: number; before: number; isNew: boolean }[];
  coverage: { total: number; templated: number; answered: number; templates: { id: string; n: number }[]; grammar: { g: string; n: number }[] };
  supportNext: Cluster[];
  product: { views: { route: string; n: number }[]; events: { kind: string; detail: string; n: number }[]; vitals: VitalRec[];
    /** Place and building visits by neighborhood (ADR 0030), most first: what a local sponsor would ask. */
    areas?: { nta: string; n: number }[] };
}

const DAY = 86_400_000;

/** ADR 0035: five different visitors before the report shows what was searched. */
export const MIN_VISITORS = 5;

const LOCAL = new Set(["parse", "compare", "steps", "address"]);

/** Plain words for each kind of search, for the report. */
export const KIND_LABEL: Record<string, string> = {
  hood: "Neighborhood", zip: "ZIP code", borough: "Borough", building: "Building (by neighborhood)", landmark: "Landmark or named place",
  biz: "Business", kind: "Kind of business", study: "Study", topic: "Topic on the map", corner: "Street corner (by borough)",
  parking: "Street parking", people: "Who lives here", compare: "Comparison", ask: "Ask (by topic)", none: "Found nothing",
};

/** What a row turned into: a typed search's own "kind:name", or an Ask question by its measure. */
export function resolvedKey(q: QuestionRec): [string, string] | undefined {
  if (q.resolved) {
    const i = q.resolved.indexOf(":");
    return i > 0 ? [q.resolved.slice(0, i), q.resolved.slice(i + 1)] : undefined;
  }
  if (LOCAL.has(q.route)) return undefined;
  if (q.outcome === "refused" || q.outcome === "unanswered") return ["ask", "not answered"];
  const g = Object.fromEntries(q.grammar.split(";").map((x) => x.split("=") as [string, string]));
  return ["ask", g.m || g.e || g.layers || g.op || "other"];
}

/** Searches grouped by what they turned into, with their distinct visitors (rows without one count none). */
export function searched(qs: QuestionRec[], min = MIN_VISITORS): NonNullable<Report["searches"]> {
  const items = new Map<string, { kind: string; name: string; n: number; v: Set<string> }>();
  const kinds = new Map<string, { n: number; v: Set<string> }>();
  for (const q of qs) {
    const k = resolvedKey(q);
    if (!k) continue;
    const [kind, name] = k;
    const it = items.get(`${kind}|${name}`) ?? { kind, name, n: 0, v: new Set<string>() };
    it.n += q.w;
    if (q.session) it.v.add(q.session);
    items.set(`${kind}|${name}`, it);
    const kk = kinds.get(kind) ?? { n: 0, v: new Set<string>() };
    kk.n += q.w;
    if (q.session) kk.v.add(q.session);
    kinds.set(kind, kk);
  }
  const all = [...items.values()].map((x) => ({ kind: x.kind, name: x.name, n: x.n, visitors: x.v.size }));
  const shown = all.filter((x) => x.visitors >= min && x.name).sort((a, b) => b.visitors - a.visitors || b.n - a.n);
  return {
    kinds: [...kinds].map(([kind, x]) => ({ kind, name: "", n: x.n, visitors: x.v.size })).sort((a, b) => b.n - a.n),
    top: shown.filter((x) => x.kind !== "none").slice(0, 60),
    none: shown.filter((x) => x.kind === "none").slice(0, 30),
    hidden: all.filter((x) => x.visitors < min || !x.name).length,
  };
}

const STOP = new Set(
  "a an the of in on at to for from by with and or is are was were be been how what where which who whom whose why when do does did i me my we our you your it its this that these those there here than then much many most more less least near around show me tell give list find all any per vs versus about since between over under into new york nyc city".split(" "),
);

export function terms(text: string): string[] {
  const w = text.split(" ").filter((x) => x && !STOP.has(x) && !/^\[.*\]$/.test(x) && !/^\d+$/.test(x) && x.length > 2);
  const out = new Set(w);
  for (let i = 0; i + 1 < w.length; i++) out.add(`${w[i]} ${w[i + 1]}`);
  return [...out];
}

const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};

const tally = <T,>(xs: T[], key: (x: T) => string, w: (x: T) => number = () => 1) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + w(x));
  return m;
};
const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);

/** Words in common (Jaccard over terms), the fallback when no embeddings are available. */
export function jaccard(a: string, b: string): number {
  const x = new Set(terms(a));
  const y = new Set(terms(b));
  if (!x.size || !y.size) return a === b ? 1 : 0;
  let i = 0;
  for (const t of x) if (y.has(t)) i++;
  return i / (x.size + y.size - i);
}

const cosine = (a: number[], b: number[]) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? d / Math.sqrt(na * nb) : 0;
};

/**
 * Greedy clustering of distinct questions, most-asked first: each joins the first cluster whose
 * seed is similar enough, else starts one. With vectors, cosine ≥ 0.82; without, word overlap ≥ 0.5.
 */
export function clusterIndex(texts: string[], vectors?: number[][]): number[] {
  const seeds: number[] = [];
  const out: number[] = [];
  texts.forEach((t, i) => {
    let found = -1;
    for (let c = 0; c < seeds.length; c++) {
      const s = seeds[c]!;
      const sim = vectors ? cosine(vectors[i]!, vectors[s]!) : jaccard(t, texts[s]!);
      if (sim >= (vectors ? 0.82 : 0.5)) { found = c; break; }
    }
    if (found < 0) { found = seeds.length; seeds.push(i); }
    out.push(found);
  });
  return out;
}

/** The distinct failed questions, most-asked first: what clustering runs on. */
export function failedQuestions(qs: QuestionRec[], since: number): { text: string; display: string; n: number }[] {
  const m = new Map<string, { text: string; display: string; n: number }>();
  for (const q of qs) {
    if (q.at < since || (q.outcome !== "refused" && q.outcome !== "unanswered")) continue;
    const x = m.get(q.text) ?? { text: q.text, display: q.display, n: 0 };
    x.n += q.w;
    m.set(q.text, x);
  }
  return [...m.values()].sort((a, b) => b.n - a.n).slice(0, 2000);
}

export function buildReport(a: {
  questions: QuestionRec[]; events: EventRec[]; vitals: VitalRec[]; now: number; days?: number;
  /** Visitors needed before words are shown (ADR 0035); MIN_VISITORS unless set. */
  minVisitors?: number;
  /** Cluster index per failedQuestions() entry, in the same order. */
  clusters?: number[]; clustering?: string;
}): Report {
  const days = a.days ?? 7;
  const since = a.now - days * DAY;
  const week = a.questions.filter((q) => q.at >= since);
  const before = a.questions.filter((q) => q.at < since && q.at >= since - 3 * days * DAY);
  const n = week.reduce((s, q) => s + q.w, 0);
  const sessions = new Set(week.map((q) => q.session).filter(Boolean)).size;

  // Top questions by their grouping key, shown in their most common redacted wording.
  const min = a.minVisitors ?? MIN_VISITORS;
  const byText = new Map<string, { n: number; display: Map<string, number>; outcomes: Map<string, number>; v: Set<string> }>();
  for (const q of week) {
    const x = byText.get(q.text) ?? { n: 0, display: new Map(), outcomes: new Map(), v: new Set() };
    x.n += q.w;
    if (q.session) x.v.add(q.session);
    x.display.set(q.display, (x.display.get(q.display) ?? 0) + q.w);
    x.outcomes.set(q.outcome, (x.outcomes.get(q.outcome) ?? 0) + q.w);
    byText.set(q.text, x);
  }
  // A wording few people typed could be one person's own words (an address, a name): not shown.
  const seen = (text: string) => (byText.get(text)?.v.size ?? 0) >= min;
  const topQs = [...byText.values()].filter((x) => x.v.size >= min).sort((p, q) => q.n - p.n).slice(0, 30)
    .map((x) => ({ q: top(x.display, 1)[0]![0], n: x.n, outcome: top(x.outcomes, 1)[0]![0] }));

  // Trending: a term's questions this period against the average of the three before it.
  const now = new Map<string, number>();
  const prev = new Map<string, number>();
  for (const q of week) if (seen(q.text)) for (const t of terms(q.text)) now.set(t, (now.get(t) ?? 0) + q.w);
  for (const q of before) for (const t of terms(q.text)) prev.set(t, (prev.get(t) ?? 0) + q.w / 3);
  const trending = [...now].filter(([, c]) => c >= 3)
    .map(([term, c]) => ({ term, now: c, before: Math.round((prev.get(term) ?? 0) * 10) / 10, isNew: !prev.has(term) }))
    .sort((p, q) => (q.now + 1) / (q.before + 1) - (p.now + 1) / (p.before + 1) || q.now - p.now)
    .filter((t) => t.now >= 2 * t.before + 2)
    .slice(0, 20);

  // What to support next: the failed questions, clustered, biggest first.
  const failed = failedQuestions(a.questions, since);
  const idx = a.clusters && a.clusters.length === failed.length ? a.clusters : clusterIndex(failed.map((f) => f.text));
  const groups = new Map<number, { texts: Set<string>; items: typeof failed }>();
  failed.forEach((f, i) => {
    const g = groups.get(idx[i]!) ?? { texts: new Set(), items: [] };
    g.texts.add(f.text);
    g.items.push(f);
    groups.set(idx[i]!, g);
  });
  const failedWeek = week.filter((q) => q.outcome === "refused" || q.outcome === "unanswered");
  const supportNext: Cluster[] = [...groups.values()].map((g) => {
    const rows = failedWeek.filter((q) => g.texts.has(q.text));
    const shown = g.items.filter((x) => seen(x.text));
    return {
      title: shown[0]?.display ?? `${g.items.length} different wordings`,
      n: g.items.reduce((s, x) => s + x.n, 0),
      sessions: new Set(rows.map((r) => r.session).filter(Boolean)).size,
      reasons: Object.fromEntries(tally(rows, (r) => r.reason || r.outcome, (r) => r.w)),
      examples: shown.slice(0, 5).map((x) => x.display),
    };
  }).filter((c) => c.sessions >= min).sort((p, q) => q.sessions - p.sessions || q.n - p.n).slice(0, 25);

  const answeredQids = new Set(week.filter((q) => q.qid && q.outcome === "answered").map((q) => q.qid));
  const withEvent = (kind: string) => new Set(a.events.filter((e) => e.kind === kind && answeredQids.has(e.qid)).map((e) => e.qid)).size;
  const rate = (k: string) => (answeredQids.size ? Math.round((withEvent(k) / answeredQids.size) * 1000) / 10 : 0);
  const ms = week.filter((q) => q.ms > 0 && !["parse", "compare", "steps", "address"].includes(q.route)).map((q) => q.ms);

  return {
    generated: new Date(a.now).toISOString(),
    days,
    minVisitors: min,
    searches: searched(week, min),
    clustering: a.clustering ?? "words",
    totals: {
      questions: n, sessions,
      outcomes: Object.fromEntries(tally(week, (q) => q.outcome, (q) => q.w)),
      routes: Object.fromEntries(tally(week, (q) => q.route, (q) => q.w)),
      p50ms: quantile(ms, 0.5), p95ms: quantile(ms, 0.95),
      cost: Math.round(week.reduce((s, q) => s + q.cost * q.w, 0) * 10_000) / 10_000,
      followupRate: rate("followup"), drillRate: rate("drill"),
    },
    top: topQs,
    trending,
    coverage: {
      total: n,
      templated: week.filter((q) => q.template).reduce((s, q) => s + q.w, 0),
      answered: week.filter((q) => q.outcome === "answered").reduce((s, q) => s + q.w, 0),
      templates: top(tally(week.filter((q) => q.template), (q) => q.template, (q) => q.w), 30).map(([id, c]) => ({ id, n: c })),
      grammar: top(tally(week.filter((q) => q.grammar), (q) => q.grammar.split(";").filter((x) => /^(op|m|layers|lens|rank)=/.test(x)).join(";"), (q) => q.w), 20).map(([g, c]) => ({ g, n: c })),
    },
    supportNext,
    product: {
      views: top(tally(a.events.filter((e) => e.kind === "view"), (e) => e.detail || e.route, (e) => e.w), 20).map(([route, c]) => ({ route, n: c })),
      areas: top(tally(a.events.filter((e) => e.kind === "area" && e.detail.startsWith("nta:")), (e) => e.detail.slice(4), (e) => e.w), 60).map(([nta, c]) => ({ nta, n: c })),
      events: top(tally(a.events.filter((e) => e.kind !== "view" && e.kind !== "area"), (e) => `${e.kind}|${e.detail}`, (e) => e.w), 30).map(([k, c]) => ({ kind: k.split("|")[0]!, detail: k.split("|")[1]!, n: c })),
      vitals: a.vitals,
    },
  };
}

const pct = (x: number, of: number) => (of ? `${Math.round((x / of) * 100)}%` : "–");
const kindLabel = (k: string) => KIND_LABEL[k] ?? k;

/** A searched item as words: a building by its neighborhood. */
const itemName = (x: Searched) => (x.kind === "building" ? `in ${x.name || "an unknown neighborhood"}` : x.name || "–");

function searchesMarkdown(r: Report): string[] {
  const s = r.searches;
  if (!s) return [];
  const min = r.minVisitors ?? MIN_VISITORS;
  return [
    "## What people searched",
    "",
    `By what each search turned into. Words are shown only when at least ${min} different visitors searched them; ${s.hidden} below that are left out. A building is counted only by its neighborhood.`,
    "",
    "| Kind | Searches | Visitors |",
    "|---|---|---|",
    ...s.kinds.map((x) => `| ${kindLabel(x.kind)} | ${x.n} | ${x.visitors} |`),
    "",
    "| Searched | Kind | Searches | Visitors |",
    "|---|---|---|---|",
    ...(s.top.length ? s.top.map((x) => `| ${itemName(x)} | ${kindLabel(x.kind)} | ${x.n} | ${x.visitors} |`) : [`| Nothing yet with ${min} or more visitors | | | |`]),
    "",
    "### Found nothing (house numbers removed)",
    "",
    ...(s.none.length ? s.none.map((x) => `- ${x.name}: ${x.n} searches, ${x.visitors} visitors`) : [`- Nothing yet with ${min} or more visitors.`]),
    "",
  ];
}

/** The report as Markdown, for the terminal and the bucket. */
export function reportMarkdown(r: Report): string {
  const t = r.totals;
  const lines = [
    `# Questions, last ${r.days} days`,
    "",
    `Generated ${r.generated}. ${t.questions} questions from ${t.sessions} visitors. Answered ${pct(t.outcomes.answered ?? 0, t.questions)}, refused ${pct(t.outcomes.refused ?? 0, t.questions)}, unanswered ${pct(t.outcomes.unanswered ?? 0, t.questions)}, capped ${pct(t.outcomes.capped ?? 0, t.questions)}, errors ${pct(t.outcomes.error ?? 0, t.questions)}.`,
    `Ask latency p50 ${t.p50ms} ms, p95 ${t.p95ms} ms. Model cost $${t.cost}. Follow-up clicked on ${t.followupRate}% of answers, drill-down on ${t.drillRate}%.`,
    "",
    ...searchesMarkdown(r),
    "## What to support next",
    "",
    `Unanswered and refused questions, clustered by ${r.clustering}, most visitors first.`,
    "",
    "| Cluster | Questions | Sessions | Why | Also asked |",
    "|---|---|---|---|---|",
    ...r.supportNext.map((c) => `| ${c.title} | ${c.n} | ${c.sessions} | ${Object.entries(c.reasons).map(([k, v]) => `${k} ${v}`).join(", ")} | ${c.examples.slice(1, 4).join(" · ")} |`),
    "",
    "## Top questions",
    "",
    "| Question | Times | Usually |",
    "|---|---|---|",
    ...r.top.map((x) => `| ${x.q} | ${x.n} | ${x.outcome} |`),
    "",
    "## Trending (this period against the three before)",
    "",
    ...(r.trending.length ? r.trending.map((x) => `- ${x.term}: ${x.now} (was ${x.before}${x.isNew ? ", new" : ""})`) : ["- Nothing rising yet."]),
    "",
    "## Coverage",
    "",
    `Answered ${pct(r.coverage.answered, r.coverage.total)} of questions. Matched a template: ${pct(r.coverage.templated, r.coverage.total)}.`,
    "",
    ...r.coverage.templates.map((x) => `- template ${x.id}: ${x.n}`),
    ...r.coverage.grammar.map((x) => `- ${x.g}: ${x.n}`),
    "",
    "## Product",
    "",
    ...r.product.views.map((x) => `- views ${x.route}: ${x.n}`),
    ...r.product.events.map((x) => `- ${x.kind}${x.detail ? ` (${x.detail})` : ""}: ${x.n}`),
    ...r.product.vitals.map((x) => `- ${x.metric} p75 ${x.route} ${x.device}: ${Math.round(x.p75)} (${x.n})`),
    "",
    "## Visits by neighborhood",
    "",
    ...(r.product.areas?.length ? r.product.areas.map((x) => `- ${x.nta}: ${x.n}`) : ["- None yet."]),
  ];
  return `${lines.join("\n")}\n`;
}

const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function searchesHtml(r: Report): string {
  const s = r.searches;
  if (!s) return "";
  const min = r.minVisitors ?? MIN_VISITORS;
  const td = (v: unknown, num = false) => `<td${num ? ' class="n"' : ""}>${esc(v)}</td>`;
  const rows = (cells: string[][]) => cells.map((c) => `<tr>${c.join("")}</tr>`).join("");
  const name = (x: Searched) => x.kind === "biz" ? `<td><a href="/biz/${encodeURIComponent(x.name)}">business ${esc(x.name)}</a></td>`
    : x.kind === "study" ? `<td><a href="/s/${encodeURIComponent(x.name)}">${esc(x.name)}</a></td>` : td(itemName(x));
  const empty = (cols: number) => `<tr><td class="dim" colspan="${cols}">Nothing yet with ${min} or more visitors.</td></tr>`;
  return `<h2>What people searched</h2>
<p class="dim">By what each search turned into. Words are shown only when at least ${min} different visitors searched them (${s.hidden} below that are left out). A building is counted only by its neighborhood; no address is kept.</p>
<table><tr><th>Kind</th><th class="n">Searches</th><th class="n">Visitors</th></tr>${rows(s.kinds.map((x) => [td(kindLabel(x.kind)), td(x.n, true), td(x.visitors, true)]))}</table>
<h2>Most searched</h2>
<table><tr><th>Searched</th><th>Kind</th><th class="n">Searches</th><th class="n">Visitors</th></tr>${s.top.length ? rows(s.top.map((x) => [name(x), td(kindLabel(x.kind)), td(x.n, true), td(x.visitors, true)])) : empty(4)}</table>
<h2>Searched and found nothing</h2><p class="dim">Words only, with house numbers removed: what the site is missing.</p>
<table><tr><th>Words</th><th class="n">Searches</th><th class="n">Visitors</th></tr>${s.none.length ? rows(s.none.map((x) => [td(x.name), td(x.n, true), td(x.visitors, true)])) : empty(3)}</table>`;
}

/** The private page. System colors only (Canvas, CanvasText, GrayText): it follows the OS theme. */
export function reportHtml(r: Report | undefined): string {
  const head = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Questions · ops</title><style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:1100px;margin:0 auto;padding:24px 16px;background:Canvas;color:CanvasText}
h1{font-size:22px}h2{font-size:17px;margin-top:32px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid GrayText;vertical-align:top}
th{font-weight:600}.n{text-align:right;font-variant-numeric:tabular-nums}.dim{color:GrayText}</style></head><body>`;
  if (!r) return `${head}<h1>Questions</h1><p>No report yet. Run the questions workflow, or <code>bun scripts/analytics/report.ts</code>.</p></body></html>`;
  const t = r.totals;
  const rows = (cells: string[][]) => cells.map((c) => `<tr>${c.join("")}</tr>`).join("");
  const td = (v: unknown, num = false) => `<td${num ? ' class="n"' : ""}>${esc(v)}</td>`;
  return `${head}<h1>Questions, last ${r.days} days</h1>
<p class="dim">Generated ${esc(r.generated)}. Redacted text only; raw rows expire after three months.</p>
<p>${t.questions} questions from ${t.sessions} visitors. Answered ${pct(t.outcomes.answered ?? 0, t.questions)}, refused ${pct(t.outcomes.refused ?? 0, t.questions)}, unanswered ${pct(t.outcomes.unanswered ?? 0, t.questions)}, capped ${pct(t.outcomes.capped ?? 0, t.questions)}. Ask p50 ${t.p50ms} ms, p95 ${t.p95ms} ms, model cost $${t.cost}. Follow-ups on ${t.followupRate}% of answers, drill-downs on ${t.drillRate}%.</p>
${searchesHtml(r)}
<h2>What to support next</h2><p class="dim">Unanswered and refused, clustered by ${esc(r.clustering)}.</p>
<table><tr><th>Cluster</th><th class="n">Questions</th><th class="n">Sessions</th><th>Why</th><th>Also asked</th></tr>${rows(r.supportNext.map((c) => [td(c.title), td(c.n, true), td(c.sessions, true), td(Object.entries(c.reasons).map(([k, v]) => `${k} ${v}`).join(", ")), td(c.examples.slice(1, 4).join(" · "))]))}</table>
<h2>Top questions</h2><table><tr><th>Question</th><th class="n">Times</th><th>Usually</th></tr>${rows(r.top.map((x) => [td(x.q), td(x.n, true), td(x.outcome)]))}</table>
<h2>Trending</h2><table><tr><th>Term</th><th class="n">This period</th><th class="n">Before (avg)</th><th></th></tr>${rows(r.trending.map((x) => [td(x.term), td(x.now, true), td(x.before, true), td(x.isNew ? "new" : "")]))}</table>
<h2>Coverage</h2><p>Answered ${pct(r.coverage.answered, r.coverage.total)}. Matched a template ${pct(r.coverage.templated, r.coverage.total)}.</p>
<table><tr><th>Template or grammar call</th><th class="n">Questions</th></tr>${rows([...r.coverage.templates.map((x) => [td(`template ${x.id}`), td(x.n, true)]), ...r.coverage.grammar.map((x) => [td(x.g), td(x.n, true)])])}</table>
<h2>Product</h2><table><tr><th>What</th><th class="n">Count</th></tr>${rows([...r.product.views.map((x) => [td(`views ${x.route}`), td(x.n, true)]), ...r.product.events.map((x) => [td(`${x.kind}${x.detail ? ` (${x.detail})` : ""}`), td(x.n, true)])])}</table>
<h2>Visits by neighborhood</h2><p class="dim">Place and building pages seen, counted by the neighborhood they are in. No visitor or building is kept.</p>
<table><tr><th>Neighborhood</th><th class="n">Visits</th></tr>${r.product.areas?.length ? rows(r.product.areas.map((x) => [`<td><a href="/n/${esc(x.nta)}">${esc(x.nta)}</a></td>`, td(x.n, true)])) : `<tr><td class="dim">None yet.</td><td></td></tr>`}</table>
<h2>Core Web Vitals (p75)</h2><table><tr><th>Route</th><th>Device</th><th>Metric</th><th class="n">p75</th><th class="n">Samples</th></tr>${rows(r.product.vitals.map((x) => [td(x.route), td(x.device), td(x.metric), td(Math.round(x.p75), true), td(Math.round(x.n), true)]))}</table>
</body></html>`;
}
