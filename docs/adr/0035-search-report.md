# 0035. What people search for, counted by what it turned into

Status: Proposed
Date: 2026-11-30

Amends 0017.

## Context

Most people type their own address. A list of what was typed would be a list of where visitors
live, so the question log's redacted text is not enough to show what people search for. The
report also needs to tell many visitors from one visitor searching many times, and typed searches
answered in the browser carry no session (Ask's cookie is set only once Ask is used).

## Decision

1. **Each typed search records what it turned into**, as `kind:name` in a new question-log column,
   `resolved` (C12, appended): a neighborhood, ZIP or borough by its public name; a building by the
   neighborhood it is in, never the building or its address; a landmark or business by its public
   name; a kind of business; a study; a measure; a street corner by its borough; or `none`.
2. **House numbers are stripped from stored text.** On top of 0017's redaction, a number in front
   of a word ("12 Smith", "12-34 Main") is removed unless the word says what the number counts
   ("2 bedroom", "311 complaints"). A search that found nothing keeps only these stripped words,
   so the report shows what is missing without an address.
3. **A daily visitor hash for typed searches.** Without Ask's session, the server hashes the
   connection's IP address and browser with the UTC date and the `ANALYTICS_SALT` secret. The IP
   address and browser are never stored; the hash changes every day; without the salt nothing is
   hashed and the row has no visitor.
4. **Five visitors or it isn't shown.** The report lists a searched item, a question or an
   unanswered cluster only when at least five different visitors produced it in the period, and
   says how many fell below. Rows without a visitor never count toward the five.

## Consequences

- The report answers "what do people search for" in categories (neighborhoods, buildings by area,
  landmarks, businesses, topics) without keeping where any visitor lives.
- With little traffic the lists are short; that is the threshold working.
- Setting `ANALYTICS_SALT` (a repository secret, any long random text) is required for visitor counts
  on typed searches.
