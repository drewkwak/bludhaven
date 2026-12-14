// The legend strip: a ruled line under the stage, not a card. Breaks as numbers, the unit and
// years, the within-margin swatch with its dot texture, and "What is this number?".
import { useScheme } from "../../lib/theme";
import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { useRef, useState } from "react";
import { Menu } from "../search/LensBar";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { inkOf, PALETTES, type Palette } from "@bludhaven/ui/tokens/ink";
import { count, span, usd, type DatasetManifest, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import { useDetails } from "../../lib/data";
import type { EventFrame } from "../../lib/eventFrame";
import type { AnswerPaint } from "../../lib/answerMap";
import { Link } from "@bludhaven/ui";
import type { Frame, Resolved } from "../../lib/view";
import type { Nav } from "../shell/Workspace";
import type { EncodingView } from "../../lib/encoding";
import { FADE_LABELS, FADE_MIX } from "@bludhaven/schema";
import { bivariateRamp, hexRamp, mixHex } from "@bludhaven/map/fade";
import { useEscape } from "../shell/useEscape";
import { mark311 } from "../../lib/pill311";
import { getLocale, intlLocale, localHref } from "../../lib/i18n";
import { isCatName } from "../../lib/catNames";
import { m } from "../../paraglide/messages.js";
import { upperFirst } from "../../lib/titleCase";

/** Dollars in a legend tick: "$38.4k" past ten thousand, else "$850". */
const dollars = (b: number) => (b >= 10000 ? `$${(b / 1000).toFixed(1).replace(/[.]0$/, "")}k` : usd(b));

/** A class break as the legend writes it: dollars, or "1,250" and "3.5" with the page's separators. */
const tick = (b: number, digits: number, money: boolean) =>
  money ? dollars(b) : b.toLocaleString(intlLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

const MINUS = "−";

/**
 * The legend's title: the layer, after the category drawn when the picker is hidden ("Noise: 311
 * Service Requests"). A category with its own name in the page's language already says what it
 * counts ("Quejas de ruido de noche"), so it stands alone.
 */
function legendTitle(ev: EventFrame, simple: boolean | undefined): string {
  const layer = LAYER_INFO[ev.dataset]?.name ?? ev.dataset;
  if (!((simple || ev.categories.length < 2) && ev.catLabel)) return layer;
  return getLocale() !== "en" && isCatName(ev.catLabel) ? ev.catLabel : `${ev.catLabel}: ${layer}`;
}
/** A ramp worked out once per theme, as light-dark() pairs (tokens/ink), so the key is right in either. */
const inkRamp = (f: (P: Palette) => readonly string[]) => f(PALETTES.dark).map((_, i) => inkOf((P) => f(P)[i]!));
/** The map's gray for a dimmed class (RentMap's grey): dark on the dark map, pale on the light one. */
const grey = (h: string, P: Palette) => {
  const n = parseInt(h.slice(1), 16);
  const y = 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  const l = P === PALETTES.light ? Math.min(240, y * 0.25 + 178) : y * 0.3 + 12;
  const v = Math.round(l).toString(16).padStart(2, "0");
  return (
    "#" +
    v +
    v +
    Math.round(l + 6)
      .toString(16)
      .padStart(2, "0")
  );
};
const DOTS = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='4' height='4'%3E%3Crect x='1' y='1' width='1' height='1' fill='%23a3afbc'/%3E%3C/svg%3E")`;

/** pending: keeps the key's line while its data loads, unseen. */
export type LegendKey = {
  kind: "set" | "gray" | "rings" | "outline" | "lines" | "hatch";
  label: string;
  pending?: boolean;
};

/** "per census tract": the unit one count covers, in the page's language. */
const perUnit = (level: string) =>
  level === "nta" ? m.legend_per_nta() : level === "zip" ? m.legend_per_zip() : m.legend_per_tract();

export function Legend({
  r,
  fr,
  search,
  nav,
  rent,
  keys = [],
  neutral = false,
  neutralText,
  eventFrame,
  paint,
  encoding,
  simple = false,
  stack,
  fold = false,
  corner,
}: {
  /** Sits at the end of the title line ("Key details" on a phone); the title wraps beside it in any
   * language rather than running under it. */
  corner?: ReactNode;
  /** On a phone, the short key: title, the plain-words line and the ramp, so the map keeps the screen.
   * The category, count or change, source and other keys come back with "Key details". */
  fold?: boolean;
  /** Stacked measures on one map, in chip order: what each look (color, dots, outline) means. */
  stack?: { no: number; text: string; color: string }[];
  r: Resolved;
  fr: Frame | undefined;
  search: ViewSearch;
  nav: Nav;
  rent: DatasetManifest;
  keys?: LegendKey[];
  neutral?: boolean;
  eventFrame?: EventFrame;
  /** A panel answer's own map (lib/answerMap): its title and unit, then its classes or the rings key. */
  paint?: AnswerPaint | null;
  encoding?: EncodingView;
  /** What an uncolored map shows instead, when it isn't NYCHA developments. */
  neutralText?: { title: string; sub: string };
  /** Under a simple answer (ADR 0029): the key only, without the category, count/change or "add rent" controls (QA-119). */
  simple?: boolean;
}) {
  const light = useScheme() === "light" ? "yes" : "no";
  const Head = ({ children }: { children: ReactNode }) => (
    <span {...stylex.props(s.head)}>
      {children}
      {corner}
    </span>
  );
  const enc = encoding?.enc ?? "areas";
  const hex = enc === "hex" ? encoding?.hex : undefined;
  const dots = enc === "dots" ? encoding?.dots : undefined;
  const fade = enc === "fade" && !eventFrame;
  const [open, setOpen] = useState(false);
  useEscape(open, () => setOpen(false));
  const details = useDetails(!!eventFrame);
  const amount = r.lens === "amount";
  const dim = search.layers.some((l) => l !== "rent" && l !== "boro");
  const cols = inkRamp((P) => (amount ? P.amount : P.change).map((c) => (dim ? grey(c, P) : c)));
  const br = fr?.breaks ?? [];
  const per = (y: number) => r.info.entry.periods[y] ?? span(y);
  const dollars =
    r.basis === "nominal"
      ? m.legend_dollars_nominal()
      : r.basis === "real-rent"
        ? m.legend_dollars_real_rent({ year: String(rent.base_year) })
        : m.legend_dollars_real({ year: String(rent.base_year) });
  let sub: string = amount
    ? m.legend_amount_sub({ dollars, period: per(r.year) })
    : dim
      ? m.legend_change_sub({ from: per(r.from), to: per(r.year) })
      : m.legend_change_sub_colors({ from: per(r.from), to: per(r.year) });
  // Under any other layer the ramp is gray, so the key says so instead of naming colors it no longer shows.
  const ov = search.layers.find((l) => LAYER_INFO[l]?.overlay);
  if (ov) sub += `. ${m.legend_gray_rings()}`;
  else if (dim) sub += `. ${m.legend_gray_layer()}`;
  if (search.relief) sub += `. ${m.legend_relief()}`;
  if (fade) sub += `. ${m.legend_faded()}`;

  const bi = enc === "bivariate" && !paint ? encoding?.bi : undefined;
  if (bi) {
    const level = eventFrame?.level ?? r.info.level;
    const word = (n: number) => areasOf(level, n);
    const n = bi.counts.reduce((x, y) => x + y, 0);
    const bc = inkRamp(bivariateRamp);
    return (
      <div {...stylex.props(s.legend)}>
        <div {...stylex.props(s.t)}>
          <Head><b {...stylex.props(s.b)}>{upperFirst(m.legend_bi_title({ a: bi.a, b: bi.b }))}</b></Head>
          <span {...stylex.props(s.sub, fold && s.subFold)}>{m.legend_bi_sub({ areas: word(n) })}</span>
        </div>
        <div {...stylex.props(s.biRow)} role="img" aria-label={m.legend_bi_label({ a: bi.a, b: bi.b })}>
          <div {...stylex.props(s.biGrid)}>
            {[2, 1, 0].flatMap((j) =>
              [0, 1, 2].map((i) => (
                <i
                  key={`${i}${j}`}
                  title={word(bi.counts[i * 3 + j]!)}
                  {...stylex.props(s.biCell)}
                  style={{ backgroundColor: bc[i * 3 + j] }}
                />
              )),
            )}
          </div>
          <span {...stylex.props(s.biAxes)}>
            <span>↑ more {bi.b}</span>
            <span>→ more {bi.a}</span>
          </span>
        </div>
        <div {...stylex.props(s.src, fold && s.foldFlex)} />
        {keys.length ? (
          <div {...stylex.props(s.keys, fold && s.foldFlex)}>
            {keys.map((k) => (
              <span key={k.label} aria-hidden={k.pending || undefined} {...stylex.props(s.nc, k.pending && s.pending)}>
                <i
                  aria-hidden="true"
                  {...stylex.props(
                    s.key,
                    k.kind === "set" && s.kSet,
                    k.kind === "gray" && s.kGray,
                    k.kind === "rings" && s.kRing,
                    k.kind === "outline" && s.kOutline,
                  )}
                />
                {mark311(k.label)}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (paint) {
    const pf = paint.kind === "areas" ? paint : undefined;
    const pc = pf ? inkRamp((P) => P.count.slice(pf.shift)) : [];
    return (
      <div {...stylex.props(s.legend)}>
        <div {...stylex.props(s.t)}>
          <Head><b {...stylex.props(s.b)}>{mark311(paint.title)}</b></Head>
          {paint.kind === "points" && paint.points.length === 1 ? null : (
            <span {...stylex.props(s.sub, fold && s.subFold)}>{mark311(paint.unit)}</span>
          )}
        </div>
        {pf ? (
          <div {...stylex.props(s.ramp, !pf.frame.ids.length && s.hidden)}>
            <Bars areas={pf.frame.areas.map((a) => ({ k: a.k - pf.shift }))} n={pc.length} level={pf.level} />
            <div {...stylex.props(s.sw)}>
              {pc.map((c, i) => (
                <span key={i} {...stylex.props(s.cell)} style={{ backgroundColor: c }} />
              ))}
              <span {...stylex.props(s.gapCell)} />
              <span {...stylex.props(s.cell, s.none)} title={m.legend_no_value()} />
            </div>
            <span {...stylex.props(s.tk, s.tkNone)}>{m.legend_none()}</span>
            {pf.frame.breaks.map((b, i) => (
              <span
                key={i}
                {...stylex.props(s.tk, i % 2 === 1 && s.tkThin)}
                style={{ left: `${((i + 1) / (pc.length + 1.5)) * 100}%` }}
              >
                {tick(b, pf.digits ?? 0, pf.money === true)}
              </span>
            ))}
          </div>
        ) : (
          <div {...stylex.props(s.keys, fold && s.foldFlex)}>
            <span {...stylex.props(s.nc)}>
              <i aria-hidden="true" {...stylex.props(s.key, s.kRing)} />
              {paint.kind === "marks"
                ? m.legend_numbered()
                : paint.kind === "points" && paint.points.length === 1
                  ? paint.unit
                  : m.legend_sized_by({ unit: paint.unit.split(",")[0]! })}
            </span>
          </div>
        )}
        <div />
      </div>
    );
  }
  if (eventFrame) {
    const ch = eventFrame.change;
    // Counts use the top of the ramp only (lib/countScale), so the legend shows the colors in use.
    const shift = (eventFrame as { shift?: number }).shift ?? 0;
    const cols = inkRamp((P) => (ch ? P.change : hex ? hexRamp(P) : P.count.slice(shift)));
    const info = details?.[eventFrame.dataset];
    const full = eventFrame.fullYears.filter((y) => y < eventFrame.year);
    // Five years back by default, but never a pandemic year: 2020 and 2021 counts were unusually low.
    const back = eventFrame.year - 5 === 2020 || eventFrame.year - 5 === 2021 ? 2019 : eventFrame.year - 5;
    const base = ch?.from ?? (full.includes(back) ? back : full[0]);
    const breaks = hex ? hex.breaks : eventFrame.frame.breaks;
    return (
      <div {...stylex.props(s.legend)}>
        <div {...stylex.props(s.t)}>
          <Head><span {...stylex.props(s.titleRow)}>
            {/* With the category picker hidden, the title names the category drawn (QA-262). */}
            <b {...stylex.props(s.b)}>
              {mark311(
                legendTitle(eventFrame, simple),
              )}
            </b>
            {eventFrame.categories.length > 1 && !simple ? (
<CatPicker ev={eventFrame} nav={nav} fold={fold} />
            ) : null}
            {base != null && !simple ? (
              <span role="group" aria-label={m.legend_show()} {...stylex.props(s.seg, fold && s.foldInlineFlex)}>
                <button
                  type="button"
                  aria-pressed={!ch}
                  onClick={() => nav({ from: undefined }, { push: true })}
                  {...stylex.props(s.segBtn, !ch && s.segOn)}
                >
                  {m.legend_count()}
                </button>
                <button
                  type="button"
                  aria-pressed={!!ch}
                  onClick={() => nav({ lens: "change", from: base, year: eventFrame.year }, { push: true })}
                  {...stylex.props(s.segBtn, !!ch && s.segOn)}
                >
                  {m.legend_change_since({ year: base })}
                </button>
              </span>
            ) : null}
          </span></Head>
          <span {...stylex.props(s.sub, fold && s.subFold)}>
            {ch
              ? m.legend_count_change_sub({
                  from: ch.fromPeriod,
                  to: eventFrame.period,
                  unit:
                    eventFrame.level === "nta"
                      ? m.legend_per_nta()
                      : eventFrame.level === "zip"
                        ? m.legend_per_short_zip()
                        : m.legend_per_short_tract(),
                })
              : dots
                ? search.focus
                  ? m.legend_dots_sub({ period: eventFrame.period })
                  : m.legend_dots_sub_city({ period: eventFrame.period, total: count(dots.total) })
                : hex
                  ? m.legend_hex_sub({ light, width: hex.width, period: eventFrame.period })
                  : m.legend_count_sub({ light, unit: perUnit(eventFrame.level), period: eventFrame.period })}
          </span>
        </div>
        {dots ? null : (
          <div {...stylex.props(s.ramp)}>
            <Bars
              areas={
                hex
                  ? hex.classes
                  : shift
                    ? eventFrame.frame.areas.map((a) => ({ k: a.k < 0 ? a.k : a.k - shift }))
                    : eventFrame.frame.areas
              }
              n={cols.length}
              level={hex ? "cells" : eventFrame.level}
            />
            <div {...stylex.props(s.sw)}>
              {cols.map((c, i) => (
                <span
                  key={i}
                  {...stylex.props(s.cell)}
                  style={{ backgroundColor: c, backgroundImage: ch && i === 3 ? DOTS : undefined }}
                />
              ))}
              <span {...stylex.props(s.gapCell)} />
              <span {...stylex.props(s.cell, s.none)} title={ch ? m.legend_none_either() : m.legend_none_title()} />
            </div>
            <span {...stylex.props(s.tk, s.tkNone)}>{m.legend_none()}</span>
            {breaks.map((b, i) => (
              <span
                key={i}
                {...stylex.props(s.tk, i % 2 === 1 && s.tkThin)}
                style={{ left: `${((i + 1) / (cols.length + 1.5)) * 100}%` }}
              >
                {ch
                  ? `${b > 0 ? "+" : b < 0 ? MINUS : ""}${Math.abs(b)}${i === 0 || i === breaks.length - 1 ? "%" : ""}`
                  : count(b, true)}
              </span>
            ))}
          </div>
        )}
        <div {...stylex.props(s.src, fold && s.foldFlex)}>
          {info ? (
            <a
              href={localHref(info.sourceUrl)}
              target="_blank"
              rel="noreferrer"
              title={info.notes}
              {...stylex.props(s.about)}
            >
              {m.legend_source({ source: info.source.split(" (")[0]! })}
            </a>
          ) : null}
        </div>
        {keys.length ? (
          <div {...stylex.props(s.keys, fold && s.foldFlex)}>
            {keys.map((k) => (
              <span
                key={k.label}
                aria-hidden={k.pending || undefined}
                {...stylex.props(s.nc, k.label.length > 28 && s.ncLong, k.pending && s.pending)}
              >
                <i
                  aria-hidden="true"
                  {...stylex.props(
                    s.key,
                    k.kind === "set" && s.kSet,
                    k.kind === "gray" && s.kGray,
                    k.kind === "rings" && s.kRing,
                    k.kind === "outline" && s.kOutline,
                  )}
                />
                {mark311(k.label)}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }
  if (neutral)
    return (
      <div {...stylex.props(s.legend)}>
        <div {...stylex.props(s.t)}>
          <Head><b {...stylex.props(s.b)}>{neutralText?.title ?? m.legend_nycha()}</b></Head>
          <span {...stylex.props(s.sub, fold && s.subFold)}>{neutralText?.sub ?? m.legend_neutral_sub()}</span>
        </div>
        {stack ? (
          <ol {...stylex.props(s.stack)}>
            {stack.map((x) => (
              <li key={x.no} {...stylex.props(s.stackRow)}>
                <span {...stylex.props(s.stackNo)} style={{ borderColor: x.color }}>
                  {x.no}
                </span>
                {x.text}
              </li>
            ))}
          </ol>
        ) : (
          <div />
        )}
        <div />
        <div {...stylex.props(s.keys, fold && s.foldFlex)}>
          {keys.map((k) => (
            <span
              key={k.label}
              aria-hidden={k.pending || undefined}
              {...stylex.props(s.nc, k.label.length > 28 && s.ncLong, k.pending && s.pending)}
            >
              <i
                aria-hidden="true"
                {...stylex.props(
                  s.key,
                  k.kind === "set" && s.kSet,
                  k.kind === "gray" && s.kGray,
                  k.kind === "rings" && s.kRing,
                  k.kind === "outline" && s.kOutline,
                )}
              />
              {mark311(k.label)}
            </span>
          ))}
          {/* An overlay's own map (cameras, parking, the subway) says what it shows; the plain tracts
              under it need no key. */}
          {neutralText ? null : (
            <span {...stylex.props(s.nc)}>
              <i aria-hidden="true" {...stylex.props(s.key, s.kGray)} />
              {m.legend_tract_uncolored()}
            </span>
          )}
        </div>
      </div>
    );
  return (
    <div {...stylex.props(s.legend)}>
      <div {...stylex.props(s.t)}>
        <Head><b {...stylex.props(s.b)}>{amount ? m.legend_rent_amount() : m.legend_rent_change()}</b></Head>
        <span {...stylex.props(s.sub, fold && s.subFold)}>{sub}</span>
      </div>
      <div
        {...stylex.props(s.ramp)}
        aria-label={m.legend_classes({ list: br.map((b) => (amount ? usd(b) : `${b}%`)).join(", ") })}
      >
        {fr ? <Bars areas={fr.areas} n={cols.length} level={r.info.level} /> : null}
        <div {...stylex.props(s.sw)}>
          {cols.map((c, i) => (
            <span
              key={i}
              {...stylex.props(s.cell)}
              style={{ backgroundColor: c, backgroundImage: !amount && !dim && i === 3 ? DOTS : undefined }}
            />
          ))}
          <span {...stylex.props(s.gapCell)} />
          <span {...stylex.props(s.cell, s.none)} title={m.legend_no_estimate()} />
        </div>
        <span {...stylex.props(s.tk, s.tkNone)}>{m.legend_none()}</span>
        {br.map((b, i) => (
          <span
            key={i}
            {...stylex.props(s.tk, i % 2 === 1 && s.tkThin)}
            style={{ left: `${((i + 1) / (cols.length + 1.5)) * 100}%` }}
          >
            {amount
              ? b >= 1000
                ? `$${(b / 1000).toFixed(1).replace(/[.]0$/, "")}k`
                : usd(b)
              : `${b > 0 ? "+" : b < 0 ? MINUS : ""}${Math.abs(b)}%`}
          </span>
        ))}
      </div>
      <div {...stylex.props(s.src, fold && s.foldFlex)}>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={m.legend_what()}
          title={m.legend_what()}
          {...stylex.props(s.about, open && s.aboutOn)}
        >
          <span aria-hidden="true" {...stylex.props(s.q)}>
            ?
          </span>
          <span aria-hidden="true" {...stylex.props(s.aboutText)}>{m.legend_what()}</span>
        </button>
      </div>
      {keys.length || fade ? (
        // On a phone the key folds under "What is this number?", so the answer under the map comes up a screen sooner.
        <div {...stylex.props(s.keys, !open && s.keysFold, fold && s.foldFlex)} aria-label={m.legend_also()}>
          {fade ? (
            <span {...stylex.props(s.nc)} title={m.legend_cv_title()}>
              <span aria-hidden="true" {...stylex.props(s.fadeKey)}>
                {FADE_MIX.map((m, i) => (
                  <i
                    key={i}
                    {...stylex.props(s.fadeCell)}
                    style={{ backgroundColor: inkOf((P) => mixHex((amount ? P.amount : P.change)[5]!, P.neutral, m)) }}
                  />
                ))}
              </span>
              {m.legend_fade_key({ from: FADE_LABELS[0], to: FADE_LABELS[3].toLowerCase() })}
            </span>
          ) : null}
          {keys.map((k) => (
            <span
              key={k.label}
              aria-hidden={k.pending || undefined}
              {...stylex.props(s.nc, k.label.length > 28 && s.ncLong, k.pending && s.pending)}
            >
              <i
                aria-hidden="true"
                {...stylex.props(
                  s.key,
                  k.kind === "set" && s.kSet,
                  k.kind === "gray" && s.kGray,
                  k.kind === "rings" && s.kRing,
                  k.kind === "outline" && s.kOutline,
                  k.kind === "lines" && s.lines,
                  k.kind === "hatch" && s.nd,
                )}
              />
              {mark311(k.label)}
            </span>
          ))}
        </div>
      ) : null}
      {open ? (
        <div {...stylex.props(s.pop)} role="dialog" aria-label={m.legend_what()}>
          <p {...stylex.props(s.p)}>{m.legend_pop_what({ name: m.legend_rent_amount(), period: per(r.year) })}</p>
          <p {...stylex.props(s.p)}>
            {r.basis === "nominal"
              ? m.legend_pop_nominal()
              : m.legend_pop_real({
                  year: String(rent.base_year),
                  index: r.basis === "real-rent" ? m.legend_pop_index_rent() : m.legend_pop_index_all(),
                })}{" "}
            {m.legend_pop_rules()}
          </p>
          <Link onClick={() => setOpen(false)}>{m.legend_close()}</Link>
        </div>
      ) : null}
    </div>
  );
}

/** "2,325 tracts": a count of areas at a level, with the plural the page's language needs. */
function areasOf(level: string, count: number) {
  const n = count.toLocaleString(intlLocale());
  const f =
    level === "tract"
      ? m.legend_areas_tract
      : level === "nta"
        ? m.legend_areas_nta
        : level === "zip"
          ? m.legend_areas_zip
          : level === "cells"
            ? m.legend_areas_cells
            : m.legend_areas_other;
  return f({ count, n });
}
/**
 * How many areas fall in each class, as short bars over the swatches: the legend doubles as the
 * distribution, so a class nobody is in reads as empty instead of as a color to hunt for.
 */
function Bars({ areas, n, level }: { areas: readonly { k: number }[]; n: number; level: string }) {
  const c = Array.from({ length: n + 1 }, () => 0);
  for (const a of areas) c[a.k < 0 ? n : Math.min(n - 1, a.k)]!++;
  const top = Math.max(1, ...c);
  // Even classes (quantile breaks) draw a flat gray strip that says nothing: leave it out.
  const filled = c.slice(0, n).filter((x) => x > 0);
  if (filled.length > 1 && top <= 1.5 * Math.min(...filled) && c[n] === 0) return null;
  const bar = (i: number) => (
    <span key={i} {...stylex.props(s.cell, s.barCell)} title={areasOf(level, c[i]!)}>
      <i
        {...stylex.props(s.bar, i === n && s.barNone)}
        style={{ height: `${c[i] ? Math.max(1, (c[i] / top) * 100) : 0}%` }}
      />
    </span>
  );
  return (
    <div {...stylex.props(s.bars)} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => bar(i))}
      <span {...stylex.props(s.gapCell)} />
      {bar(n)}
    </div>
  );
}

// Below this the title, the color key and "What is this number?" don't fit side by side.
const LEGEND_NARROW = "@container legend (max-width: 999.98px)";
// Below this the color key is too narrow for a number under every break.
const LEGEND_TIGHT = "@container legend (max-width: 699.98px)";

const pop = stylex.keyframes({ from: { opacity: 0, transform: `scale(${motion.popScale})` }, to: { opacity: 1, transform: "none" } });

/** The category drawn, as a button that opens the shared menu (not the system's select). */
function CatPicker({ ev, nav, fold }: { ev: EventFrame; nav: Nav; fold?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const label = ev.cat ? ev.catLabel ?? ev.cat : m.legend_all();
  const items = [{ key: "", label: m.legend_all(), on: !ev.cat, run: () => nav({ cat: undefined }, { push: true }) },
    ...ev.categories.map((c) => ({ key: c.key, label: c.label, on: ev.cat === c.key, run: () => nav({ cat: c.key }, { push: true }) }))];
  return (
    <>
      <button ref={btn} type="button" aria-label={`${m.legend_category()}: ${label}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        {...stylex.props(s.select, s.pick, open && s.pickOpen, fold && s.foldInlineFlex)}>
        <span {...stylex.props(s.pickText)}>{label}</span>
        <svg viewBox="0 0 10 10" aria-hidden="true" {...stylex.props(s.pickChev, open && s.pickChevOpen)}><path d="M2.5 4 5 6.5 7.5 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && btn.current ? (
        <Menu anchor={btn.current} title={m.legend_category()}
          sections={() => [{ items }]}
          onClose={() => { setOpen(false); btn.current?.focus(); }} />
      ) : null}
    </>
  );
}

const s = stylex.create({
  hidden: { display: "none" },
  legend: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: {
      // The title, then its color key right beside it (design rule 13: no hole between them), then
      // the help button pushed to the far end, never narrower than itself.
      default: "minmax(160px,max-content) minmax(260px,340px) minmax(max-content,1fr)",
      [media.phone]: "minmax(0,1fr)",
    },
    alignItems: "center",
    gap: { default: "20px", [media.phone]: "4px" },
    paddingInline: "16px",
    paddingBlock: { default: "6px", [media.phone]: "6px 2px" },
    minHeight: { default: "52px", [media.phone]: 0 },
    borderBottomWidth: { default: "1px", [media.phone]: 0 },
    borderBottomStyle: "solid",
    borderBottomColor: color.rule,
    minWidth: 0,
    // The help button drops its words when the legend is narrow (LEGEND_NARROW). Off a phone only:
    // there the legend is one column and the words always fit.
    containerType: { default: "inline-size", [media.phone]: "normal" },
    containerName: "legend",
  },
  t: { minWidth: 0, maxWidth: "460px", display: "flex", flexDirection: "column", lineHeight: 1.35 },
  b: { fontWeight: t.w500, color: color.fg, fontSize: t.lg, minWidth: 0, flexGrow: 1 },
  // The title line: the title wraps, and the corner control keeps its own width, in any language.
  head: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", columnGap: "8px", minWidth: 0 },
  // On a phone too: this is the line that says in words what the colors mean.
  sub: { color: color.fg2, fontSize: { default: t.md, [media.phone]: t.sm }, display: "block" },
  stack: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: "2px", fontSize: t.sm, color: color.fg2 },
  stackRow: { display: "flex", alignItems: "center", gap: "6px" },
  stackNo: {
    display: "inline-grid",
    placeItems: "center",
    width: "20px",
    height: "20px",
    borderWidth: "2px",
    borderStyle: "solid",
    borderRadius: "50%", cornerShape: "round",
    fontSize: t.xs,
    color: color.fg,
    lineHeight: 1,
    flexShrink: 0,
  },
  ramp: { position: "relative", height: "44px" },
  bars: { display: "flex", height: "12px", alignItems: "flex-end" },
  barCell: { height: "100%", display: "flex", alignItems: "flex-end", paddingInline: "1px" },
  bar: { display: "block", width: "100%", backgroundColor: color.fg3, opacity: 0.55 },
  barNone: { opacity: 0.3 },
  sw: { display: "flex", height: "10px", marginTop: "3px" },
  cell: { flex: 1 },
  gapCell: { flex: 0.5 },
  none: {
    backgroundColor: color.raise,
    backgroundImage: `repeating-linear-gradient(-45deg, ${color.rule2} 0 1px, transparent 1px 4px)`,
  },
  // On a phone every other break is left out, so the numbers never run together (QA-265).
  // On a narrow legend too, where the color key is at its narrowest.
  tkThin: { display: { default: null, [media.phone]: "none", [LEGEND_TIGHT]: "none" } },
  tkNone: { left: "auto", right: 0, transform: "none", color: color.fg3 },
  tk: {
    position: "absolute",
    top: "29px",
    fontSize: t.sm,
    fontVariantNumeric: "tabular-nums",
    color: color.fg2,
    transform: "translateX(-50%)",
    whiteSpace: "nowrap",
  },
  src: {
    fontSize: t.sm,
    color: color.fg3,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: { default: "flex-end", [media.phone]: "flex-start" },
    columnGap: "16px",
    rowGap: 0,
    minWidth: 0,
    textAlign: "right",
  },
  nc: { display: "inline-flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap", minWidth: 0, maxWidth: "100%" },
  // A long key wraps instead of pushing the page wider on a phone.
  ncLong: { whiteSpace: "normal" },
  lines: {
    width: "10px",
    height: "10px",
    display: "block",
    backgroundColor: color.raise,
    backgroundImage: `repeating-linear-gradient(0deg, ${color.fg3} 0 1px, transparent 1px 4px)`,
  },
  nd: {
    width: "10px",
    height: "10px",
    display: "block",
    backgroundColor: color.raise,
    backgroundImage: `repeating-linear-gradient(-45deg, ${color.rule2} 0 1px, transparent 1px 4px)`,
  },
  pending: { visibility: "hidden" },
  // The short key on a phone (fold): these wait behind "Key details".
  // Each keeps its own display off a phone (a null default would clear it there).
  foldFlex: { display: { default: "flex", [media.phone]: "none" } },
  foldInlineFlex: { display: { default: "inline-flex", [media.phone]: "none" } },
  foldInline: { display: { default: "inline-block", [media.phone]: "none" } },
  subFold: {
    display: { default: "block", [media.phone]: "-webkit-box" },
    WebkitLineClamp: { default: null, [media.phone]: 2 },
    WebkitBoxOrient: { default: null, [media.phone]: "vertical" },
    overflow: { default: null, [media.phone]: "hidden" },
  },
  keysFold: { display: { default: "flex", [media.phone]: "none" } },
  keys: {
    gridColumn: "1 / -1",
    // Its own width never sizes the columns above (it would widen the help button's column).
    contain: "inline-size",
    display: "flex",
    flexWrap: "wrap",
    columnGap: "18px",
    rowGap: "4px",
    fontSize: t.md,
    color: color.fg2,
    paddingBottom: "2px",
  },
  key: { width: "12px", height: "12px", display: "block", flexShrink: 0 },
  kSet: { backgroundColor: "light-dark(rgba(31,95,139,0.32), rgba(169,220,255,0.4))", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.ice }, // tokens-allow: the map's set fill at its alpha
  kGray: { backgroundColor: color.rule2 },
  kRing: {
    borderRadius: "999px", cornerShape: "round",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.ice,
    backgroundColor: "light-dark(rgba(31,95,139,0.18), rgba(169,220,255,0.22))", // tokens-allow: overlay fill alpha
  },
  kOutline: { borderWidth: "1.5px", borderStyle: "solid", borderColor: color.ice },
  // Never wraps: on a narrow legend it is the round "?" alone, its words kept as its name and hover hint.
  about: {
    display: "inline-flex",
    whiteSpace: "nowrap",
    flexShrink: 0,
    alignItems: "center",
    gap: "6px",
    borderRadius: shape.round, cornerShape: "round", borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    paddingInline: { default: "8px 10px", [LEGEND_NARROW]: "4px" },
    minHeight: "24px",
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    fontSize: t.sm,
    cursor: "pointer",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    scale: { default: null, ":active:not(:focus-visible)": motion.pressScale },
  },
  aboutText: { display: { default: "inline", [LEGEND_NARROW]: "none" } },
  aboutOn: { backgroundColor: color.raise, color: color.fg },
  q: {
    width: "14px",
    height: "14px",
    borderRadius: "999px", cornerShape: "round",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.fg3,
    display: "grid",
    placeItems: "center",
    fontSize: "10px",
    fontWeight: t.w600,
    lineHeight: 1,
  },
  seg: { display: "inline-flex", borderRadius: shape.radius, borderWidth: "1px", borderStyle: "solid", borderColor: color.edge2, flexShrink: 0 },
  segBtn: {
    borderWidth: 0,
    backgroundColor: { default: "transparent", [media.hover]: { default: "transparent", ":hover": color.raise } },
    paddingInline: "8px",
    paddingBlock: 0,
    minHeight: "22px",
    fontSize: t.sm,
    color: { default: color.fg2, [media.hover]: { default: color.fg2, ":hover": color.fg } },
    cursor: "pointer",
    whiteSpace: "nowrap",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
    scale: { default: null, ":active:not(:focus-visible)": motion.pressScale },
  },
  segOn: {
    color: { default: color.fg, [media.hover]: { default: color.fg, ":hover": color.fg } },
    backgroundColor: { default: color.rule2, [media.hover]: { default: color.rule2, ":hover": color.rule2 } },
  },
  // Wraps rather than pushing "Change since…" past a phone's edge, where it can't be reached.
  titleRow: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: "10px", rowGap: "6px", minWidth: 0, flexGrow: 1 },
  fadeKey: { display: "inline-flex", gap: "1px" },
  biRow: { display: "flex", alignItems: "center", gap: "12px", minHeight: "38px" },
  biGrid: { display: "grid", gridTemplateColumns: "repeat(3, 14px)", gridAutoRows: "10px", gap: "1px", flexShrink: 0 },
  biCell: { display: "block" },
  biAxes: { display: "grid", fontSize: t.xs, color: color.fg2, lineHeight: 1.35, minWidth: 0 },
  fadeCell: { width: "8px", height: "10px", display: "block" },
  pick: { display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer", fontWeight: t.w500, transitionProperty: "border-color, color", transitionDuration: motion.press,
    borderColor: { default: color.edge2, [media.hover]: { default: color.edge2, ":hover": color.fg3 } } },
  pickOpen: { borderColor: color.ice },
  pickText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  pickChev: { width: "10px", height: "10px", flex: "none", color: color.fg2, transitionProperty: "transform", transitionDuration: motion.tooltip, transitionTimingFunction: motion.easeOut },
  pickChevOpen: { transform: "rotate(180deg)", color: color.ice },
  select: {
    backgroundColor: color.raise,
    color: color.fg,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    fontSize: t.sm,
    paddingBlock: "2px",
    paddingInline: "6px",
    minHeight: "24px",
    maxWidth: "180px",
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  pop: {
    position: "absolute",
    right: "16px",
    bottom: "calc(100% + 8px)",
    width: "min(440px, calc(100vw - 32px))",
    zIndex: 30,
    backgroundColor: color.panel,
    borderRadius: shape.radius, borderWidth: "1px",
    borderStyle: "solid",
    borderColor: color.edge2,
    paddingBlock: "12px",
    paddingInline: "16px",
    color: color.fg2,
    fontSize: t.md,
    lineHeight: t.lhLede,
    transformOrigin: "bottom right",
    animationName: pop,
    animationDuration: motion.tooltip,
    animationTimingFunction: motion.easeOut,
  },
  p: { marginTop: 0, marginBottom: "10px" },
});
