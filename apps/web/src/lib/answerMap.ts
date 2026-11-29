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
    }
  | {
      kind: "points";
      /** [lon, lat, size] */
      points: [number, number, number][];
      title: string;
      unit: string;
    };

/** A paint as the map draws it: areas with their classes, points with their bounds. */
export type AnswerPaint =
  | (Extract<PaintInput, { kind: "areas" }> & { frame: Frame; shift: number })
  | (Extract<PaintInput, { kind: "points" }> & { box?: [number, number, number, number] });

/** The workspace's setter; panels outside it (a building page) paint nothing. */
export const AnswerMap = createContext<(p: AnswerPaint | null) => void>(() => {});
