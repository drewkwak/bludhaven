// The words that ask for a listed study (features/studies/cards): a question opens the study when it
// names the place and the topic. Used by the command line only.
import { STUDY_CARDS, type StudyCard } from "./cards";

const FLOOD = /\b(flood\w*|storm (surge|tide)s?|surge|hurricanes?|sandy|sea levels?|rising seas?|high tides?)\b/i;

const WORDS: Record<string, { place: RegExp; topic: RegExp }> = {
  "is-greenpoint-toxic": {
    place: /\b(greenpoint|11222|newtown creek|meeker (ave|avenue)? ?plume)\b/i,
    topic:
      /\b(toxic\w*|pollut\w*|contaminat\w*|superfund|landfill|oil spill|spill|brownfields?|chemicals?|hazard\w*|poison\w*|safe to live|groundwater|tap water|drinking water|water (quality|level)s?|air quality|cancer|vapou?rs?|plume|environment\w*|is it (safe|healthy))\b/i,
  },
  "greenpoint-flood": { place: /\b(greenpoint|11222)\b/i, topic: FLOOD },
};

/** "Is Greenpoint toxic?", "pollution in greenpoint": the study the question asks for. */
export const studyAsked = (q: string): StudyCard | undefined =>
  q.trim().length < 6
    ? undefined
    : STUDY_CARDS.find((c) => {
        const w = WORDS[c.slug];
        return !!w && w.place.test(q) && (w.topic.test(q) || /\bnewtown creek\b/i.test(q));
      });
