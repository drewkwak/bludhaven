# 0040. Typed questions go to Ask, which picks among the built-in answers

Status: Accepted. `ASK_PICK` is on in PR previews and staging, after the questions in
`apps/web/evals/ask/fits.ts` and its held-out list passed on a preview (apart from sets missing from
the test data). Production follows when it is switched on there.
Date: 2026-12-02

## Context

The search box answered most questions with built-in answers found by their words, before Ask ran
(features/search/route, lib/askLocal). A word shared with another subject decided the answer:
"which year had the most no-heat complaints?" names heat and most, so it opened the ranking of
neighborhoods by the Heat Vulnerability Index, which is about summer heat, ranks places rather than
years, and counts no complaints. Each such miss was patched with more words, and the next wording
missed again.

## Decision

The box sends anything typed as a question to Ask. Addresses, places, names and plain searches
("rats in Bushwick") stay with the search, as before.

- **Built-in answers are offered, not shown.** The search and the answer panel still find their
  built-in answers by the question's words. Each is described in plain words (lib/askFits:
  "Ranks neighborhoods by the Heat Vulnerability Index, latest year") and sent with the question
  (`AskRequest.fits`, at most four).
- **Ask picks.** One decision-model call (ask/decide `pickFit`) chooses the built-in answer that is
  about what the question asks and answers it the way it asks (a place, a ranking, a time, a
  comparison), or none. The page shows the chosen one as before (`AskAnswer.fit`). With none, the
  same request goes on to Ask's own answer: an analysis recipe (ADR 0039), a written view, or a
  plain "we don't have that".
- **Picks don't use up the daily limit.** A pick is one short call. It is booked as spend so the
  month cap stays exact, but never counted against the per-session or per-network written-answer
  limits; it has its own, higher daily limit per network.
- **When Ask can't run** (a limit, an outage), the page shows a built-in answer only if a quick
  word check finds it fits (lib/askFit: a ranking of places never answers "which year"; an index
  never answers a question that counts complaints), and otherwise says so.
- **One box, no switch.** A visible Search/Ask switch shipped first and was removed (2026-12-03):
  routing stays automatic, and ⌘↵ sends any text to Ask. A question the search can only answer with
  a note ("Which place?") goes to Ask too, so a question never ends on a note.
- "Which year had the most …" is answered by the change recipe, which now returns every year it
  holds (four 12-month windows) and leads with the peak year when the question asks when.

## Consequences

- A question that a built-in answer fits takes one short call longer, about a second.
- The golden search list still grades what the search itself finds; the fits list grades what a
  question ends up showing, through a deployment.
- Built-in answers no longer need word patches to stay off questions they don't answer.
