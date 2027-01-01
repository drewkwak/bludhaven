// What a panel answer draws on the map (QA-2), as the map takes it: the panel's own reading of its
// places, already classed (lib/answerPaint does the work, inside the lazy panel chunks), so the
// map's first view carries only these types and the setter.
import { createContext } from "react";
import type { Frame } from "./view";

export type PaintLevel = "tract" | "nta" | "zip";
export type PaintInput =
  | {
      kind: "areas";
      level: PaintLevel;
      /** One value per place id at `level`. */
      values: Record<string, number>;
      /** What is drawn, as the legend titles it: "Fine particles (PM2.5)". */
      title: string;
      /** The legend's line under the title, and the hover's unit: "µg/m³, 2023, by community district". */
      unit: string;
      /** Which end of the scale the question is about: lighter is always higher. */
      high: string;
      low: string;
      digits?: number;
      /**
       * The class cuts, ascending, when quantiles would hide the answer: a share concentrated in a
       * few places reads better on cuts that halve down from the top. Quantiles when left out.
       */
      breaks?: number[];
      /** The values are dollars (median income, rent): the legend writes "$38.4k", not "38403". */
      money?: boolean;
      /**
       * Draw this over the dataset's own map. A panel that ranks per resident sets it, since the
       * dataset's map counts records and would color the places in a different order than the list.
       */
      over?: boolean;
      /** Where the map frames the answer: the borough or neighborhood it is about. */
      box?: [number, number, number, number];
      /** Changes when the answer does: the map frames the box again even when it is the same box. */
      fitKey?: string;
    }
  | {
      kind: "points";
      /** [lon, lat, size] */
      points: [number, number, number][];
      title: string;
      unit: string;
    }
  | {
      /**
       * The records a list answer names, one numbered mark each in the list's order: the map frames
       * them and shows nothing else, and the list and the marks light each other (useMarkRow).
       */
      kind: "marks";
      /** In the list's order; null for a row with no location (it keeps its number, with no mark). */
      marks: ({ lon: number; lat: number } | null)[];
      title: string;
      unit: string;
    };

/** A paint as the map draws it: areas with their classes, points with their bounds. */
export type AnswerPaint =
  | (Extract<PaintInput, { kind: "areas" }> & { frame: Frame; shift: number })
  | (Extract<PaintInput, { kind: "points" }> & { box?: [number, number, number, number] })
  | (Extract<PaintInput, { kind: "marks" }> & { box?: [number, number, number, number] });

/** The workspace's setter; panels outside it (a building page) paint nothing. */
export const AnswerMap = createContext<(p: AnswerPaint | null) => void>(() => {});

/** The workspace's list-hover setter: a panel row outlines its place on the map while pointed at. */
export const AnswerHover = createContext<(id: string | null) => void>(() => {});

/** Whether a panel's paint replaces the dataset's own map: a list's marks, or areas the panel marks `over`. */
export const paintOverDataset = (asked: boolean, p: AnswerPaint | null): boolean => asked && (p?.kind === "marks" || (p?.kind === "areas" && !!p.over));

/**
 * Whether the map still waits for the asked dataset's own counts, with nothing colored meanwhile.
 * A set with no counts to load (air quality) leaves the map to the answer's paint once that is in.
 */
export const countsPending = ({ loading, arrived, painted }: { loading: boolean; arrived: boolean; painted: boolean }): boolean =>
  loading || (!arrived && !painted);

/**
 * The lit record of a marks answer, shared by its list and the map: `lit` is the row pointed at or
 * picked on either side; `picked` changes on each pick, with where it came from, so the map flies to
 * a row picked in the list and the list scrolls to a mark picked on the map.
 */
export interface MarkLight {
  lit: number | null;
  picked: { i: number; from: "list" | "map"; at: number } | null;
  light: (i: number | null) => void;
  pick: (i: number, from: "list" | "map") => void;
}
export const AnswerMarks = createContext<MarkLight>({ lit: null, picked: null, light: () => {}, pick: () => {} });
