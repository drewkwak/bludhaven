// The visitors page's lists for the chosen range: pages, stories, where visits came from, and phone
// against desktop. Every row is a label, a thin bar for its share, and its count on the right.
import { part, useGlide } from "@bludhaven/ui";
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { media } from "@bludhaven/ui/tokens/media.stylex";
import { motion } from "@bludhaven/ui/tokens/motion.stylex";
import { shape } from "@bludhaven/ui/tokens/shape.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { localHref } from "../../lib/i18n";
import { Reading } from "./Reading";
import { countText, type Offer, type Row, type Visits } from "./report";

/** Rows shown before "Show all". */
const FIRST = 8;
const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);

function Rows({ rows, total }: { rows: Row[]; total: number }) {
  const glide = useGlide("li");
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul {...glide.on} {...stylex.props(s.list, part.rows, glide.box)}>
      {glide.layer}
      {rows.map((r) => {
        const body = (
          <>
            <span {...stylex.props(s.name)}>
              <span {...stylex.props(s.text)}>{r.label}</span>
              <span aria-hidden {...stylex.props(s.track)}>
                <span {...stylex.props(s.fill)} style={{ width: `${(r.n / max) * 100}%` }} />
              </span>
            </span>
            <span {...stylex.props(s.share)}>{pct(r.n, total)}%</span>
            <span {...stylex.props(s.n)}>{countText(r.n)}</span>
          </>
        );
        return (
          <li key={r.key} {...stylex.props(s.li)}>
            {r.href ? (
              <a href={localHref(r.href)} target="_blank" rel="noopener" {...stylex.props(part.row, s.row)}>
                {body}
              </a>
            ) : (
              <div tabIndex={0} {...stylex.props(part.row, s.row, s.plain)}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ListCard({
  title,
  unit,
  rows,
  empty,
}: {
  title: string;
  unit: string;
  rows: Row[] | undefined;
  empty: string;
}) {
  const [all, setAll] = useState(false);
  const total = rows?.reduce((a, r) => a + r.n, 0) ?? 0;
  const shown = all ? rows : rows?.slice(0, FIRST);
  return (
    <section {...stylex.props(part.card, s.card)}>
      <div {...stylex.props(s.head)}>
        <h2 {...stylex.props(s.h2)}>{title}</h2>
        <span {...stylex.props(s.unit)}>{rows ? `${countText(total)} ${unit}` : ""}</span>
      </div>
      {shown && shown.length > 0 && <Rows rows={shown} total={total} />}
      {rows?.length === 0 && <p {...stylex.props(s.empty)}>{empty}</p>}
      {!rows && <div aria-hidden {...stylex.props(s.skelRows)} />}
      {rows && rows.length > FIRST && (
        <button type="button" onClick={() => setAll(!all)} {...stylex.props(part.btn, part.quiet, s.more)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </section>
  );
}

/** The language offer: for each language, the share of readers shown it who switched. */
function OfferCard({ offers }: { offers: Offer[] | undefined }) {
  const shown = offers?.reduce((a, o) => a + o.shown, 0) ?? 0;
  return (
    <section {...stylex.props(part.card, s.card)}>
      <div {...stylex.props(s.head)}>
        <h2 {...stylex.props(s.h2)}>Language offer</h2>
        <span {...stylex.props(s.unit)}>{offers ? `${countText(shown)} shown` : ""}</span>
      </div>
      {offers?.length === 0 && <p {...stylex.props(s.empty)}>Not shown yet</p>}
      {!offers && <div aria-hidden {...stylex.props(s.skelRows)} />}
      {offers && offers.length > 0 && (
        <dl {...stylex.props(s.legend)}>
          {offers.map((o) => (
            <div key={o.key} {...stylex.props(s.leg)}>
              <dt {...stylex.props(s.legName)}>{o.label}</dt>
              <dd {...stylex.props(s.legVal)}>
                <span {...stylex.props(s.unit, s.nowrap)}>{countText(o.no)} closed</span>
                <span {...stylex.props(s.unit, s.nowrap)}>{pct(o.yes, o.shown)}% switched</span>
                <span {...stylex.props(s.n, s.nowrap)}>
                  {countText(o.yes)} of {countText(o.shown)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function DeviceCard({ device }: { device: Visits["device"] | undefined }) {
  const total = device ? device.phone + device.desktop : 0;
  const phone = device ? pct(device.phone, total) : 50;
  return (
    <section {...stylex.props(part.card, s.card)}>
      <div {...stylex.props(s.head)}>
        <h2 {...stylex.props(s.h2)}>Devices</h2>
        <span {...stylex.props(s.unit)}>{device ? `${countText(total)} visits` : ""}</span>
      </div>
      <div aria-hidden {...stylex.props(s.split)}>
        <span {...stylex.props(s.phone)} style={{ width: `${phone}%` }} />
        <span {...stylex.props(s.desk)} />
      </div>
      <dl {...stylex.props(s.legend)}>
        {(["phone", "desktop"] as const).map((k) => (
          <div key={k} {...stylex.props(s.leg)}>
            <dt {...stylex.props(s.legName)}>
              <span aria-hidden {...stylex.props(s.key, k === "phone" ? s.keyPhone : s.keyDesk)} />
              {k === "phone" ? "Phone" : "Desktop"}
            </dt>
            <dd {...stylex.props(s.legVal)}>
              <span {...stylex.props(s.share)}>{device ? pct(device[k], total) : 0}%</span>
              <span {...stylex.props(s.n)}>{device ? countText(device[k]) : ""}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Breakdown({ data }: { data: Visits | undefined }) {
  const cf = data?.cloudflare;
  return (
    <div {...stylex.props(s.grid)}>
      <ListCard title="Pages" unit="views" rows={data?.pages} empty="No page views yet" />
      <ListCard title="Sources" unit="visits" rows={data?.sources} empty="No visits yet" />
      <ListCard title="Stories" unit="views" rows={data?.stories} empty="No story views yet" />
      <ListCard title="Businesses" unit="views" rows={data?.businesses} empty="No business pages seen yet" />
      <DeviceCard device={data?.device} />
      <ListCard title="Languages" unit="visits" rows={data && (data.langs ?? [])} empty="No visits yet" />
      <OfferCard offers={data && (data.offers ?? [])} />
      <Reading rows={data?.reading} />
      <p {...stylex.props(s.foot)}>
        Bots and our own visits are left out.
        {cf ? ` Cloudflare Web Analytics: ${countText(cf.visits)} visits, ${countText(cf.views)} page loads.` : ""}
      </p>
    </div>
  );
}

const s = stylex.create({
  grid: {
    display: "grid",
    gridTemplateColumns: { default: "1fr 1fr", [media.phone]: "1fr" },
    gap: { default: space.s4, [media.phone]: space.s3 },
    alignItems: "start",
  },
  card: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    padding: { default: space.s4, [media.phone]: space.s3 },
  },
  head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.s2 },
  h2: { margin: 0, fontSize: t.md, fontWeight: t.w600, color: color.fg },
  unit: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  list: { listStyle: "none", margin: 0, padding: 0, marginInline: "-10px" },
  li: { display: "block" },
  row: { gap: space.s3, color: color.fg },
  plain: { cursor: "default" },
  name: { flex: 1, minWidth: 0, display: "grid", gap: "5px" },
  text: {
    fontSize: t.md,
    lineHeight: t.lhTight,
    overflow: "hidden",
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
  },
  track: { display: "block", height: "2px", borderRadius: shape.round },
  fill: {
    display: "block",
    height: "100%",
    borderRadius: shape.round,
    backgroundColor: color.fg3,
    opacity: 0.6,
    transitionProperty: "width",
    transitionDuration: motion.glide,
    transitionTimingFunction: motion.easeOut,
  },
  share: { width: "3ch", textAlign: "end", fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  n: { minWidth: "4.5ch", textAlign: "end", fontSize: t.md, fontWeight: t.w500, fontVariantNumeric: "tabular-nums" },
  empty: { margin: 0, fontSize: t.sm, color: color.fg3 },
  skelRows: { height: "160px", borderRadius: shape.radius, backgroundColor: color.raise, opacity: 0.6 },
  more: { alignSelf: "flex-start", marginInlineStart: "-14px" },
  split: { display: "flex", height: "10px", gap: "3px", marginBlock: space.s2 },
  phone: {
    display: "block",
    height: "100%",
    borderRadius: shape.round,
    backgroundColor: color.fg,
    transitionProperty: "width",
    transitionDuration: motion.glide,
  },
  desk: { display: "block", flex: 1, height: "100%", borderRadius: shape.round, backgroundColor: color.fg3 },
  legend: { margin: 0, display: "grid", gap: space.s1 },
  leg: { display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: "32px" },
  legName: { display: "flex", alignItems: "center", gap: space.s2, fontSize: t.md, color: color.fg },
  key: { width: "8px", height: "8px", flex: "none", borderRadius: shape.round },
  keyPhone: { backgroundColor: color.fg },
  keyDesk: { backgroundColor: color.fg3 },
  legVal: { margin: 0, display: "flex", gap: space.s3, alignItems: "baseline" },
  nowrap: { whiteSpace: "nowrap" },
  foot: { gridColumn: "1 / -1", margin: 0, fontSize: t.sm, color: color.fg3 },
});
