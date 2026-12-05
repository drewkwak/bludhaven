// A building page's "Businesses here" (ADR 0024): every restaurant and licensed business the city's
// records place on the lot, each linking to its own page. A restaurant shows its posted grade (or a
// closure with its date, or that it isn't inspected yet) and how many serious findings its page lists first.
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { count } from "@bludhaven/schema/format";
import { LinkList, pageStyles as ps } from "../dossier/Page";
import { Panel } from "../dossier/stage/Workspace";
import { NY_DATE } from "../dossier/format";
import { businessTitle } from "../../lib/businessSearch";
import { m } from "../../paraglide/messages.js";
import type { LotBusinesses } from "./lot.server";
import type { OnLot } from "./onLot";

/** Rows shown before "Show all": a food hall or a terminal lists dozens. */
const SHOWN = 12;
const day = (d: string) => NY_DATE(`${d}T12:00:00Z`);

/** The glance square's line: the first name, and how many more. */
export function bizLine(rows: readonly OnLot[]): string | null {
  const first = rows[0];
  if (!first) return null;
  const name = businessTitle(first.name);
  return rows.length > 1 ? m.bld_glance_biz_more({ name, n: count(rows.length - 1) }) : name;
}

/** The right-hand word: the posted grade, or not inspected yet. A closure is said, dated, under the name. */
function Grade({ b }: { b: OnLot }) {
  if (b.closed) return null;
  if (b.uninspected) return <span {...stylex.props(ps.dim)}>{m.bld_biz_uninspected()}</span>;
  if (b.grade === "P") return <span>{m.app_biz_tag_pending()}</span>;
  if (b.grade)
    return <span {...stylex.props(b.grade === "C" && s.bad)}>{m.app_biz_tag_grade({ grade: b.grade })}</span>;
  return null;
}

/** Under the name: what it is, the closure's date, and how many serious findings its page lists first. */
function Sub({ b }: { b: OnLot }) {
  const parts = [
    b.what ? <span key="w">{b.what}</span> : null,
    b.closed ? (
      <span key="c" {...stylex.props(s.bad)}>
        {m.bld_biz_closed({ date: day(b.closed) })}
      </span>
    ) : null,
    b.serious > 0 ? (
      <span key="s" {...stylex.props(s.bad)}>
        {m.bld_biz_serious({ count: b.serious, n: count(b.serious) })}
      </span>
    ) : null,
  ].filter(Boolean);
  return parts.length ? <>{parts.flatMap((x, i) => (i ? [" · ", x] : [x]))}</> : null;
}

export function BizHere({ biz }: { biz: LotBusinesses }) {
  const [all, setAll] = useState(false);
  const rows = all ? biz.rows : biz.rows.slice(0, SHOWN);
  const food = biz.rows.some((b) => b.food);
  const dcwp = biz.rows.some((b) => !b.food);
  return (
    <Panel
      title={m.bld_biz_title()}
      aside={count(biz.rows.length)}
      id="businesses"
      caption={[
        food && biz.food ? m.bld_biz_cap_food({ date: day(biz.food) }) : null,
        dcwp && biz.dcwp ? m.bld_biz_cap_dcwp({ date: day(biz.dcwp) }) : null,
        m.bld_biz_cap_lot(),
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <LinkList
        rows={rows.map((b) => ({
          href: `/biz/${encodeURIComponent(b.id)}`,
          label: businessTitle(b.name),
          sub: b.what || b.closed || b.serious ? <Sub b={b} /> : undefined,
          value: b.food ? <Grade b={b} /> : undefined,
        }))}
      />
      {biz.rows.length > SHOWN && !all ? (
        <button type="button" onClick={() => setAll(true)} {...stylex.props(s.more)}>
          {m.bld_biz_all({ n: count(biz.rows.length) })}
        </button>
      ) : null}
    </Panel>
  );
}

const s = stylex.create({
  bad: { color: color.danger },
  more: {
    alignSelf: "flex-start",
    marginTop: "6px",
    padding: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    font: "inherit",
    fontSize: t.sm,
    color: { default: color.fg2, ":hover": color.fg },
    textDecoration: "underline",
    textDecorationColor: color.rule2,
    textUnderlineOffset: "3px",
    cursor: "pointer",
  },
});
