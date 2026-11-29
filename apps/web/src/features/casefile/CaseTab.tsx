// The Casefile's Case and Saved tabs: every step of the current investigation, each one click to
// restore, with what Ask did for it; and cases saved in this browser.
import * as stylex from "@stylexjs/stylex";
import { useState } from "react";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { layout } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import { restoreSearch } from "@bludhaven/schema";
import {
  clearCase,
  deleteSaved,
  openSaved,
  removeStep,
  saveCase,
  setPresent,
  useCase,
  type CaseStep,
} from "../../lib/casefile";
import type { Nav } from "../shell/Workspace";

const MODEL: Record<string, string> = {
  "@cf/cloudflare/clef-flash": "Clef-flash",
  "meta/muse-ember-1.0": "Muse Ember",
};
const time = (at: number) =>
  new Date(at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

export function CaseTab({
  nav,
  current,
}: {
  nav: Nav;
  current: Record<string, string | number>;
}) {
  const { steps } = useCase();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const cur = JSON.stringify(current);
  const go = (st: CaseStep) =>
    nav({ ...restoreSearch(st.search) }, { push: true });
  if (!steps.length)
    return (
      <p {...stylex.props(s.empty)}>
        Each question, chip change and Around pick becomes a step here. Click a
        step to go back to it; save the case to keep it.
      </p>
    );
  return (
    <div>
      <ol {...stylex.props(s.list)} aria-label="Steps of this case">
        {steps.map((st, i) => {
          const on = JSON.stringify(st.search) === cur;
          return (
            <li key={st.at} {...stylex.props(s.step, on && s.stepOn)}>
              <span {...stylex.props(s.n)}>{i + 1}</span>
              <button
                type="button"
                onClick={() => go(st)}
                {...stylex.props(s.go)}
              >
                {st.q ? <span {...stylex.props(s.q)}>{st.q}</span> : null}
                <span {...stylex.props(s.label)}>{st.label}</span>
              </button>
              <button
                type="button"
                aria-label={`Remove step ${i + 1}`}
                onClick={() => removeStep(i)}
                {...stylex.props(s.x)}
              >
                ×
              </button>
              <button
                type="button"
                aria-expanded={open === i}
                onClick={() => setOpen(open === i ? null : i)}
                {...stylex.props(s.more)}
              >
                {st.via === "ask"
                  ? "Ask"
                  : st.via === "typed"
                    ? "Typed"
                    : "Menu"}{" "}
                · {time(st.at)}
              </button>
              {open === i ? (
                <div {...stylex.props(s.detail)}>
                  {st.ask ? (
                    <p {...stylex.props(s.p)}>
                      Read by{" "}
                      {st.ask.models.map((m) => MODEL[m] ?? m).join(", ") ||
                        "no model"}
                      .
                    </p>
                  ) : null}
                  <code {...stylex.props(s.code)}>
                    {new URLSearchParams(
                      Object.entries(st.search)
                        .filter(([k]) => !["z", "q"].includes(k))
                        .map(([k, v]) => [k, String(v)]),
                    ).toString() || "the default view"}
                  </code>
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <div {...stylex.props(s.actions)}>
        {naming ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                saveCase(name.trim());
                setNaming(false);
                setName("");
              }
            }}
            {...stylex.props(s.form)}
          >
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name this case"
              aria-label="Case name"
              {...stylex.props(s.input)}
            />
            <button type="submit" {...stylex.props(s.btn)}>
              Save
            </button>
          </form>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setNaming(true)}
              {...stylex.props(s.btn)}
            >
              Save case
            </button>
            {steps.length > 1 ? (
              <button
                type="button"
                onClick={() => setPresent(0)}
                {...stylex.props(s.btn)}
              >
                Present
              </button>
            ) : null}
            <button
              type="button"
              onClick={clearCase}
              {...stylex.props(s.btn, s.quiet)}
            >
              Start over
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function SavedTab({ nav }: { nav: Nav }) {
  const { saved } = useCase();
  if (!saved.length)
    return (
      <p {...stylex.props(s.empty)}>
        Saved cases stay in this browser. Save one from the Case tab.
      </p>
    );
  return (
    <ul {...stylex.props(s.list)}>
      {saved.map((c) => (
        <li key={c.id} {...stylex.props(s.step)}>
          <span {...stylex.props(s.n)} />
          <button
            type="button"
            {...stylex.props(s.go)}
            onClick={() => {
              openSaved(c);
              const last = c.steps[c.steps.length - 1];
              if (last) nav({ ...restoreSearch(last.search) }, { push: true });
            }}
          >
            <span {...stylex.props(s.q)}>{c.name}</span>
            <span {...stylex.props(s.label)}>
              {c.steps.length} steps ·{" "}
              {new Date(c.at).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
              })}
            </span>
          </button>
          <button
            type="button"
            aria-label={`Delete ${c.name}`}
            onClick={() => deleteSaved(c.id)}
            {...stylex.props(s.x)}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

const s = stylex.create({
  empty: {
    margin: 0,
    padding: "14px 16px",
    fontSize: t.sm,
    lineHeight: 1.45,
    color: color.fg3,
  },
  list: { listStyle: "none", margin: 0, padding: "6px 0" },
  step: {
    display: "grid",
    gridTemplateColumns: "22px minmax(0,1fr) 20px",
    columnGap: "6px",
    paddingInline: "12px 8px",
    paddingBlock: "6px",
    borderLeft: "2px solid transparent",
    backgroundColor: { default: "transparent", ":hover": color.raise },
  },
  stepOn: { borderLeftColor: color.ice },
  n: {
    fontSize: t.sm,
    color: color.fg3,
    fontVariantNumeric: "tabular-nums",
    paddingTop: "1px",
  },
  go: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    textAlign: "left",
    display: "grid",
    gap: "1px",
    cursor: "pointer",
    minWidth: 0,
    outline: { default: null, ":focus-visible": `1px solid ${color.ice}` },
  },
  q: { fontSize: t.md, color: color.fg },
  label: {
    fontSize: t.sm,
    color: color.fg2,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  x: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    height: "20px",
    color: { default: color.fg3, ":hover": color.fg },
    cursor: "pointer",
  },
  more: {
    gridColumn: 2,
    justifySelf: "start",
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    fontSize: t.xs,
    color: { default: color.fg3, ":hover": color.fg2 },
    cursor: "pointer",
  },
  detail: {
    gridColumn: "2 / 4",
    display: "grid",
    gap: "4px",
    paddingTop: "4px",
  },
  p: { margin: 0, fontSize: t.sm, color: color.fg3 },
  code: { fontSize: t.xs, color: color.fg2, overflowWrap: "anywhere" },
  actions: {
    display: "flex",
    gap: "14px",
    paddingInline: "16px",
    paddingBlock: "10px",
    borderTop: `1px solid ${color.rule}`,
  },
  btn: {
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
    minHeight: layout.hit,
    fontSize: t.sm,
    color: { default: color.fg, ":hover": color.ice },
    cursor: "pointer",
  },
  quiet: { color: { default: color.fg3, ":hover": color.fg2 } },
  form: { display: "flex", gap: "10px", flex: 1 },
  input: {
    flex: 1,
    minWidth: 0,
    borderWidth: 0,
    borderBottom: `1px solid ${color.rule2}`,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.md,
    outline: "none",
  },
});
