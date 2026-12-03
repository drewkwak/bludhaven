// The lots of an owner network, listed in the workspace panel under /?net= so the panel names what
// the map's rings are (QA-58): biggest first, each opening its building page.
import * as stylex from "@stylexjs/stylex";
import type { NetworkFile } from "@bludhaven/schema/owners";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Boot } from "../../lib/boot";
import { loadManifest, useAsync } from "../../lib/data";
import { pubJson } from "../../lib/pub";
import { LinkList } from "../dossier/Page";
import { prettyAddress } from "../dossier/format";
import { intlLocale } from "../../lib/i18n";
import { m } from "../../paraglide/messages.js";

const SHOWN = 8;

/** Homes on a lot: the lot's own count, else the map's (`at`, same order), which is never capped. */
export const lotHomes = (f: Pick<NetworkFile, "lots" | "at">, i: number) => f.lots[i]?.[2] ?? f.at[i]?.[2] ?? 0;

export function NetLots({ boot, id }: { boot: Boot; id: string }) {
  const { data: f } = useAsync(async () => {
    const ds = await loadManifest(boot.root, boot.datasets, "owners");
    return ds?.files?.networks ? await pubJson<NetworkFile>(`${ds.files.networks}${id}.json`).catch(() => null) : null;
  }, [boot.root, id]);
  if (!f?.lots.length) return null;
  const rows = f.lots
    .map((l, i) => ({ l, u: lotHomes(f, i) }))
    .sort((a, b) => b.u - a.u)
    .slice(0, SHOWN)
    .map(({ l: [bbl, a], u }) => ({ href: `/b/${bbl}`, label: prettyAddress(a) ?? m.side_owner_lot({ bbl }), value: u ? m.side_owner_homes({ count: u, n: u.toLocaleString(intlLocale()) }) : m.side_owner_no_homes_listed() }));
  return (
    <section aria-label={m.side_owner_netlots_label()} {...stylex.props(s.wrap)}>
      <h3 {...stylex.props(s.h)}>{f.lots.length > SHOWN ? m.side_owner_netlots_top({ n: String(SHOWN) }) : m.side_owner_netlots_all()}</h3>
      <LinkList rows={rows} />
    </section>
  );
}

const s = stylex.create({
  wrap: { paddingInline: "20px", paddingBlock: "10px 14px", borderBottomWidth: "1px", borderBottomStyle: "solid", borderBottomColor: color.rule2 },
  h: { margin: 0, paddingBottom: "4px", fontSize: t.xs, fontWeight: t.w500, color: color.fg3 },
});
