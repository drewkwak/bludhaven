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

/** Plain names for the sets local routes read, for "isn't published yet". */
const SET_NAME: Record<string, string> = {
  buildings: "building records (violations, complaints, sales and evictions by building)",
  landlords: "landlord networks",
  owners: "building owners",
  standouts: "standout patterns",
  rentstab: "rent-stabilized unit counts from tax bills",
  "housing-database-project-level": "City Planning's Housing Database",
  bikelanes: "bike lanes",
  collisions: "crash reports",
  intersections: "intersection crash counts",
  environment: "air quality",
  trees: "the street tree census",
  precincts: "precinct boundaries",
  acs: "the census (residents per place)",
  nypd: "NYPD complaints",
  rent: "rent estimates",
  dobbisjobs: "DOB building jobs",
  sales: "property sales",
  area: "parks and walkability",
  ehdp: "the Health Department's neighborhood indicators",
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
        label="Not published yet"
        kick="Ask · data not published"
        headline={
          <>
            Ask can answer this once {SET_NAME[ds] ?? ds} {SET_NAME[ds]?.endsWith("s") ? "are" : "is"} published here.
          </>
        }
        lede={
          <>
            The answer reads <code>{ds}</code>, which this copy of the site doesn't have yet. Rather than a map of
            something close to it, Ask says so.
          </>
        }
      />
    );
  }
  if (need === "unfound") {
    const typed = addressesIn(question, 1)[0] ?? namedBuilding(question) ?? "that address";
    return (
      <Answer
        label="Address not found"
        kick="Ask · address not found"
        headline={<>We couldn't find {typed} in the city's address points.</>}
        lede={BORO_WORD.test(question)
          ? "Check the number and the street spelling. Ask then answers the same question for that building."
          : "Check the number and the street, or add the borough (the same street name runs through several boroughs). Ask then answers the same question for that building."}
      >
        <DidYouMean typed={typed} question={question} ask={ask} />
        <Ask kind="building" question={question} ask={ask} />
      </Answer>
    );
  }
  if (need === "which") {
    // "near 100 Broadway" with no suffix is the address too (QA-200).
    const typed = addressesIn(question, 1)[0] ?? addressAt(question) ?? "That address";
    return (
      <Answer
        label="Which borough?"
        kick="Ask · which borough"
        headline={<>Which {typed}?</>}
        lede={<>There is a {typed} in more than one borough. Pick one and Ask answers the same question for it.</>}
      >
        <DidYouMean typed={typed} question={question} ask={ask} exact />
      </Answer>
    );
  }
  if (need === "building") {
    return (
      <Answer
        label="Which building?"
        kick="Ask · needs a building"
        headline="Which building?"
        lede="This question is about one building. Type its street address (building names aren't in the city's address points) and Ask answers for that building, or open a building from the map and ask again."
      >
        <Ask kind="building" question={question} ask={ask} />
      </Answer>
    );
  }
  const near = NEAR.test(question);
  return (
    <Answer
      label="Which neighborhood?"
      kick="Ask · needs a place"
      headline="Which neighborhood?"
      lede={near
        ? "Use your location (it stays in your browser) and Ask answers for the neighborhood you're in, or pick a neighborhood."
        : "This question is about a place, and none is selected. Pick a neighborhood and Ask answers for it."}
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
    if (!navigator.geolocation || !places) return setNote("Location is off. Pick a neighborhood below.");
    setNote("Finding where you are…");
    navigator.geolocation.getCurrentPosition((pos) => {
      const { longitude: x, latitude: y } = pos.coords;
      let best: [string, number] | undefined;
      for (const [id, p] of Object.entries(places.nta)) {
        if (!isResidentialNta(id)) continue;
        const d = (p[2] - x) ** 2 * 0.58 + (p[3] - y) ** 2;
        if (!best || d < best[1]) best = [id, d];
      }
      if (!best || best[1] > 0.002) return setNote("You're outside New York City. Pick a neighborhood below.");
      setNote(null);
      ask(withPlace(question, places.nta[best[0]]![0]));
    }, () => setNote("Location is off. Pick a neighborhood below."), { maximumAge: 600_000, timeout: 8000 });
  };
  return (
    <div {...stylex.props(s.mean)}>
      <button type="button" onClick={go} {...stylex.props(a.chip)}>Use my location</button>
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
    fetch(`/api/v1/search?v=2&${exact ? "" : "fuzzy=1&"}q=${encodeURIComponent(`${typed} ${boro}`.trim())}`, { signal: ctl.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ data?: H[] }>) : { data: [] }))
      .then((j: { data?: H[] }) => setHits([...new Set(pick(j.data ?? []).map((h) => h.label))].slice(0, exact ? 5 : 4)))
      .catch(() => {});
    return () => ctl.abort();
  }, [typed, question, exact]);
  if (!hits.length) return null;
  return (
    <div role="group" aria-label={exact ? "Which one" : "Did you mean"} {...stylex.props(s.mean)}>
      <span {...stylex.props(s.label)}>{exact ? "Which one" : "Did you mean"}</span>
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
  const label = kind === "building" ? "Address" : "Neighborhood";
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
        Ask
      </button>
    </form>
  );
}

const s = stylex.create({
  mean: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.s2, marginTop: space.s1 },
  form: { display: "flex", alignItems: "flex-end", gap: space.s2, marginTop: space.s1 },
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
