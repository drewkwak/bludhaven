// The published findings file (C10), read on the server: the root manifest names the findings
// manifest, which names the file. Only published and retired findings leave the server; those
// waiting for review stay private until a person approves them (ADR 0014).
import {
  checkFindingsFile,
  decodeDataset,
  decodeRoot,
  type Finding,
  type FindingsFile,
} from "@bludhaven/schema";
import { NotPublished, serverPubJson } from "../../lib/pub.server";

export type PublicFindings = Omit<FindingsFile, "findings"> & {
  findings: Finding[];
};

let cached: { at: number; v: PublicFindings | null } | undefined;

export async function loadFindings(): Promise<PublicFindings | null> {
  if (cached && Date.now() - cached.at < 60_000) return cached.v;
  let v: PublicFindings | null = null;
  try {
    const root = decodeRoot(await serverPubJson("manifest.json"));
    const entry = root.datasets.findings;
    if (entry) {
      const m = decodeDataset(await serverPubJson(entry.manifest));
      const rel = m.files?.findings;
      if (rel) {
        const f = checkFindingsFile(await serverPubJson(rel));
        v = { ...f, findings: f.findings.filter((x) => x.status !== "review") };
      }
    }
  } catch (e) {
    if (!(e instanceof NotPublished)) throw e;
  }
  cached = { at: Date.now(), v };
  return v;
}

export async function loadFinding(id: string): Promise<Finding | null> {
  return (await loadFindings())?.findings.find((f) => f.id === id) ?? null;
}

/** A finding with what its page needs besides itself: other published findings in the same place, and its family's test count. */
export async function loadFindingPage(id: string): Promise<{
  f: Finding;
  related: Finding[];
  tested?: number;
  fdr: number;
} | null> {
  const v = await loadFindings();
  const f = v?.findings.find((x) => x.id === id);
  if (!v || !f) return null;
  const related = v.findings
    .filter(
      (x) =>
        x.id !== f.id &&
        x.status === "published" &&
        x.geo_id === f.geo_id &&
        x.level === f.level,
    )
    .slice(0, 3);
  return { f, related, tested: v.families[f.kind]?.tested, fdr: v.fdr };
}
