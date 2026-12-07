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

/** "34-12 31st Avenue" → [34012, "31st avenue"]; a house number as one sortable number and the street. */
function split(address: string): [number, string] | undefined {
  const hit = /^(\d+)(?:-(\d+))?[a-z]?\s+(.+)$/.exec(norm(address));
  if (!hit) return undefined;
  const [, a = "", b, street = ""] = hit;
  return [Number(a) * (b == null ? 1 : 1000) + Number(b ?? 0), street];
}

/** How far past the block's own numbers on a street an asked number may sit: a corner lot's side street. */
const BLOCK_SLACK = 12;

/**
 * Is an asked address plausibly on this tax block? Its street must be one the block's lots are listed
 * on, and its house number within the numbers listed there. A corner building can be found by its side
 * street's address ("35 Hope St" is 94 Havemeyer St) though the city lists the lot under the other one;
 * a link still can't name a page after a street that doesn't touch the block.
 */
export function askedOnBlock(asked: string, listed: (string | null | undefined)[]): boolean {
  const a = split(asked);
  if (!a) return false;
  const nums = listed.flatMap((x) => {
    const s = x ? split(x) : undefined;
    return s && s[1] === a[1] ? [s[0]] : [];
  });
  if (!nums.length) return false;
  // Queens-style numbers ("34-12") jump by 1000 per hyphen block: the slack stays within one.
  return a[0] >= Math.min(...nums) - BLOCK_SLACK && a[0] <= Math.max(...nums) + BLOCK_SLACK;
}
