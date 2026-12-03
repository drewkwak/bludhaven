# 0037: Languages: Paraglide messages, a URL per language, Spanish first

## Context
The app is English only. Spanish is next, Chinese will follow, and more may come. Most user-facing
text is in components and in sentence templates (verdicts, notes, search answers). The first-view
budgets (G15) are tight, and the phone vitals budgets leave little room for runtime work.

Measured Dec 2026 (one message in a production bundle, React external, gzip): Paraglide JS 3.2
3.9 KB, Lingui 6.12 3.1 KB, use-intl 4.15 11.9 KB, react-intl 12.2 15 KB, i18next 27 with
react-i18next 18.7 KB. Per call: Paraglide 20 ns, Lingui 0.56 µs, FormatJS 1.7 µs, i18next 2.7 µs.
Only Paraglide drops the messages a page does not call, so a page's cost grows with its own text
rather than with the whole catalog.

## Decision
- **Library.** Paraglide JS 3 (compiler only, a dev dependency). Messages live in
  `apps/web/messages/{locale}.json` (inlang message format); each compiles to a typed function in
  `apps/web/src/paraglide/` (generated, git-ignored; `bun install`, `bun run routes` and the Vite
  plugin all write it). Code calls `m.key({ … })`.
- **URLs.** English keeps the bare path (`/b/…`); every other language has its prefix
  (`/es/b/…`). Routes are written once: the router's `rewrite` strips and adds the prefix, and the
  server middleware scopes the language to the request. The language comes from the URL alone, with
  no cookie and no redirect by browser language, so a shared link opens in the language it names.
  A server function call (`/_serverFn/…`) has no language in its URL, so it answers in the language
  of the page that made it, read from its same-origin Referer (`lib/serverFnLocale.ts`). A server
  cache of text built for a page must key on the language too.
- **Indexing.** A language is indexable only when listed in `INDEXED` (`lib/i18n.ts`). Until then
  its pages are noindex and carry no hreflang links. Indexed languages link to each other with
  hreflang, and the canonical URL keeps the page's own language. Spanish joined after a whole-site
  pass in the e2e build and on staging found no page left in English (Dec 2026).
- **Formatting.** Numbers, money and dates go through `Intl` with `intlLocale()`, which uses New
  York conventions in every language (`es-US`: 1,234.5 and $1,234).
- **Tables keyed by locale.** Every per-language table is a `Record<Locale, …>`, so adding a
  language fails the type check until each table has its entry.

- **Every language in every download, on purpose.** Paraglide compiles each language into each
  message, so English pages also carry the Spanish text. Measured Dec 2026 with 1,314 messages: an
  English-only browser build with a lazily loaded Spanish module saved about 3 KB gzip across all
  chunks and added 1.5 KB to the home page's first view, so it was not adopted. Paraglide's own
  per-locale build cannot run here anyway (it must own Vite's `buildApp`, as TanStack Start does).
  Revisit if a language with a different script, such as Chinese, makes the shared text compress badly.

## Rules for every message (so Chinese and others can follow)
- One message per sentence or label, never pieces glued together: word order differs by language.
  Values go in as `{placeholders}`; the translation may move them.
- Plurals and counts use the message's variants (plural categories), never `count === 1 ? … : …`
  in code: Chinese has one form, Spanish two, others more. The fallback variant is always `*`,
  never `other`: Spanish puts a million in `many`, and an unmatched message prints its key.
- No text baked into images, and no layout that assumes English word length: Spanish runs about
  25% longer, Chinese much shorter.
- Long-form articles (the studies) stay out of messages. Each language keeps a whole copy of an
  article beside the English (`*.server.es.ts`), picked through a table typed by `Locale`, so a new
  language fails the type check until it has an entry or falls back to English on purpose. A test
  holds each copy to the English: the same shape, links and figures, and every number the English
  states. Unlisted drafts may stay English.
- Fonts: Latin languages use Inter (a second file for accented letters loads only when needed,
  `scripts/fonts/README.md`). Chinese uses the system fonts; never download a CJK web font.

## Spanish
Written for New Yorkers: neutral Latin American Spanish, as city agencies and tenant groups write
it, and as terse as the English labels. The reader is addressed as **tú**. Each translation is
checked by a reviewer who did not write it before it merges.

| English | Spanish |
| --- | --- |
| violation | infracción (people also search “violación”: add it as a search word, never as a label) |
| complaint (311) | queja (al 311); a service request is a solicitud de servicio |
| landlord / owner | dueño (propietario only in formal or legal labels; casero as a search word) |
| tenant | inquilino |
| rent | renta (never alquiler) |
| rent-stabilized | de renta estabilizada |
| eviction | desalojo |
| building | edificio |
| block (street) | cuadra |
| block (tax block, the B in BBL) | manzana (“distrito, manzana y lote”) |
| neighborhood | barrio |
| lot (tax lot) | lote |
| subway | metro |
| live (real-time data) | en tiempo real (not en vivo) |
| dataset | conjunto de datos in the catalog; bases de datos or datos in headings |
| the Bronx | el Bronx |
| borough | condado (“los cinco condados”); distrito is kept for community and historic districts |
| vacate order | orden de desocupación (never desalojo, which is an eviction) |

Place names, agency names and acronyms (HPD, DOB, 311, NYCHA) stay as they are. Dataset titles
written by hand (`packages/catalog/src/names.ts`) have their Spanish in `names.es.ts`; a dataset with
only its publisher's name keeps that name in every language, like an agency name.

## Consequences
English pages gain the Paraglide runtime (a few KB) and nothing else. Text not yet moved into
messages stays English on Spanish pages, which is why a language stays out of search results until
it is complete. The search reader, Ask and the golden search lists read English only; Spanish search
is separate work.
