// A deep-analysis report: several checked views that together answer one question. Each section's
// headline is filled from that view's own data (loaded when the report opens), one click shows it
// on the map, and "Open as case" turns the report into Casefile steps you can present.
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import {
  fillHeadline,
  restoreSearch,
  serializeSearch,
  type AskAnswer,
  type ViewSearch,
} from "@bludhaven/schema";
import type { Boot } from "../../lib/boot";
import { useAsync, type Places } from "../../lib/data";
import { valuesFor } from "../../lib/ask";
import { byKey, recordStep, setPresent, useCase } from "../../lib/casefile";
import type { Nav } from "../shell/Workspace";

type Report = NonNullable<AskAnswer["report"]>;

export function ReportView({
  report,
  how,
  boot,
  places,
  search,
  nav,
}: {
  report: Report;
  how: AskAnswer["how"];
  boot: Boot;
  places: Places | undefined;
  search: ViewSearch;
  nav: Nav;
}) {
  const values = useAsync(
    places
      ? () =>
          Promise.all(
            report.sections.map((x) =>
              valuesFor(boot, places, x.search).catch(() => ({})),
            ),
          )
      : null,
    [report, !!places],
  ).data;
  const cur = JSON.stringify(
    Object.entries(serializeSearch(search))
      .filter(([k]) => !["z", "pitch", "bearing", "rail"].includes(k))
      .sort(byKey),
  );
  const isCur = (x: Record<string, string | number>) =>
    JSON.stringify(Object.entries(x).sort(byKey)) === cur;
  const { steps } = useCase();
  const openCase = () => {
    const start = steps.length;
    for (const [i, x] of report.sections.entries())
      recordStep({
        label: x.title,
        q: `${report.title} (${i + 1}/${report.sections.length})`,
        via: "ask",
        search: x.search,
        ask: { route: how.route, models: how.models, cost: i ? 0 : how.cost },
      });
    // Land on the last section, which is the case's newest step, so landing adds no duplicate step.
    nav(
      {
        ...restoreSearch(report.sections[report.sections.length - 1]!.search),
        rail: true,
      },
      { push: true },
    );
    return start;
  };
  return (
    <div {...stylex.props(s.rep)}>
      <ol {...stylex.props(s.list)}>
        {report.sections.map((x, i) => (
          <li key={i} {...stylex.props(s.sec, isCur(x.search) && s.on)}>
            <button
              type="button"
              onClick={() =>
                nav({ ...restoreSearch(x.search) }, { push: true })
              }
              {...stylex.props(s.go)}
            >
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <span>
                <span {...stylex.props(s.title)}>{x.title}</span>
                <span {...stylex.props(s.h)}>
                  {values
                    ? fillHeadline(x.headline, values[i] ?? {})
                    : "Working out the numbers…"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div {...stylex.props(s.actions)}>
        <button type="button" onClick={openCase} {...stylex.props(s.btn)}>
          Open as case
        </button>
        <button
          type="button"
          onClick={() => setPresent(openCase())}
          {...stylex.props(s.btn)}
        >
          Present
        </button>
      </div>
    </div>
  );
}

const s = stylex.create({
  rep: { marginBottom: "8px" },
  list: { listStyle: "none", margin: "0 0 6px", padding: 0, display: "grid" },
  sec: {
    borderTop: `1px solid ${color.rule}`,
    borderLeft: "2px solid transparent",
  },
  on: { borderLeftColor: color.ice },
  go: {
    display: "grid",
    gridTemplateColumns: "20px minmax(0,1fr)",
    gap: "6px",
    width: "100%",
    borderWidth: 0,
    backgroundColor: "transparent",
    textAlign: "left",
    paddingBlock: "8px",
    paddingInline: "6px 0",
    cursor: "pointer",
    color: { default: color.fg2, ":hover": color.fg },
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  n: { fontSize: t.sm, color: color.fg3, fontVariantNumeric: "tabular-nums" },
  title: { display: "block", fontSize: t.sm, color: color.fg3 },
  h: {
    display: "block",
    fontSize: t.md,
    lineHeight: t.lhLede,
    color: color.fg,
  },
  actions: { display: "flex", gap: "14px" },
  btn: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    minHeight: layout.hit,
    fontSize: t.sm,
    color: { default: color.fg, ":hover": color.ice },
    cursor: "pointer",
  },
});
