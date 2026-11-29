// The asked address as a page shows it, and whether it is the lot's own (lib/asked). Kept apart from
// lib/asked so links can carry names without the address formatter.
import { prettyAddress } from "../features/dossier/format";

/** "350 5th Ave" as the page shows it: "350 5th Avenue". */
export const askedTitle = (a: string) => prettyAddress(a) ?? a;

const norm = (a: string) =>
  askedTitle(a)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
/** The same address in other words: "350 5th Ave" and "350 5 AVENUE". */
export const sameAddress = (a: string, b: string) => norm(a) === norm(b);
