// Around (interaction model v4): right-click any tract, neighborhood or ZIP to see what else is
// there, with counts, and turn any of it into the question with one click. Counts come from the
// "around" index, one small file per area built from the published cubes, so opening the menu costs
// one request. A tract also lists its nearest NYCHA development, from the NYCHA set.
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

/** dataset -> [year, count, count the year before, 1 when summed from tracts (ZIPs only)]. */
type Row = Record<
  string,
  [year: number, n: number, prev: number | null, approx?: 1]
>;

export interface AroundAt {
  id: string;
  x: number;
  y: number;
  level: "tract" | "nta" | "zip";
}

const WORD = { tract: "tract", nta: "neighborhood", zip: "ZIP" } as const;
const metres = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;

export function AroundMenu({
  at,
  boot,
  places,
  nav,
  search,
  onClose,
}: {
  at: AroundAt;
  boot: Boot;
  places: Places | undefined;
  nav: Nav;
  search: ViewSearch;
  onClose: () => void;
}) {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [set, setSet] = useState<SetFile | null>(null);
  const { level, id } = at;
  const tract = level === "tract" ? places?.tract[id] : undefined;
  useEffect(() => {
    let dead = false;
    setRow(undefined);
    (async () => {
      const m = await loadManifest(boot.root, boot.datasets, "around");
      // An index built before neighborhoods and ZIPs were added has only tract files: say "none" for the rest.
      const levels = (m?.headline as { levels?: string[] } | undefined)
        ?.levels ?? ["tract"];
      if (!m?.profiles || !levels.includes(level)) return setRow(null);
      const r = await pubJson<Row>(`${m.profiles}${level}/${id}.json`).catch(
        () => null,
      );
      if (!dead) setRow(r);
    })().catch(() => {
      if (!dead) setRow(null);
    });
    return () => {
      dead = true;
    };
  }, [level, id]);
  useEffect(() => {
    let dead = false;
    if (level === "tract" && boot.datasets.nycha && !set)
      void loadSet(boot.datasets.nycha)
        .then((f) => !dead && setSet(f))
        .catch(() => {});
    return () => {
      dead = true;
    };
  }, [level]);
  const go = (p: Partial<ViewSearch>) => {
    nav(
      { rank: undefined, steps: [], cat: undefined, query: undefined, ...p },
      { push: true },
    );
  };
  const name = tract
    ? `${tract[0].replace("Census tract", "Tract")}, ${places?.nta[tract[1]]?.[0] ?? tract[2]}`
    : level === "nta"
      ? (places?.nta[id]?.[0] ?? `Neighborhood ${id}`)
      : level === "zip"
        ? `ZIP ${id}`
        : `Area ${id}`;
  const here = `${level}:${id}`;
  // Picking a dataset: a tract stays selected; a neighborhood or ZIP becomes the focus, so the
  // dataset draws tract by tract inside it with the rest of the city dimmed.
  const show = (ds: string) =>
    level === "tract"
      ? go({ layers: [ds, "boro"], sel: [here], level: "tract" })
      : go({ layers: [ds, "boro"], focus: here, sel: [], level: "tract" });

  const sections = (f: string): Section[] => {
    const out: Section[] = [];
    if (!f) {
      const items: Item[] = [
        {
          key: "open",
          label: `Open this ${WORD[level]}`,
          run: () => go({ sel: [here], level }),
        },
        {
          key: "profile",
          label: "Everything here",
          sub: "What stands out, against every " + WORD[level],
          run: () =>
            go({
              sel: [here],
              level,
              query: profileQuery({ kind: level, id }),
            }),
        },
      ];
      if (tract)
        items.push({
          key: "nta",
          label: `Focus ${places?.nta[tract[1]]?.[0] ?? "its neighborhood"}`,
          run: () => go({ focus: `nta:${tract[1]}`, sel: [], level: "tract" }),
        });
      else
        items.push({
          key: "focus",
          label: "Focus here",
          sub: "Its tracts lit, the rest dimmed",
          run: () => go({ focus: here, sel: [], level: "tract" }),
        });
      items.push({
        key: "rent",
        label: "Rent here",
        sub: "Median gross rent",
        run: () =>
          go({ layers: ["rent", "boro"], lens: "amount", sel: [here], level }),
      });
      const near = tract && set?.tracts[id];
      const dev = near && set.items[near[2]];
      if (near && dev)
        items.push({
          key: "nycha",
          label: dev[0],
          sub:
            near[0] >= INSIDE_SHARE
              ? `NYCHA · ${Math.round(near[0] * 100)}% of this land`
              : near[1] < 10
                ? "Nearest NYCHA · touches this tract"
                : `Nearest NYCHA · ${metres(near[1])} away`,
          run: () => go({ sel: [`nycha:${near[2]}`] }),
        });
      out.push({ items });
    }
    const title = `In this ${WORD[level]}, latest full year · change on the year before`;
    if (row === undefined)
      out.push({
        title,
        items: [{ key: "loading", label: "Counting…", run: () => {} }],
      });
    else if (row) {
      let approx = false;
      const items = Object.entries(row)
        .filter(
          ([ds]) =>
            LAYER_INFO[ds] &&
            boot.root.datasets[ds] &&
            (!f ||
              LAYER_INFO[ds]!.name.toLowerCase().includes(f.toLowerCase())),
        )
        .sort((a, b) => b[1][1] - a[1][1])
        .map(([ds, [y, n, p, a]]) => {
          if (a) approx = true;
          return {
            key: ds,
            label: LAYER_INFO[ds]!.name,
            on: search.layers[0] === ds,
            sub: `${a ? "≈ " : ""}${count(n)}${p ? ` · ${pct((n / p - 1) * 100, 0)}` : ""} · ${y}`,
            run: () => show(ds),
          };
        });
      out.push({
        title: approx
          ? `${title}. ≈ sums the tracts centered in this ZIP`
          : title,
        items,
      });
    } else
      out.push({
        title,
        items: [
          { key: "none", label: "No counts for this area yet", run: () => {} },
        ],
      });
    return out;
  };
  return (
    <Menu
      anchor={{ x: at.x, y: at.y }}
      title={name}
      sections={sections}
      filter="Filter what's here"
      onClose={onClose}
    />
  );
}
