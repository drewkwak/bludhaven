// Around context menu: right-click any tract, neighborhood or ZIP for counts and one-click pivots.
import { useEffect, useState } from "react";
import { count, pct, type ViewSearch } from "@bludhaven/schema";
import { LAYER_INFO } from "@bludhaven/catalog";
import type { Boot } from "../../lib/boot";
import { loadManifest, type Places } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { INSIDE_SHARE, loadSet, type SetFile } from "../../lib/sets";
import { Menu, type Item, type Section } from "../search/LensBar";
import type { Nav } from "../shell/Workspace";
import { profileQuery } from "../../lib/profileRef";
import { tractLabel } from "../dossier/meta";
import { m } from "../../paraglide/messages.js";

type Row = Record<string, [year: number, n: number, prev: number | null, approx?: 1]>;
export interface AroundAt { id: string; x: number; y: number; level: "tract" | "nta" | "zip" }

const WORDS = {
  tract: { open: m.app_around_open_tract, sub: m.app_around_all_sub_tract, year: m.app_around_year_tract },
  nta: { open: m.app_around_open_nta, sub: m.app_around_all_sub_nta, year: m.app_around_year_nta },
  zip: { open: m.app_around_open_zip, sub: m.app_around_all_sub_zip, year: m.app_around_year_zip },
} as const;
const metres = (d: number) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);

export function AroundMenu({ at, boot, places, nav, search, onClose }: {
  at: AroundAt; boot: Boot; places: Places | undefined; nav: Nav; search: ViewSearch; onClose: () => void;
}) {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [set, setSet] = useState<SetFile | null>(null);
  const { level, id } = at;
  const tract = level === "tract" ? places?.tract[id] : undefined;

  useEffect(() => {
    let dead = false;
    setRow(undefined);
    void (async () => {
      const mf = await loadManifest(boot.root, boot.datasets, "around");
      const levels = (mf?.headline as { levels?: string[] } | undefined)?.levels ?? ["tract"];
      if (!mf?.profiles || !levels.includes(level)) return setRow(null);
      const r = await pubJson<Row>(`${mf.profiles}${level}/${id}.json`).catch(() => null);
      if (!dead) setRow(r);
    })().catch(() => { if (!dead) setRow(null); });
    return () => { dead = true; };
  }, [level, id]);

  useEffect(() => {
    let dead = false;
    if (level === "tract" && boot.datasets.nycha && !set) void loadSet(boot.datasets.nycha).then((f) => !dead && setSet(f)).catch(() => {});
    return () => { dead = true; };
  }, [level]);

  const go = (p: Partial<ViewSearch>) => nav({ rank: undefined, steps: [], cat: undefined, query: undefined, ...p }, { push: true });
  const name = tract ? `${tractLabel(tract[0])}, ${places?.nta[tract[1]]?.[0] ?? tract[2]}`
    : level === "nta" ? places?.nta[id]?.[0] ?? m.app_around_nta_id({ id })
    : level === "zip" ? m.app_around_zip_id({ id }) : m.app_around_area_id({ id });
  const w = WORDS[level];
  const here = `${level}:${id}`;
  const show = (ds: string) => (level === "tract" ? go({ layers: [ds, "boro"], sel: [here], level: "tract" }) : go({ layers: [ds, "boro"], focus: here, sel: [], level: "tract" }));

  const sections = (f: string): Section[] => {
    const out: Section[] = [];
    if (!f) {
      const items: Item[] = [
        { key: "open", label: w.open(), run: () => go({ sel: [here], level }) },
        { key: "profile", label: m.app_around_all(), sub: w.sub(), run: () => go({ sel: [here], level, query: profileQuery({ kind: level, id }) }) },
        tract
          ? { key: "nta", label: places?.nta[tract[1]]?.[0] ? m.app_around_focus_name({ name: places.nta[tract[1]]![0] }) : m.app_around_focus_its_nta(), run: () => go({ focus: `nta:${tract[1]}`, sel: [], level: "tract" }) }
          : { key: "focus", label: m.app_around_focus_here(), sub: m.app_around_focus_here_sub(), run: () => go({ focus: here, sel: [], level: "tract" }) },
        { key: "rent", label: m.app_around_rent(), sub: m.app_around_rent_sub(), run: () => go({ layers: ["rent", "boro"], lens: "amount", sel: [here], level }) },
      ];
      const near = tract && set?.tracts[id];
      const dev = near && set.items[near[2]];
      if (near && dev) items.push({
        key: "nycha", label: dev[0],
        sub: near[0] >= INSIDE_SHARE ? m.app_around_nycha_share({ pct: String(Math.round(near[0] * 100)) }) : near[1] < 10 ? m.app_around_nycha_touches() : m.app_around_nycha_away({ d: metres(near[1]) }),
        run: () => go({ sel: [`nycha:${near[2]}`] }),
      });
      out.push({ items });
    }
    const title = w.year();
    if (row === undefined) out.push({ title, items: [{ key: "loading", label: m.app_around_counting(), run: () => {} }] });
    else if (row) {
      let approx = false;
      const items = Object.entries(row)
        .filter(([ds]) => LAYER_INFO[ds] && boot.root.datasets[ds] && (!f || LAYER_INFO[ds].name.toLowerCase().includes(f.toLowerCase())))
        .sort((a, b) => b[1][1] - a[1][1])
        .map(([ds, [y, n, p, a]]) => {
          if (a) approx = true;
          return { key: ds, label: LAYER_INFO[ds]!.name, on: search.layers[0] === ds, sub: `${a ? "≈ " : ""}${count(n)}${p ? ` · ${pct((n / p - 1) * 100, 0)}` : ""} · ${y}`, run: () => show(ds) };
        });
      out.push({ title: approx ? m.app_around_year_zip_approx() : title, items });
    } else out.push({ title, items: [{ key: "none", label: m.app_around_no_counts(), run: () => {} }] });
    return out;
  };
  return <Menu anchor={{ x: at.x, y: at.y }} title={name} sections={sections} filter={m.app_around_filter()} onClose={onClose} />;
}
