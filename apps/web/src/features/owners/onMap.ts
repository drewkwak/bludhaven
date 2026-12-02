// An owner network on the workspace map: loaded only when the URL names one (/?net=), so the first
// view carries none of it.
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { Boot } from "../../lib/boot";
import { loadManifest } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { intlLocale } from "../../lib/i18n";
import { m as msg } from "../../paraglide/messages.js";

interface RingMap {
  setOverlay(points: [number, number, number][] | null): void;
  rescaleOverlay(max: number): void;
  fitBox(b: [number, number, number, number]): void;
}

/** Draws the network's lots as rings sized by homes and frames them; returns what the caption needs. */
export async function showNetwork(boot: Boot, id: string, m: RingMap, live: () => boolean) {
  const ds = await loadManifest(boot.root, boot.datasets, "owners");
  const f = ds?.files?.networks ? await pubJson<NetworkFile>(`${ds.files.networks}${id}.json`).catch(() => null) : null;
  if (!live() || !f) return null;
  const pts = f.at.filter((p) => p[0] !== 0).map(([x, y, u]) => [x, y, Math.max(1, u)] as [number, number, number]);
  if (!pts.length) return null;
  m.setOverlay(pts);
  m.rescaleOverlay(Math.max(...pts.map((p) => p[2])));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  // Rings are drawn around each point, so the biggest ones (Stuyvesant Town) spill past a box fitted to
  // the points alone and got cut off at the edge (QA-58): widen the box by a share of its span.
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const px = Math.max((x1 - x0) * 0.15, 0.004), py = Math.max((y1 - y0) * 0.15, 0.003);
  m.fitBox([x0 - px, y0 - py, x1 + px, y1 + py]);
  const name = f.name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/\b(llc|lp|inc)\b/gi, (w) => w.toUpperCase());
  return { id: f.id, n: f.n, caption: (f.office ? msg.side_owner_rings_at : msg.side_owner_rings_around)({ n: f.n.toLocaleString(intlLocale()), name }) };
}
