// The questions the app answers from its own data, with no model call: each a shape with a place
// to fill and the words that point to it. Ask's model is told these shapes, so it can rephrase a
// messy question into one, and when Ask can't plan a view the closest shape is answered instead of a
// dead end ("is my area sketchy at night" → "is Bushwick safe"). test/ask-shapes checks that every
// shape is answered locally. Pure, and shared by the browser and the Ask Worker.

export interface Shape {
  /** The question, with {place} where a neighborhood or borough goes. */
  ask: string;
  /** Words that point to this shape. */
  words: RegExp;
}

/** A place's shapes, most asked first. */
export const PLACE_SHAPES: readonly Shape[] = [
  {
    ask: "is {place} safe",
    words:
      /\b(safe\w*|crime\w*|criminal|danger\w*|sketchy|shoot\w*|gun\w*|murder\w*|robb\w*|violen\w*|assault\w*|stab\w*|mugg\w*|police)\b/i,
  },
  {
    ask: "is {place} expensive",
    words: /\b(rents?|renting|expensive|pricey|cost\w*|price\w*|afford\w*|cheap\w*|apartments?|lease)\b/i,
  },
  {
    ask: "how noisy is {place} at night",
    words: /\b(nois\w*|loud\w*|quiet\w*|sleep\w*|part(y|ies)|music|bars?|nightlife)\b/i,
  },
  {
    ask: "are there rats in {place}",
    words: /\b(rats?|rodents?|mice|mouse|pests?|vermin|roach\w*|dirty|clean\w*|trash|garbage)\b/i,
  },
  { ask: "when's the cheapest time to rent in {place}", words: /\b(when|month\w*|season\w*|summer|winter)\b/i },
  {
    ask: "cheapest neighborhoods near {place} with low crime",
    words: /\b(move|moving|live|living|where should|look(ing)? for)\b/i,
  },
  {
    ask: "what's unusual about {place}",
    words: /\b(unusual|weird\w*|strange|special|unique|stand(s)? out|interesting|like|vibe|about|know)\b/i,
  },
];

/** Shapes about the whole city, for a question with no place in it. */
export const CITY_SHAPES: readonly Shape[] = [
  { ask: "safest neighborhoods for families", words: /\b(safe\w*|crime\w*|danger\w*|famil\w*|kids?|children)\b/i },
  {
    ask: "cheapest neighborhoods near Midtown with low crime",
    words: /\b(cheap\w*|afford\w*|rents?|budget|move|moving|live|living|apartments?)\b/i,
  },
  { ask: "which neighborhoods are gentrifying", words: /\b(gentrif\w*|chang\w*|up and coming|hip|trendy|new)\b/i },
  { ask: "worst landlords in NYC", words: /\b(landlords?|owners?|violations?|management|super)\b/i },
];

const fill = (s: Shape, place: string) => s.ask.replace("{place}", place);

/**
 * The closest question the app answers from its data: the first shape whose words the question
 * uses, filled with the place when there is one. Undefined when nothing points anywhere, so a
 * question about something else entirely isn't answered as if it were about crime.
 */
export function closestShape(q: string, place?: string): string | undefined {
  const shapes = place ? PLACE_SHAPES : CITY_SHAPES;
  // The city's own name is not a topic: "the mayor of new york" is not about what's new (QA-173).
  const words = q.replace(
    /\b(new york( city)?|nyc|the city|brooklyn|manhattan|queens|the bronx|bronx|staten island)\b/gi,
    " ",
  );
  const hit = shapes.find((s) => s.words.test(words));
  return hit ? fill(hit, place ?? "") : undefined;
}

/** The shapes in words, for the model's prompt. */
export const shapesForPrompt = () =>
  [...PLACE_SHAPES.map((s) => fill(s, "<place>")), ...CITY_SHAPES.map((s) => s.ask)].join("; ");

/** Whether a question is one of the shapes, filled in. */
export function isShape(q: string): boolean {
  const t = q.trim().toLowerCase();
  return [...PLACE_SHAPES, ...CITY_SHAPES].some((s) => {
    const [pre, post = ""] = s.ask.toLowerCase().split("{place}");
    return s.ask.includes("{place}")
      ? t.startsWith(pre!) && t.endsWith(post) && t.length > pre!.length + post.length
      : t === s.ask.toLowerCase();
  });
}
