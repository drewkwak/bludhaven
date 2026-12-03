// What Ask says when it can't answer yet, instead of opening a loosely related citywide map: the
// building or place a question is about ("this building", "my neighborhood") when none is on screen,
// or a dataset that isn't published. A building or place typed here
// re-asks the same question about it.
import { useEffect, useId, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { color } from "@bludhaven/ui/tokens/color.stylex";
import { space } from "@bludhaven/ui/tokens/space.stylex";
import { type as t } from "@bludhaven/ui/tokens/type.stylex";
import type { Need } from "../../lib/askLocal";
import { addressesIn, withAddress, withPlace } from "../../lib/askLocal";
import { addressAt, namedBuilding } from "../../lib/addresses";
import { boroughsOfAddress } from "../../lib/building";
import type { Places } from "../../lib/data";
import { isResidentialNta } from "../../lib/rates";
import { Answer, s as a } from "./Answer";
import { m as msg } from "../../paraglide/messages.js";

/** Plain names for the sets local routes read, for "isn't published yet". */
const SET_NAME: Record<string, () => string> = {
  buildings: msg.pl2_np_set_buildings,
  landlords: msg.pl2_np_set_landlords,
  owners: msg.pl2_np_set_owners,
  standouts: msg.pl2_np_set_standouts,
  rentstab: msg.pl2_np_set_rentstab,
  "housing-database-project-level": msg.pl2_np_set_hdb,
  bikelanes: msg.pl2_np_set_bikelanes,
  collisions: msg.pl2_np_set_collisions,
  intersections: msg.pl2_np_set_intersections,
  environment: msg.pl2_np_set_environment,
  trees: msg.pl2_np_set_trees,
  precincts: msg.pl2_np_set_precincts,
  acs: msg.pl2_np_set_acs,
  nypd: msg.pl2_np_set_nypd,
  rent: msg.pl2_np_set_rent,
  dobbisjobs: msg.pl2_np_set_dobbisjobs,
  sales: msg.pl2_np_set_sales,
  area: msg.pl2_np_set_area,
  ehdp: msg.pl2_np_set_ehdp,
};

export function NeedPanel({
  need,
  q,
  places,
  ask,
}: {
  need: Need;
  q?: string;
  places: Places | undefined;
  ask: (q: string) => void;
}) {
  const question = q ?? "";
  if (need.startsWith("missing-")) {
    const ds = need.slice("missing-".length);
    return (
      <Answer
        label={msg.pl2_np_missing_label()}
        kick={msg.pl2_np_missing_kick()}
        headline={msg.pl2_np_missing({ set: SET_NAME[ds]?.() ?? ds })}
      />
    );
  }
  if (need === "unfound") {
    const found = addressesIn(question, 1)[0] ?? namedBuilding(question);
    const typed = found ?? "that address";
    return (
      <Answer
        label={msg.pl2_np_unfound_label()}
        kick={msg.pl2_np_unfound_kick()}
        headline={msg.pl2_np_unfound({ typed: found ?? msg.pl2_np_that_address() })}
        lede={BORO_WORD.test(question)
          ? msg.pl2_np_check_street()
          : msg.pl2_np_check_boro()}
      >
        <DidYouMean typed={typed} question={question} ask={ask} />
        <Ask kind="building" question={question} ask={ask} />
      </Answer>
    );
  }
  if (need === "which") {
    // "near 100 Broadway" with no suffix is the address too (QA-200).
    const found = addressesIn(question, 1)[0] ?? addressAt(question);
    const typed = found ?? "That address";
    return (
      <Answer
        label={msg.pl2_np_which_label()}
        kick={msg.pl2_np_which_kick()}
        headline={msg.pl2_np_which({ typed: found ?? msg.pl2_np_which_that() })}
        lede={msg.pl2_np_which_lede()}
      >
        <DidYouMean typed={typed} question={question} ask={ask} exact />
      </Answer>
    );
  }
  if (need === "building") {
    return (
      <Answer
        label={msg.pl2_np_building()}
        kick={msg.pl2_np_building_kick()}
        headline={msg.pl2_np_building()}
        lede={msg.pl2_np_building_lede()}
      >
        <Ask kind="building" question={question} ask={ask} />
      </Answer>
    );
  }
  const near = NEAR.test(question);
  return (
    <Answer
      label={msg.pl2_np_place()}
      kick={msg.pl2_np_place_kick()}
      headline={msg.pl2_np_place()}
      lede={near
        ? msg.pl2_np_near_lede()
        : msg.pl2_np_pick()}
    >
      {near ? <NearMe question={question} places={places} ask={ask} /> : null}
      <Ask kind="place" question={question} ask={ask} places={places} />
    </Answer>
  );
}

/** "near me", "nearby", "around here" (QA-87). */
const NEAR = /\b(near( me| here| us)?|nearby|around (me|here|us)|close by)\b/i;

/** Your location to the nearest neighborhood centre, worked out in the browser; the question is asked again for it. */
function NearMe({ question, places, ask }: { question: string; places: Places | undefined; ask: (q: string) => void }) {
  const [note, setNote] = useState<string | null>(null);
  const go = () => {
    if (!navigator.geolocation || !places) return setNote(msg.pl2_np_loc_off());
    setNote(msg.pl2_np_finding());
    navigator.geolocation.getCurrentPosition((pos) => {
      const { longitude: x, latitude: y } = pos.coords;
      let best: [string, number] | undefined;
      for (const [id, p] of Object.entries(places.nta)) {
        if (!isResidentialNta(id)) continue;
        const d = (p[2] - x) ** 2 * 0.58 + (p[3] - y) ** 2;
        if (!best || d < best[1]) best = [id, d];
      }
      if (!best || best[1] > 0.002) return setNote(msg.pl2_np_outside());
      setNote(null);
      ask(withPlace(question, places.nta[best[0]]![0]));
    }, () => setNote(msg.pl2_np_loc_off()), { maximumAge: 600_000, timeout: 8000 });
  };
  return (
    <div {...stylex.props(s.mean)}>
      <button type="button" onClick={go} {...stylex.props(a.chip)}>{msg.pl2_np_use_loc()}</button>
      {note ? <span {...stylex.props(s.label)}>{note}</span> : null}
    </div>
  );
}

const BORO_WORD = /\b(bklyn|brooklyn|bk|bronx|bx|manhattan|queens|qns|staten island)\b/i;

/**
 * "Did you mean": the address index's forgiving match for what was typed (house number exact, the
 * street by its first letters, "bklyn" read as Brooklyn). Each one re-asks the question about it;
 * none is ever answered as if it were the address typed.
 */
/** The question with the typed address replaced by the match, and the borough word that followed it dropped (the match names its borough). */
const swapAddress = (question: string, typed: string, label: string) => {
  const i = question.indexOf(typed);
  const after = question.slice(i + typed.length).replace(new RegExp(`^[\\s,]*(${BORO_WORD.source})\\b`, "i"), "");
  return question.slice(0, i) + label + after;
};

function DidYouMean({ typed, question, ask, exact }: { typed: string; question: string; ask: (q: string) => void; exact?: boolean }) {
  const [hits, setHits] = useState<string[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    // Which borough: each borough's copy, from our index and the city's geocoder (QA-85), never a guess.
    if (exact) {
      boroughsOfAddress(typed, ctl.signal).then((b) => setHits(b.slice(0, 5)), () => {});
      return () => ctl.abort();
    }
    const boro = BORO_WORD.exec(question)?.[0] ?? "";
    // exact: the same number and street in each borough that has it (one per borough), not a guess.
    type H = { label: string; house: string; street: string; boro: number };
    const pick = (d: H[]) => (exact ? d.filter((h, i) => h.house === d[0]!.house && h.street === d[0]!.street && d.findIndex((x) => x.boro === h.boro) === i) : d);
    fetch(`/api/v1/search?v=3&${exact ? "" : "fuzzy=1&"}q=${encodeURIComponent(`${typed} ${boro}`.trim())}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: H[] }>) : { data: [] }))
      .then((j: { data?: H[] }) => setHits([...new Set(pick(j.data ?? []).map((h) => h.label))].slice(0, exact ? 5 : 4)))
      .catch(() => {});
    return () => ctl.abort();
  }, [typed, question, exact]);
  if (!hits.length) return null;
  return (
    <div role="group" aria-label={exact ? msg.pl2_np_which_one() : msg.pl2_np_did_you_mean()} {...stylex.props(s.mean)}>
      <span {...stylex.props(s.meanLabel)}>{exact ? msg.pl2_np_which_one() : msg.pl2_np_did_you_mean()}</span>
      {hits.map((h) => (
        <button key={h} type="button" onClick={() => ask(question.includes(typed) ? swapAddress(question, typed, h) : withAddress(question, h))} {...stylex.props(a.chip)}>
          {h}
        </button>
      ))}
    </div>
  );
}

function Ask({
  kind,
  question,
  ask,
  places,
}: {
  kind: "building" | "place";
  question: string;
  ask: (q: string) => void;
  places?: Places;
}) {
  const [v, setV] = useState("");
  const list = useId();
  const names =
    kind === "place" && places
      ? Object.entries(places.nta)
          .filter(([id]) => isResidentialNta(id))
          .map(([, p]) => p[0])
          .sort()
      : [];
  const label = kind === "building" ? msg.pl2_np_address() : msg.pl2_np_neighborhood();
  return (
    <form
      {...stylex.props(s.form)}
      onSubmit={(e) => {
        e.preventDefault();
        const x = v.trim();
        if (!x) return;
        ask(kind === "building" ? withAddress(question, x) : withPlace(question, x));
      }}
    >
      <label {...stylex.props(s.label)}>
        <span>{label}</span>
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          list={names.length ? list : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={kind === "building" ? "350 5th Ave, Manhattan" : "Bushwick"}
          {...stylex.props(s.input)}
        />
      </label>
      {names.length ? (
        <datalist id={list}>
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      ) : null}
      <button type="submit" {...stylex.props(a.chip)}>
        {msg.pl2_np_ask()}
      </button>
    </form>
  );
}

const s = stylex.create({
  mean: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2, marginTop: space.s1 },
  form: { display: "flex", alignItems: "flex-end", gap: space.s2, marginTop: space.s1 },
  meanLabel: { fontSize: t.sm, color: color.fg3, whiteSpace: "nowrap" },
  label: {
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
    flex: 1,
    minWidth: 0,
    fontSize: t.sm,
    color: color.fg3,
  },
  input: {
    borderWidth: 0,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderBottomColor: color.rule2,
    backgroundColor: "transparent",
    color: color.fg,
    fontSize: t.md,
    paddingBlock: space.s1,
    outline: { default: "none", ":focus-visible": `1px solid ${color.fg2}` },
  },
});
