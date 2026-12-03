# 0038: Searches in other languages: a phrasebook in front of one reader

## Context
Pages have a URL per language (ADR 0037), but the search reader (lib/plan), the router
(features/search/route) and the golden search list are written in English words. A Spanish search
such as "¿Es seguro Bushwick?" reached the reader as unknown words and was said back in English.
Chinese will follow Spanish, so the answer cannot be Spanish-only code in the reader.

Options weighed:
- A second reader per language: every routing rule and lexicon line written twice, and the two
  drift apart.
- Translating the search with the Ask model: a network call on every search, slower, and the
  answers would no longer be checkable offline.
- A phrasebook per language that reads the search into the reader's words, then the same reader.

## Decision
Each language other than English has a phrasebook (lib/lang): an ordered list of patterns over the
normalized search (lower case, no accents or ¿ ¡), each with the reader's words for it, and a short
list writing the reader's phrases back in the language for the searches a note offers. Words no
pattern covers pass through as typed, so place names, addresses and English words still read.
The search box and follow-up box read through the page language's phrasebook; the URL holds the
reading, and the box and recents keep the words as typed (lib/typed).

Notes the search says back ("Couldn't read …", "Pier has no …", "Try …") are Paraglide messages;
the gaps Pier holds no data on have one message each (`search_gap_<id>`).

Each language has its own golden list (`evals/search/cases.<lang>.ts`) and floor, gated like the
English one. The English list is also graded read through each phrasebook, because people type
English on a page in another language too: a rule may not turn an English search worse.

## Consequences
A language joins with a phrasebook, its messages and its golden list; the reader and router do not
change. A phrasebook only covers the questions its list exercises, so a new kind of English
question needs its Spanish line and a case. Languages written without spaces match their patterns
without the padding Spanish uses.
