// The city's words in plain ones, for the home report: each term a renter might not know is said in
// words where it appears, not behind a hover (plain-language pass, Nov 30).
import { m } from "../../paraglide/messages.js";

/** What each tax break is for, in one sentence. Both make the owner keep the rentals rent-stabilized while it runs. */
const TAX_BREAK_IS: Record<string, () => string> = { "J-51": m.bld_hl_tb_is_j51, "421-a": m.bld_hl_tb_is_421a };

/** "J-51 is a city property tax cut for renovating.", or "" for a program without words here. */
export const taxBreakIs = (prog: string) => TAX_BREAK_IS[prog]?.() ?? "";

/** Rent stabilization in one sentence, for a headline that turns on it. */
export const stabilizedMeans = () => m.bld_hl_stabilized_means();

/** Class C, in words, for the first time a report says it. */
export const classCMeans = () => m.bld_hl_class_c_means();
