# 0036: Comparisons carry every part of a named neighborhood

## Context
The city splits many neighborhoods into several NTAs: Astoria into four, Harlem into two. A view's
selection and a compare query used to hold at most four places, so "Astoria vs Harlem" had to keep only
the first part of each. The panel summed the parts from the question's words, but the map, the
"Where" chip and the map's framing showed just those first parts.

## Decision
`MAX_SEL` (C7 `search.ts`) is 8, and the compare operation takes 2 to 9 entities (C11 `query.ts`).
A comparison of neighborhoods by name selects every NTA of each name while they fit. Picking places
by hand on the map still stops at four, which is a choice of the UI, not of the contract.

## Consequences
Old links still read, since four fits under eight. Older code reading a newer link keeps the first
four places, which is what it showed before. Views that list one column per selected place group the
parts of one name into one column (lib/placeNames groupPlaces).
