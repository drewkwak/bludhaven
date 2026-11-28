import * as stylex from "@stylexjs/stylex";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { color, space } from "../tokens.stylex";
import { FIRST_YEAR, LAST_YEAR, clampYear, posterSrc } from "../years";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { year?: number } =>
    search.year === undefined ? {} : { year: clampYear(search.year) },
  component: Home,
});

const LEGEND = [
  { label: "−15%", color: "#542788" },
  { label: "", color: "#998ec3" },
  { label: "", color: "#d8daeb" },
  { label: "0", color: "#f7f7f7" },
  { label: "", color: "#fee0b6" },
  { label: "", color: "#f1a340" },
  { label: "+15%", color: "#b35806" },
];

const warmed = new Set<string>();
function warm(year: number) {
  if (year < FIRST_YEAR || year > LAST_YEAR) return;
  // Mirror the srcset choice: the poster is min(100vw - 32px, 720px) wide in CSS pixels.
  const wide = Math.min(window.innerWidth - 32, 720) * devicePixelRatio > 720;
  const src = posterSrc(year, wide ? 1440 : 720);
  if (warmed.has(src)) return;
  warmed.add(src);
  const img = new Image();
  img.src = src;
  void img.decode().catch(() => {});
}

function Home() {
  const year = Route.useSearch({ select: (s) => s.year ?? LAST_YEAR });
  const navigate = Route.useNavigate();
  const setYear = (y: number) => {
    const next = clampYear(y);
    // Pre-rendered / is year=LAST_YEAR; keep that URL canonical.
    void navigate({
      search: next === LAST_YEAR ? {} : { year: next },
      replace: true,
    });
  };

  useEffect(() => {
    // After first paint and load: warm the neighbours so a step paints from cache.
    const run = () => {
      warm(year - 1);
      warm(year + 1);
    };
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(run);
      return () => cancelIdleCallback(id);
    }
    const id = setTimeout(run, 200);
    return () => clearTimeout(id);
  }, [year]);

  const change = year === FIRST_YEAR ? "baseline" : `${FIRST_YEAR}–${year}`;

  return (
    <main {...stylex.props(s.main)}>
      <header {...stylex.props(s.header)}>
        <h1 {...stylex.props(s.h1)}>Rent change since 2010</h1>
        <p {...stylex.props(s.sub)}>
          Median gross rent, inflation-adjusted, by census tract · {change} ·
          synthetic spike data
        </p>
      </header>
      <figure {...stylex.props(s.figure)}>
        <img
          {...stylex.props(s.poster)}
          src={posterSrc(year, 720)}
          srcSet={`${posterSrc(year, 720)} 720w, ${posterSrc(year, 1440)} 1440w`}
          sizes="(min-width: 760px) 720px, calc(100vw - 32px)"
          width={720}
          height={720}
          fetchPriority="high"
          decoding="async"
          alt={`Map of rent change by census tract, ${change}`}
        />
        <figcaption {...stylex.props(s.legend)} aria-label="Legend">
          {LEGEND.map((l) => (
            <span key={l.color} {...stylex.props(s.swatchWrap)}>
              <span
                {...stylex.props(s.swatch)}
                style={{ backgroundColor: l.color }}
              />
              <span {...stylex.props(s.swatchLabel)}>{l.label}</span>
            </span>
          ))}
        </figcaption>
      </figure>
      <div {...stylex.props(s.timeline)}>
        <button
          type="button"
          {...stylex.props(s.step)}
          onClick={() => setYear(year - 1)}
          disabled={year === FIRST_YEAR}
          aria-label="Previous year"
          data-testid="prev"
        >
          ←
        </button>
        <input
          {...stylex.props(s.range)}
          type="range"
          min={FIRST_YEAR}
          max={LAST_YEAR}
          step={1}
          value={year}
          aria-label="Year"
          onChange={(e) => setYear(Number(e.currentTarget.value))}
          onPointerEnter={() => [year - 2, year + 2].forEach(warm)}
        />
        <output {...stylex.props(s.year)} data-testid="year">
          {year}
        </output>
        <button
          type="button"
          {...stylex.props(s.step)}
          onClick={() => setYear(year + 1)}
          disabled={year === LAST_YEAR}
          aria-label="Next year"
          data-testid="next"
        >
          →
        </button>
      </div>
    </main>
  );
}

const s = stylex.create({
  main: {
    maxWidth: 760,
    marginInline: "auto",
    paddingInline: space.s4,
    paddingBlock: space.s3,
    color: color.ink,
    backgroundColor: color.surface,
  },
  header: { marginBottom: space.s2 },
  h1: { fontSize: 22, lineHeight: 1.2, fontWeight: 600, margin: 0 },
  sub: {
    fontSize: 13,
    lineHeight: 1.4,
    color: color.muted,
    marginBlock: space.s1,
  },
  figure: { margin: 0 },
  poster: {
    display: "block",
    width: "100%",
    height: "auto",
    aspectRatio: "1 / 1",
    backgroundColor: color.water,
    borderRadius: 6,
  },
  legend: { display: "flex", gap: 2, marginTop: space.s2 },
  swatchWrap: { flex: "1", display: "flex", flexDirection: "column", gap: 2 },
  swatch: { height: 10, borderRadius: 2 },
  swatchLabel: {
    fontSize: 11,
    color: color.muted,
    minHeight: 14,
    fontVariantNumeric: "tabular-nums",
  },
  timeline: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    marginTop: space.s3,
  },
  range: { flex: "1", accentColor: color.accent, minHeight: 44 },
  step: {
    minWidth: 44,
    minHeight: 44,
    fontSize: 18,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: "#d0d7de",
    backgroundColor: { default: color.surface, ":hover": "#f6f8fa" },
    cursor: { default: "pointer", ":disabled": "default" },
    opacity: { default: 1, ":disabled": 0.4 },
  },
  year: {
    fontSize: 18,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
    minWidth: 48,
    textAlign: "end",
  },
});
