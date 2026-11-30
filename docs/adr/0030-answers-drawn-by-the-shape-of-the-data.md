# 0030. Answers drawn by the shape of the data

Status: accepted (2026-11-29; marks are chosen by data type, not by topic)

## Context

"Smoke shops in Bed-Stuy" showed a tract choropleth of tobacco licenses. That is a count of places
smeared over areas. The person wanted to see the shops. The fix is not a rule for smoke shops. When
the data is a list of places, the answer shows the places.

Three rules, in the order Ask applies them:

1. **The catalog is the only matcher.** The bar's parser takes a question only when it knows every
   word in it. Otherwise the question goes to Ask, whose model matches the subject against the
   catalog of what the app holds: datasets, their categories, and DCWP's license categories. When
   nothing fits, Ask says so. It never falls back to the place's rent.
2. **The display follows the data's shape.** A list of places draws as dots, each opening a card.
   An area total draws as shading. A single record answers as a card.
3. **Shading under dots is a toggle**, off by default.

## Decision

- The `businesses` set publishes a `kinds` folder: one file per DCWP license category, holding
  every business with a place on the map that holds that license (`KindRow`: id, name, address,
  point, active). The index lists the categories (`KindEntry`) with counts, and the Ask catalog
  lists them as the dcwp dataset's categories, so the model can name any of them, not only the
  dozen the dcwp cube keeps.
- A category's key is `kindSlug(label)`, the same key the dcwp cube gives it, so an answer about
  a cube category finds its dots.
- An answer about a dcwp category draws that category's businesses as dots within the place
  asked, with a card (name, address, license status, link to the business page). It also says
  plainly what the license list misses: for tobacco and vape, most smoke shops are unlicensed.

## Consequences

Additive: an optional `kinds` field on BusinessIndex and a new folder in the set, with no change
to existing shapes. Restaurants and the other point datasets can follow the same rule with their
own place files.
