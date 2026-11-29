import type { Business } from "@bludhaven/schema/businesses";
import type { PageSeo } from "../seo/head";

export interface SameBusiness {
  id: string;
  name: string;
  what: string | null;
  licenses: number;
  complaints: number;
  inspections: number;
}

export interface BusinessView {
  b: Business;
  /** The DOHMH violation codes this business was cited for -> [text, critical]. */
  violations: Record<string, [string, boolean]>;
  /** Action index -> DOHMH's words, for the inspections shown. */
  actions: Record<number, string>;
  same: SameBusiness[];
  as_of: Record<string, string>;
  refreshed: string;
}

export type BusinessResult =
  { ok: true; v: BusinessView | { missing: "data" | "business" }; seo?: PageSeo } | { ok: false; error: string };
