// Around (interaction model v4): right-click any tract to see what else is there, with counts, and
// turn any of it into the question with one click. Counts come from the "around" index, one small
// file per tract built from the published cubes, so opening the menu costs one request.
import { useEffect, useState } from "react";
import { count, pct, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { Menu, type Section } from "../search/LensBar";
import type { Nav } from "../shell/Workspace";

type Row = Record<string, [year: number, n: number, prev: number | null]>;

export interface AroundAt { id: string; x: number; y: number }

export function AroundMenu({ at, boot, places, nav, search, onClose }: {
  at: AroundAt; boot: Boot; places: Places | undefined; nav: Nav; search: ViewSearch; onClose: () => void;
}) {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const tract = places?.tract[at.id];
  useEffect(() => {
    let dead = false;
    setRow(undefined);
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "around");
      if (!m?.profiles || !tract) return setRow(null);
      const r = await pubJson<Row>(`${m.profiles}tract/${at.id}.json`).catch(() => null);
      if (!dead) setRow(r);
    })();
    return () => { dead = true; };
  }, [at.id]);
  const go = (p: Partial<ViewSearch>) => { nav({ rank: undefined, steps: [], cat: undefined, ...p }, { push: true }); };
  const name = tract ? `${tract[0].replace("Census tract", "Tract")}, ${places?.nta[tract[1]]?.[0] ?? tract[2]}` : `Area ${at.id}`;

  const sections = (f: string): Section[] => {
    const out: Section[] = [];
    if (!f) out.push({ items: [
      { key: "open", label: "Open this tract", run: () => go({ sel: [`tract:${at.id}`], level: "tract" }) },
      ...(tract ? [{ key: "nta", label: `Focus ${places?.nta[tract[1]]?.[0] ?? "its neighborhood"}`, run: () => go({ focus: `nta:${tract[1]}`, sel: [], level: "tract" as const }) }] : []),
      { key: "rent", label: "Rent here", sub: "Median gross rent", run: () => go({ layers: ["rent", "boro"], lens: "amount", sel: [`tract:${at.id}`], level: "tract" }) },
    ] });
    if (row === undefined) out.push({ title: "In this tract", items: [{ key: "loading", label: "Counting…", run: () => {} }] });
    else if (row) {
      const items = Object.entries(row)
        .filter(([ds]) => LAYER_INFO[ds] && boot.root.datasets[ds] && (!f || LAYER_INFO[ds]!.name.toLowerCase().includes(f.toLowerCase())))
        .sort((a, b) => b[1][1] - a[1][1])
        .map(([ds, [y, n, p]]) => ({
          key: ds, label: LAYER_INFO[ds]!.name, on: search.layers[0] === ds,
          sub: `${count(n)}${p ? ` · ${pct((n / p - 1) * 100, 0)}` : ""} · ${y}`,
          run: () => go({ layers: [ds, "boro"], sel: [`tract:${at.id}`], level: "tract" }),
        }));
      out.push({ title: `In this tract, latest full year · change on the year before`, items });
    }
    return out;
  };
  return <Menu anchor={{ x: at.x, y: at.y }} title={name} sections={sections} filter="Filter what's here" onClose={onClose} />;
}
