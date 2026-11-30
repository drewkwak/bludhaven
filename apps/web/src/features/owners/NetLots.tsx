// The lots of an owner network, listed in the workspace panel under /?net= so the panel names what
// the map's rings are (QA-58): biggest first, each opening its building page.
import type { NetworkFile } from "@bludhaven/schema/owners";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { LinkList } from "../dossier/Page";
import { prettyAddress } from "../dossier/format";

const SHOWN = 8;

export function NetLots({ boot, id }: { boot: Boot; id: string }) {
  const { data: f } = useAsync(async () => {
    const ds = await loadManifest(boot.root, boot.datasets, "owners");
    return ds?.files?.networks ? await pubJson<NetworkFile>(`${ds.files.networks}${id}.json`).catch(() => null) : null;
  }, [boot.root, id]);
  if (!f?.lots.length) return null;
  const rows = [...f.lots]
    .sort((a, b) => (b[2] ?? 0) - (a[2] ?? 0))
    .slice(0, SHOWN)
    .map(([bbl, a, u]) => ({
      href: `/b/${bbl}`,
      label: prettyAddress(a) ?? `Lot ${bbl}`,
      value: u ? `${u.toLocaleString("en-US")} homes` : undefined,
    }));
  return <LinkList rows={rows} />;
}
