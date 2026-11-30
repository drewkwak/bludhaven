// Which mark the map draws (ADR 0019), from what the measure is and nothing else, plus the hex
// bins when the mark is hex. Workspace calls it once and hands the result to the stage and the
// legend, so the two always agree.
import {
  encodingOf,
  encodingsFor,
  uncertaintyOf,
  type DatasetManifest,
  type DotsFile,
  type Encoding,
  type HexFile,
  type ViewSearch,
} from "@bludhaven/schema";
import type { hexFeatures } from "@bludhaven/schema/hex";
import { pubJson } from "./pub";
import { headlineCube, loadManifest, useAsync } from "./data";
import type { Boot } from "./boot";
import type { EventFrame } from "./eventFrame";
import type { Frame, Resolved } from "./view";
import type { BiView } from "./bivariate";

export interface HexView {
  key: string;
  width: number;
  period: string;
  /** Cells with a count in the shown year, as GeoJSON with `v`. */
  fc: ReturnType<typeof hexFeatures>;
  breaks: number[];
  /** Cells per class, for the legend's bars. */
  classes: { k: number }[];
}

export interface DotsView {
  key: string;
  period: string;
  /** Places with a count in the shown year, as GeoJSON points with `v`. */
  fc: ReturnType<typeof import("@bludhaven/schema/dots").dotsFeatures>;
  /** Events in the shown year, over all places. */
  total: number;
}

export interface EncodingView {
  enc: Encoding;
  /** Every mark this measure can take, best first ("areas" last). */
  options: Encoding[];
  hex?: HexView;
  dots?: DotsView;
  /** The two-variable classes, when the mark is bivariate. */
  bi?: BiView;
}

/** The manifest key of the hex file for a dataset view, if the dataset publishes one. */
export const hexKey = (m: DatasetManifest | undefined, cat?: string): string | undefined => {
  const files = m?.files ?? {};
  const want = cat ? `hex.250.${cat}` : "hex.250";
  return files[want] ? want : undefined;
};

const loadHex = (path: string) => pubJson<HexFile>(path);
const loadDots = (path: string) => pubJson<DotsFile>(path);

/** The manifest key of the dots file for a dataset view (ADR 0031), if it was small enough to write. */
export const dotsKey = (m: DatasetManifest | undefined, cat?: string): string | undefined => {
  const files = m?.files ?? {};
  const want = cat ? `dots.${cat}` : "dots";
  return files[want] ? want : undefined;
};

/** The rent cube carries margins, so rent is a survey estimate (uncertainty moe). */
const rentHasMoe = (fr: Frame | undefined) => !!fr?.areas.some((a) => a.moe != null);

export function useEncoding(
  boot: Boot,
  search: ViewSearch,
  r: Resolved | undefined,
  fr: Frame | undefined,
  ef: EventFrame | undefined,
  bi?: BiView,
): EncodingView {
  // Only a "vs" join colors by both measures; the other joins light the areas the second one picks.
  const joined = !!bi;
  const dsId = ef?.dataset;
  const m = useAsync(dsId ? () => loadManifest(boot.root, boot.datasets, dsId) : null, [dsId]).data;
  const dm = m?.dataset === dsId ? m : undefined;
  const key = ef ? hexKey(dm, ef.cat) : undefined;
  const dkey = ef ? dotsKey(dm, ef.cat) : undefined;
  // EventFrame.unit is the measure's name; the cube says what kind of number it is.
  const unit = (dm && headlineCube(dm)?.unit) ?? "count";
  const input = ef
    ? { unit, uncertainty: uncertaintyOf(unit, false), hex: !!key, dots: !!dkey, change: !!ef.change, joined }
    : {
        unit: "usd",
        uncertainty: uncertaintyOf("usd", rentHasMoe(fr)),
        hex: false,
        change: r?.lens !== "amount",
        joined,
      };
  const options = encodingsFor(input);
  const enc = encodingOf({ ...input, ...(search.enc ? { asked: search.enc } : {}) });
  const year = ef?.year,
    period = ef?.period ?? "";
  const dpath = enc === "dots" && dkey ? m!.files![dkey]! : undefined;
  // The dots load only when the mark is dots, with their own small chunk.
  const dots = useAsync(
    dpath && dkey && year != null
      ? async () => {
          const [file, { dotsFeatures }] = await Promise.all([loadDots(dpath), import("@bludhaven/schema/dots")]);
          const p = file.periods.indexOf(String(year));
          // A dots file keeps the latest years that fit (DOTS_MAX): an older year takes the hexagons.
          if (p < 0) return { key: dkey, missing: true } as DotsView | { key: string; missing: true };
          const fc = dotsFeatures(file, [p]);
          return { key: dkey, period, fc, total: fc.features.reduce((a, f) => a + f.properties.v, 0) } as DotsView | { key: string; missing: true };
        }
      : null,
    [dpath, year, period],
  ).data;
  const dotsGone = enc === "dots" && !!dots && "missing" in dots && dots.key === dkey;
  const path = (enc === "hex" || dotsGone) && key ? m!.files![key]! : undefined;
  // The cells and their math load only when the mark is hex, off the first view's bundle.
  const hex = useAsync(
    path && key && year != null
      ? async () => {
          const [file, { hexView }] = await Promise.all([loadHex(path), import("./hexView")]);
          return hexView(file, key, year, period);
        }
      : null,
    [path, year, period],
  ).data;
  if (enc === "bivariate") return bi ? { enc, options, bi } : { enc: "areas", options };
  // Dots not loaded yet, or no dots in the shown year: the areas carry it meanwhile.
  if (enc === "dots" && !dotsGone) return dots && !("missing" in dots) && dots.key === dkey ? { enc, options, dots } : { enc: "areas", options };
  if (enc !== "hex" && !dotsGone) return { enc, options };
  return hex && hex.key === key ? { enc: "hex", options, hex } : { enc: "areas", options };
}
