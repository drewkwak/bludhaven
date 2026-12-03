# Changelog

What changed in the app, newest first. Data refreshes are recorded in each dataset's manifest
(`changes`) and rolled up with these entries into `pub/changelog.json` by `bun pipeline releases`.

Entries are dated in New York time. Each `##` heading is one batch of local commits.

## 2026-12-02 19:20 — Compare two neighborhoods from anywhere

- A neighborhood's page and its map panel have "Compare with another neighborhood": type the second place and the side-by-side answer opens.
- Typing "Williamsburg vs bu" in the search box completes the second place. The box under a comparison names every place it asks about.
- The other gaps under a comparison are only what changes living there (child care, crashes, evictions, housing cases, trees and the like), each as a rate per 1,000 homes, the figure its percentile ranks. Energy filings, sales and permits are gone.
- A comparison with rats notes that inspections follow complaints and the city's rat zones.
## 2026-12-02 19:20 — Documentation for contributors and self-hosters; licence fixes

- New `docs/architecture.md` and `docs/licences.md`; the README, `docs/self-hosting.md` (requirements,
  the pipeline, every environment variable, costs) and `docs/data-sources.md` (every source's terms)
  are rewritten.
- The Furman Center comparison line is no longer written into the published rent files, because its
  terms don't cover republishing. The Inter licence now ships beside the app's fonts.

## 2026-11-30 20:40 — Very large complexes fit the street map

- A complex as wide as Co-op City now fits the building page's street map from the first view, instead of cutting towers off on every side.

## 2026-11-30 19:55 — Building stage: view switches reset, campuses show whole

- Going from 3D to Sunlight (or back) resets the zoom and angle, so a close-up in one view no longer leaves the other showing a single wall.
- The street map fills every building on the lot, and a campus wider than the picture (a housing development of many towers) is drawn further out and centered on its buildings, not on one address in a courtyard.

## 2026-11-30 18:30 — Zoom and expand the building's map, 3D and sun views

- Plan, 3D and Sunlight all zoom: + and − buttons on the stage's left edge, the mouse wheel or a trackpad pinch, two fingers on a phone, and the + and − keys. Reset view undoes it.
- Expand fills the window with the stage; Close or Escape brings the page back.
- The 3D view starts closer on a small building.

## 2026-11-30 15:55 — The 3D view fills the stage with the building

- The camera now fits the lot's own buildings to most of the stage, instead of a fixed area of ground three times their size. A big complex like Stuyvesant Town is no longer a small cluster in an empty panel; a single tower and a brownstone keep their street around them.
- A complex much wider than it is tall is seen from higher up, so its layout reads instead of a wall of facades.

## 2026-11-30 15:40 — The 3D building stops turning on its own

- The building in the 3D view now turns slowly for about 15 seconds after it rises, then stops and draws only when you drag it, so a page left open doesn't keep a phone busy. While it turns, it redraws on every other frame, which looks the same at that speed.
## 2026-11-30 18:50 — A list's records on the map

- A list of records about a place ("failing restaurants in Bed-Stuy") now frames the place and draws only the listed records, one numbered dot each, instead of a citywide heat map. Pointing at a row lights its dot, picking a row takes the map to it, and pointing at or picking a dot lights its row. "Show all" lists every one. Murders and shootings in a place, and the most dangerous intersections, work the same way.

## 2026-11-30 18:10 — No ranking by race; a pass past Ask's daily limit

- A question that ranks neighborhoods by race ("which neighborhood has the fewest Black residents") gets a plain answer: we don't rank or label places by race, with a link to a named place's census mix.
- The site's owner and its testers can open a private link once to skip Ask's daily per-visitor limit in that browser. The monthly budget still applies.

## 2026-11-30 17:35 — Safety along a walk

- "Is it safe to walk from Grand Central to the Empire State Building at night" answers safety for the neighborhoods at either end, side by side when they differ, instead of opening a subway trip.

## 2026-11-30 17:20 — Census questions answered on the page; fewer wrong turns

- "Median income in Washington Heights" and "how many people live in Long Island City" open the place's census block (residents, households, share renting, median household income, with margins), instead of rent or a written answer.
- "Is Greenpoint cheaper than Williamsburg" opens the side by side, led by rent, with no written answer needed.
- "Rat complaints near Grand Central" is one measure (rats), so the landmark is kept.
- "Which neighborhoods in Staten Island have the most crime" lists neighborhoods, not census tracts.

## 2026-11-30 16:10 — Ask knows the census figures it holds; follow-ups show as typed

- A ranking asked "by race" or "by demographics" now shows each place's census mix (race and Hispanic origin, with margins) under its row, as context. Places are still ranked by the measure, never by race.
- Ask no longer says census figures are "not available" when the app has them.
- Ranked lists label their columns ("per 1,000 · all"), and their headlines read plainly ("Most noise requests per 1,000 residents in Corona").
- A follow-up shows exactly as typed. The question it is read as stays behind the scenes, and words like "in these tracts" or "there" keep the place asked about.
- "Bathroom near Grand Central" opens the public restrooms map there.
## 2026-11-30 16:45 — Compare reads straight for a first-timer

- The verdict's "too close to call" count now counts walks and flood maps the way the verdict does, so it no longer reads "22 too close to call" over "better on 2 of the 2".
- A home with no homes in it (an office tower) says so under the verdict.
- Walk lines read "9 min walk to the nearest large park, against 32 min from B".
- The straight-line distance sits under the map instead of over a pin's name.

## 2026-11-30 14:42 — Easier to tap, and Escape closes what you opened

- On a phone or tablet every button and link answers a tap anywhere in a thumb-sized box around it, even where it's drawn small (the sentence above the map, Hide, Flat and 3D, Follow).
- Escape closes the newest thing you opened and only that: a camera, station or curb card, the map key's explainer, the landlord card, or the details sheet pulled up on a phone.
- On a phone, a neighborhood's record types (housing court cases, crashes and the rest) line up in their rows again instead of running down the side one letter a line.
- Tabbing into the details sheet on a phone raises it, so what has focus is always on the screen.
- Screen readers hear each map layer switch by its name, then its line of detail.
## 2026-11-30 15:50 — Start a comparison from anywhere, and share it

- Building pages have "Compare with another home" and "Share" buttons on the first screen, under the address. The compare link used to sit near the bottom of the page.
- Address suggestions in search have a "Compare" button: it opens a comparison on that home with the box for the second one ready.
- A comparison with one home now shows the add box above the map, on a phone too, instead of below the whole first dossier.
- A comparison has a "Share" button (the phone's share sheet, or copy the link), and its link previews as a card naming both homes, each with its most telling record, and pins A and B on the map.
## 2026-11-30 15:55 — Adding measures on a phone

- On a phone, adding a second measure to an answer no longer lowers the sheet, so the next
  "+ Add a measure" is right there instead of behind Expand.

## 2026-11-30 15:30 — Place pages open faster on a first visit

- Every tract, neighborhood and ZIP page's data is now prepared during the nightly refresh, so the
  first visit to a place reads one small file instead of a dozen data files (about 2.9 MB).

## 2026-11-30 14:50 — A place named mid-sentence; numbered streets read right

- When Ask can't answer ("I'm meeting a friend at Grand Central tonight, is there a public bathroom nearby?"), the map still flies to the place named anywhere in the question, and offers questions about its neighborhood (QA-275).
- A landmark whose name contains a borough's ("Brooklyn Bridge") is read as the landmark, not the borough.
- Building names write numbered streets with their ordinal: "240 1st Avenue", not "240 1 Avenue".
- "Is Bushwick safer than Greenpoint" and "crime in A vs B" open the side by side on safety, not the rent comparison (QA-293).
- A side by side asked about safety leads with serious crime, then shootings, before pedestrian injuries.
- "Where exactly" after a side by side maps the measure across both places.
- "Last year" on a neighborhood verdict says which year is the latest, and a year, an hour or "is that normal" keeps the built-in answer.
## 2026-11-30 15:10 — Side-by-side measures: what a first-timer tripped on

- Escape from measures side by side goes back to the first measure in the same place (Bed-Stuy's
  bedbugs), not to the whole city. A second Escape leaves the place.
- A measure that matches the city reads "the same as the city", not "1.0× the city".
- The summary no longer says no pair turns up together when a pair is tagged "Maybe": it says how
  many maybe do.
- Units with bedbugs in a place no longer add "of 5,020 across all categories", which counted
  filings, not units.

## 2026-11-30 14:15 — "Bedbugs in Bed-Stuy" maps the bedbugs again

- Asking about bedbugs in a place showed the rent map with bedbug rings, because the map threw away the
  units-with-bedbugs layer while it loaded. It now maps the units with bedbugs.

## 2026-11-30 14:40 — Follow-ups compare, map and never dead-end

- "Compare to Greenpoint" after "is Bushwick safe", "is Bushwick safer than Greenpoint" and "rats in Astoria vs Bushwick" open the side by side, led by the measures asked about (QA-282).
- "Why" after a yes-or-no question asks why the answer is what it is, instead of "why is Bushwick safe" when it isn't.
- "Where exactly" after a neighborhood verdict maps that measure by census tract inside the place (QA-283).
- Asked "at night", the safety answer says crime counts cover all hours.
- When Ask is at its daily limit, a follow-up keeps the built-in answer on screen instead of a dead end.
- A rate far above the middle neighborhood but not in the top third is described by where it ranks, so the headline no longer says "not clearly worse" next to "2.6 times the typical rate" (QA-284).
## 2026-11-30 14:05 — A finger-sized "Sun by floor" link

- The "Sun by floor →" link under the winter sun line was a 19 px tall line of text. Its tap target is now about 43 px tall on phones, with no change to how it looks.

## 2026-11-30 13:50 — Astoria is Astoria; heat gets its comparison

- A neighborhood of several parts is headed by its own name ("Astoria", "3 parts"), not the first part's name and raw codes (QA-262).
- "Astoria" now covers Old Astoria-Hallets Point too, everywhere the name is read, so the rent view and the side-by-side view draw the same area.
- The heat answer for a building with no apartment buildings on the blocks next to it looks further along the street until it finds some to compare with, and always says its own rate per 100 homes (QA-232).
- A follow-up after a corner ("Broadway & Wall St") is about that corner, not a Queens neighborhood with Broadway in its name (QA-277).
## 2026-11-30 13:45 — Side-by-side measures: one format, fewer words

- The headline compares each measure with the city over the same three years as the maps, not every
  year since the data starts. Every figure uses one format ("0.8× the city", "7.7× the city").
- Each pair no longer repeats that showing up together isn't one causing the other; the summary
  says it once. The borough line stands on its own and no longer says "the same holds" under
  "No clear pattern".
- The map key gives each measure's unit (per 1,000 homes or residents).
- The Where and When chips are gone from the side-by-side view. The place and years are in the panel,
  and the second row was cut off under the header.
## 2026-11-30 13:30 — Side-by-side measures: Escape, Back, bedbugs and the key

- Escape closes the add-a-measure list and keeps the place. Escape away from a place with measures
  side by side goes back to the city map, not a half-drawn view. A side-by-side link with no place
  asks you to pick one.
- The browser's Back no longer adds a step to your case when it returns to a view already in it.
- Asking about bedbugs maps the units reported with bedbugs, labeled that way, instead of the yearly
  filings (most of which say "none").
- With measures side by side, the rent-only map keys are hidden.

## 2026-11-30 13:20 — A place named mid-question is the place asked about

- "Meeting a friend at Grand Central tonight, is there a public bathroom nearby?" reads Grand Central as the place instead of asking "which neighborhood?" (QA-275).
- A limit card no longer ends on "Matching datasets:" with nothing listed, and doesn't show the shared pool's count beside a personal limit.

## 2026-11-30 13:20 — Bedbug counts by tract are exact again

- One building that reports hundreds of thousands of units with bedbugs made every tract's count
  round to steps of 13, so small counts became 0. Bushwick showed a third fewer units with bedbugs than
  it has. A place that far above the rest is now capped and held out of totals, and every other place
  keeps its exact count.
## 2026-11-30 12:20 — Follow-ups keep what you asked about

- A follow-up keeps the topic as well as the place. "Why?" after "is Bushwick safe" asks "why is Bushwick safe". "At night", "last year", "where exactly", "is that normal" and "more" ask the last question again with those words. "What about Bed-Stuy" asks the same question there, and "compare to Greenpoint" asks it of both places. "Last year" or "at night" stays on for the next follow-ups until another time is asked.
- A follow-up whose added words the built-in answer can't read ("…, at night") goes to the models with the whole question, instead of showing the same answer again.
- A question comparing two neighborhoods never gets an answer about only one of them.
- On a phone the map key shows every other number, so "$1.4k $1.6k $1.7k $1.9k" no longer runs together (QA-265).
- A building named inside a question is that building: "is my apartment in Stuy Town rent stabilized" answers for Stuyvesant Town instead of asking "which building?", and typing "Stuyvesant Town" into that box no longer loops (QA-266).

## 2026-11-30 10:50 — "Is that normal here?" gets an answer for anything you name

- "My heat doesn't work, is that normal in Bushwick", "lots of bed bugs in Bushwick?", "is it normal to have rats in Harlem" set the neighborhood against the typical one, per resident, for the thing named, with a plain call ("More common here than in most neighborhoods"). Heat used to ask which building, and bedbugs went to a written answer.
- "Is the water safe in Bushwick" is no longer read as a crime question.
- "Noisy neighbors in Williamsburg?" gets the noise judgment, not only the complaints map.
- A building's heat answer leads with "is this common": its complaints per 100 homes last winter against the typical apartment building nearby, then the totals (QA-232).
- "What's being built near the Empire State Building, will there be construction noise" opens the building's block: permits and work around it, with the new tower next door one click away. It used to map every permit in the city (QA-251).
- A question Ask can't write an answer to about a named place offers that neighborhood's profile when nothing closer fits (QA-249).
- The home report's "Heat and hot water problems" row counts the building's own HPD heat complaints over the last 12 months, where its records split complaints by type, so it agrees with the heat answer. It used to show the census tract's figure under the building.
- A neighborhood made of several parts goes by the name people use: "Is Astoria noisy" answers for Astoria, not "Astoria (North)-Ditmars-Steinway, Astoria (Central) and Astoria (East)-Woodside (North)" twice before the answer. The parts are named once in the small print (QA-262).
- A count map's key says what it counts: with the category picker hidden, the title names the category ("Noise: 311 service requests by type"), and the line under it says the numbers are a count, not per resident.
- A trip question ("how long from Stuyvesant Town to Grand Central by subway") opens where the trip starts on the subway: a building's Subway panel with its nearest station, lines and next trains, or the subway map at a neighborhood, with its nearest station's next trains and the walk to it. It no longer answers with a ridership count of 0, which read as "no subway here", and rider counts are never called common or uncommon (QA-263).
## 2026-11-30 13:30 — Compare on a phone and a small laptop

- The verdict sits above the map instead of over it, so every pin stays in view. On a phone the
  verdict and map come first, then each home; under 1,240 px the two homes sit side by side below.
- A "Comparing" bar names each home with an × to remove it and a "+ Add a home" button, instead of
  a box at the foot of the second home.
- Numbers now read as on the building page: the owner of record (with its landlord group), walking
  minutes counted the same way, and area rates under "The building" say they are for the tract.
## 2026-11-30 12:55 — "All day" means all day

- The winter sun line says "all day" only when the sun reaches the top floor from within 45 minutes of sunrise to sunset. A shorter, balanced day gets no when-phrase, and an uneven one says "mostly morning" or "mostly afternoon" (QA-268).

## 2026-11-30 12:15 — Winter sun line matches the floor bars

- The winter sun line puts "all day" or "mostly afternoon" next to the top floor it describes ("~9 h top floor, all day · ~1 h ground"), so it no longer reads as the whole building's (QA-264).
- "Every floor" only when the top and ground floors round to the same hours, so the line never disagrees with the floor bars.
- In the Sunlight view, the sunlit ground fades out at its rim instead of ending in a hard oval, which read as a backing plate on phones.

## 2026-11-30 11:30 — Building and neighborhood facts, checked against the city

- A transfer for $1,000 or less is never "this building sold for $0"; in a co-op or condo the report card's sale is "Last apartment sale", not the building's deed; "$1000k" reads "$1M".
- Open violations count real conditions only: registration orders (class I) are noted beside them, not added in.
- "No complaints or violations in the last year" now also needs no buildings-department complaints or ECB violations.
- Arrests NYPD records at the station house no longer pile up in the station's tract: a spot counts at most 300 a year in its neighborhood, the rest in the city total.
- Neighborhood pages say "Problems reported to HPD" (the count is problems, not complaints), give the same rent percentile in both places, and name the rent's dollars.
## 2026-11-30 11:25 — Winter sun at the top of the home report

- Every building page opens its report with one short line, "Winter sun: ~9 h top floor · ~7½ h ground", and a "Sun by floor →" link into the Sunlight view on Dec 21, on desktop and phone.
- The stored sun data now keeps how much of each floor's sun comes after midday, so the line can say "mostly afternoon" or "mostly morning".

## 2026-11-30 11:05 — Daylight to the quarter hour

- The sun line and the Sunlight box give the hours of daylight to the quarter hour ("9¼"), so they agree with the sun view's sunrise and sunset clock (QA r67b).

## 2026-11-30 09:25 — The murder map's caption is about murders

- The map under "where did the murders happen" says "one dot per murder, at the spot NYPD publishes", not the business-license caption (QA-246).
- "What sort of crimes" counts murders the way the murder map does, one per incident, so the two answers give the same number for the year (QA-247).
- A building's heat answer has "How it compares with other buildings", which opens its home report, where its heat complaints are ranked among every building. Stuyvesant Town is one lot on a superblock, so there was nothing on the block to compare it with (QA-232).
- A building with no other apartment buildings on its block (Stuyvesant Town) is set against the typical building on the blocks around it, per 100 homes (QA-232).
- A question Ask can't write an answer to (the daily limit, data it doesn't have) about a place known by its name, like "dog parks near Stuyvesant Town", frames that place on the map and offers the closest question about its neighborhood, rather than a blank city (QA-249).
## 2026-11-30 09:55 — Sunlight shows with the page

- A home's winter and summer sun, floor by floor, is now worked out ahead for every lot (the lotsun set, about half an hour for the whole city), so the sun line on the home report and the Sunlight box show as the page opens instead of after the 3D view loads. A lot without it, or with planned buildings nearby, is still worked out live, with the same code.

## 2026-11-30 07:00 — The building page speaks plainly

- Record types use everyday names: "Housing code violations" instead of HPD violations, "Building code fines" instead of ECB, "Housing court cases" instead of litigation. The city's own name is in the tooltip.
- "Tax lot" replaces BBL in the header, and "immediately hazardous" replaces class C.
- The record-type names on the timeline have a dotted underline, so they look like the links they are. "1 HPD complaints" now reads "1 housing complaint".
## 2026-11-30 09:15 — "Can I leave my car parked" opens the parking page

- "Can I leave my car parked on the street near Stuyvesant Town tomorrow morning" opens the street-cleaning page. It used to map street-fair vendor permits, because the search box read "street" as a kind of business before Ask saw the question. Any question about a car and where it stands (parked, left, moved, towed, ticketed, OK) is a parking question; "car wash" and "car crashes" are not (QA-243).

## 2026-11-30 08:40 — "My heat doesn't work" opens your building's heat record

- "My heat doesn't work at Stuyvesant Town and the landlord ignores me, is this common there" opens the complex's heat complaints by winter, set against the other apartment buildings on its block, with how to report it to 311 and what HPD can do. It used to show the neighborhood's 311 count with nothing to compare it to. A problem in your own home ("my heat", "our landlord", "we have no hot water") with no address asks for it, and with a building on screen uses that one (QA-232).
- A neighborhood answered by counts, because jobs outnumber residents there (Midtown, East Midtown), says "by count", not "per person", and the map colors every neighborhood by that count (QA-219).
- A neighborhood's answer frames that neighborhood on the map. It stayed on the whole city (QA-219).
- A place's name typed alone opens it right away, with no written answer: "Empire State Building" opens its building page, not "Empire State Building And Home Repairs", a Bronx contractor, and "Breukelen Houses" opens the map around the development (QA-233, QA-237).

## 2026-11-30 07:40 — "Near" a landmark goes to its neighborhood's answer

- "Is it safe near the Empire State Building" gives Midtown's safety answer. The search box used to open the building's census tract under a map of complaints before Ask could read the question for the neighborhood (QA-220, QA-222).
- Crime counts by type are whole numbers.
- "Breukelen Houses" and "Queensbridge Houses" are read as the housing developments the place-name list calls "Breukelen" and "Queensbridge North Houses", never as auction houses. A last word that ends many names in the list ("Houses") may be left off or added, and the words before it may be a name or the start of one (QA-228).
- A follow-up about crimes, murders or shootings in a place that spans several neighborhoods keeps all of them. "What sort of crimes in Bedford-Stuyvesant" counted only the West half while saying Bedford-Stuyvesant; it counts East too now, as the first answer did.

## 2026-11-30 07:28 — Landmarks with more words after them, and counts where rates mislead

- "Is it safe to walk around the Empire State Building at night" finds the building: the longest name at the start of the phrase wins, and the words after it ("at night", "safe at night") stay part of the question (QA-229).
- "Rats near Grand Central" answers with a count. Where a rate per resident would mislead (a business district with about three jobs per resident), the answer gives the count over the last full year against every neighborhood's, instead of only explaining why there's no rate.

## 2026-11-30 07:16 — What kinds of crime, and where the murders were

- "What sort of crimes in Bed-Stuy" lists the crimes reported there by type for the last full year, most first, with the change from the year before. Each type opens on the map.
- "Where did the murders happen in Bed-Stuy" (and "shootings in …") draws each one as a dot, at the generalized location NYPD publishes, with its month and the kind of place on its card and the latest year bright. These answers start working once the crime-by-type and violence sets are published.
- A place's name beats a word inside it: "Queensbridge Houses" and "Breukelen Houses" are housing developments, never auction-house licenses (QA-228).
- "Is it safe near the Empire State Building" answers for the neighborhood around it, as "near" an address does (QA-220, QA-222).
- The questions before a follow-up say "Asked before" on screen, and they stay after a reload.

## 2026-11-30 06:56 — Ask answers what was asked

- "Most affordable neighborhoods" ranks neighborhoods by rent, cheapest first, instead of opening affordable housing starts. "Affordable housing" still opens the housing.
- "Noisiest", "loudest", "dirtiest" and "most dangerous" rank places from the top; "quietest", "safest" and "cleanest" from the bottom.
- "Is rent going up" shows the change over recent years rather than fifteen.
- A question Ask has its own answer for ("worst landlords in the Bronx") is no longer taken for a business name.
- "Restaurants with rats" lists the restaurants cited for rats or mice on their latest inspection, failing or not (likewise roaches and flies), instead of every failing restaurant.
- A letter grade from before a restaurant's latest inspection is no longer shown beside that inspection's score, and an old C no longer counts as failing.

## 2026-11-30 06:41 — Landmarks land where they are

- "Rats near Grand Central" no longer opens Sunset Park, and "is it safe near the Empire State Building" no longer opens Shirley Chisholm State Park. A word shared by a few neighborhood names now counts only from the names of places where people live, and never from a side in brackets ("Sunset Park (Central)"). A landmark's whole name in the place-name list wins over such a word (QA-219, QA-220, QA-222).
- A question near an address is always about the area around it, and a borough typed after an address is always the one meant ("is it safe near 350 5th Ave, Manhattan", QA-221).

## 2026-11-30 06:31 — Follow-up questions under an answer

- Under every answer, a box asks the next question. A follow-up that names no place is about the last question's place, and the box says which ("About Bedford-Stuyvesant"); "what about Bushwick" asks the last question for Bushwick.
- The questions asked before stay above the answer as a short thread, each one a click back to its answer. A question typed in the search box starts a new thread, and Back trims it.

## 2026-11-30 06:09 — Places by the names people call them

- "Rats near Grand Central", "is it safe near the Empire State Building", "noise in Stuy Town": a landmark, park or named building (the placenames set) is read as the census tract it is in, named by the place asked around, in the search box and in Ask. A name no list knows still says so (QA-132).
- "Who is the landlord of Stuy Town" finds the lot through the same names, before the city's geocoder (QA-210).

## 2026-11-30 05:36 — A neighborhood name covers all of it, and an unknown place is said

- "Astoria" now covers Astoria North, Central and East, and "Midtown" covers Midtown South and
  Times Square: a name covers every NTA the city splits it into, whether the side is in brackets or
  after the name. The answer is named by the words typed, not by the first NTA's full name.
- "The Rockaways" covers the three Rockaway neighborhoods (a word a few NTA names share; one that
  many share, like "Heights", names no place), and "JFK" is the airport, so neither opens a business.
- "Rats in Narnia" shows the whole city with a note that says so, instead of falling back silently
  (place audit H and I).
- A street typed without "St" or "Ave" ("1 Centre") now matches that street in each borough,
  so a two-borough address is caught and asked about (or read as the tower) instead of the address
  index's one copy (QA-200).
- "Who is the landlord of Stuyvesant Town" and "who owns the Empire State Building" answer with the
  owner, through the city geocoder's exact place name; a name that isn't one building asks for the
  address. A "who" question is never a kind of business ("Landlord or Real Estate Agent" licenses)
  (QA-210, with the address thread's fix).
- Restaurant lists (failing near a place, closures, best grades) publish under their own id,
  restaurantlists. The points pipeline's "restaurants" counts kept replacing their manifest, so every
  list said "aren't published as a list yet" (QA-192). The list names the address's borough (QA-205).
## 2026-11-30 05:20 — On a phone, the 3D building comes right after the top two findings

On a phone, the building page's 3D view (with Sunlight) now sits right after the first two items in "What you might not know", instead of three screens down under the whole report. Wide screens are unchanged.

## 2026-11-30 04:36 — Failing restaurants near an address are listed, and an address in two boroughs asks which

- "Any restaurants near 100 Broadway that failed their health inspection?" lists the failing
  restaurants around that address again, instead of a map of all inspections (QA-192).
- An address in more than one borough ("100 Broadway" is in Manhattan and Brooklyn), with no borough
  named, now asks which one rather than picking one silently, unless one copy towers over the rest
  (100 Broadway's office tower), which is read as the one meant; the area it then reads is named
  after the address (QA-200, QA-205).
- Business licenses no longer show the city's placeholder date (Dec 31, 1900), and a category is
  listed once, not again with its numeric code ("Newsstand - 024") (QA-202).
## 2026-11-30 05:05 — The 3D building rises sooner

The building page now starts downloading the 3D view's code and the building outlines around it as soon as it opens. Before, it waited until the page had finished loading. The 3D drawing also starts loading its code while those outlines download, not after. You see the flat street map for less time before the building rises.

## 2026-11-30 04:20 — The 3D view is easier to read and to put back

The 3D view's key now names what you see: this building, its neighbors and any planned building. After you drag it around, a Reset view button next to Plan / 3D / Sunlight brings back the first view. The Sunlight view says you can drag it too. On a phone, the owner tab no longer covers the building's name and height at the top of the 3D view. On touch screens, the key adds that tapping a neighbor opens it.
## 2026-11-30 04:07 — "Near" an address keeps any measure there

- "Rat complaints near 350 5th Ave", "crime near 100 Broadway" and any other measure asked near an
  address now open that measure with the address's census tract selected, the same as picking the
  address, instead of the whole city. A question Ask answers ("is it safe near 350 5th Ave") is
  answered for the address's neighborhood. The text stays as typed (QA-198).

## 2026-11-30 03:18 — A restaurant question asked at an address stays at that address

- "Any restaurants near 100 Broadway that failed their health inspection?" lists the failing
  restaurants around that address, not the whole city. Any list that would default to the city
  (restaurants, plate readers) now keeps the one address the question names, as its census tract,
  the same place a picked address selects (QA-192).
- "Is it noisy" no longer opens a café whose name starts with "Noi": a question opens a business
  only by its whole name, and a longer word matches a name word only as its plural. On a building
  page, "is it noisy" or "does it flood" is about that building (QA-193).
- The business dots' key says its count is citywide, and business licenses load again: the city
  renamed the business license type, so the pull found none and every shop read as unlicensed. The
  build now stops rather than publish a set with no licenses (QA-195).

## 2026-11-30 03:05 — The home report no longer reshuffles when the sun is worked out

The sun takes a few seconds to work out on big lots, so its line now joins the bottom of "What you might not know" instead of pushing the other lines around while you read.
## 2026-11-30 02:52 — Smoke shops, laundromats and other business types answer from the bar as dots

- "Smoke shops in Bed-Stuy", "vape shops in Astoria" or "laundromats" open the licensed
  businesses of that kind as dots on the map, read from the license categories themselves, with
  no model call, so they work even at Ask's daily limit (QA-187).
- A question about no dataset, like "who is the mayor of New York", no longer suggests business
  licenses because a few of its words appear among the license categories (QA-188).

## 2026-11-30 02:26 — A compare in a sentence opens side by side, even at Ask's daily limit

- "My friend lives in Stuy Town, is it a good deal compared to the East Village?" opens the two
  side by side from the data, with no model call, so the daily limit doesn't dead-end it (QA-182).
- At the limit, Ask no longer promises "the datasets that match your words" when none match; it
  says what to type instead.

## 2026-11-30 01:13 — Ask never swaps your question; ranked lists say why a higher rate sits lower

- In a "most per resident" ranking, a place listed below one with a lower rate now says why: it has
  few residents, so its rate counts for less in the rank. The order no longer reads as a mistake.
- Ask never swaps your question for another. When it can't answer ("who is the mayor of new
  york"), it says so plainly and your words stay in the box; the closest question it can answer is
  offered as the first suggestion, not run in its place (QA-173, QA-174).
- "Smoke shops in Bed-Stuy" reaches business licenses again, not cannabis dispensaries (QA-166).
- "Why is Sunnyside so expensive?" gets its explanation: the reply had too small a budget and came
  back empty, so the question fell through to a plain rent map.
## 2026-11-30 02:40 — The sun headline and the Sunlight box agree

The home report's sun headline and the Sunlight box now grade a home the same way. A building that is sunny at the top but dark at street level reads "Sunny upstairs in winter, darker lower down." in the box, matching the headline's "The upper floors get sun", instead of "Fair winter sun." On a lot with several buildings, like Stuyvesant Town, the sun says it was measured at the sunniest wall of the lot's buildings.

## 2026-11-30 02:15 — The whole winter sun cell is tappable

Tapping the "direct sun in winter" label under the hours now opens the sun view too, not only the yellow hours above it.

## 2026-11-30 01:10 — Winter sun is on every home report

The home report's basics row (next to the subway, school and landlord) now always gives the winter sun: "9 h top floor · 7½ h ground", direct sun on December 21. Tapping it opens the 3D view on the sun. Homes with middling sun, not just very sunny or very dark ones, also get a plain sun line in the report's list when there's room. "See the sun hour by hour" in the report now opens the sun view instead of only scrolling to the Sunlight box.

## 2026-11-30 00:24 — Why-questions about Harlem are explained; Astoria then "rats" stays in Astoria

- A why-question about a neighborhood in parts (Harlem, Astoria, Bed-Stuy) is explained from the
  place's own facts, from its first part, instead of being refused or answered with a plain rent map.
- When an explanation can't be given, the server log now says why (no place data, an empty reply,
  or a reply the safety gate dropped), and cached answers from before are retired.
- A measure typed after a neighborhood in parts stays there: "Astoria", then "rats", shows Astoria's
  rats, and "noise complaints" stacks beside it (QA-156).
- A question that draws nothing shows no rent block for the city under it, and suggests only datasets
  the question names by their own words, or none (QA-163).
- The business suggestions under the bar are solid while typing, never see-through (QA-164).
- "Smoke shops in Bed-Stuy" draws the smoke shops as dots: a kind of business is matched against
  every license category, not read as all licenses (QA-166). With dots alone, the caption and key
  describe the dots, not a tract shading that isn't drawn (QA-167).
## 2026-11-30 00:20 — The sun view's notes no longer cover a tall building on a phone

On a phone the 3D drawing now starts below the notes block, so a tall building like the Empire State Building is never drawn behind them. When a planned building would cost a floor the most sun, that floor gets its own lane under the drawing, so the "Would cost floor 9 about 1½ hours" on its card can be checked against the lanes (QA-161).
## 2026-11-29 22:58 — "Here" answers without Ask; a blank answer leaves the city plain

- "Highest noise complaints here" with a tract selected ranks noise in that tract's neighborhood
  from the bar, with no model call, so it answers at the daily limit too (QA-146). "Here", "my
  block" and "near me" mean the one selected area, else the focus.
- An Ask answer that draws nothing (a refusal, the daily limit, a subject the data doesn't hold)
  leaves the city plain instead of the default rent map, which read as the answer.
- A question sent closes the business suggestions under the bar (QA-153).
- A search naming several measures stacks every one: "rats, noise and heat in Bed-Stuy" lines up all
  three there, not only rats (QA, Re-test 35). Past four, the bar names the ones left off; with no
  neighborhood named, it says only the first is on and how to see them all.
- "What's unusual about Bed-Stuy" is answered about Bed-Stuy: a neighborhood in parts gets its
  profile, and the city's standouts come up only when no place is named (QA-158).
- A measure typed alone is about the place on screen: "rats" with Astoria selected shows Astoria's
  rats, and "noise complaints" next stacks beside it instead of the city starting over (QA-156).

## 2026-11-29 22:02 — Smoke shops, laundries and every licensed business type as dots (ADR 0030)

"Smoke shops in Bed-Stuy" shaded tracts by a count of tobacco licenses. A list of places now draws
as the places: each business DCWP licenses in the category is a dot, bright while its license is
active, and a click opens its card (name, address, license status, its page). Shading by count is
a toggle in the key, off by default. The businesses set publishes one file per license category,
and Ask's catalog lists every category, not only the dozen the dcwp cube keeps. For tobacco and
vape the key says plainly that most smoke shops in the city sell without a license.

## 2026-11-29 22:20 — Sunlight and 3D are easier on a phone

On a phone, "See what it would take" and "See the sun hour by hour" bring the drawing to the top of the screen with the floors' sun right under it. The drawing (and the map on neighborhood, tract and ZIP pages) is taller, and its notes sit in one readable block in the corner instead of pointing lines across the model. The key wraps to the stage's full width. A planned building's card spans the stage and has a bigger close button. The hour scale under the floors shows just sunrise, noon and sunset, and the paragraph on how the sun is worked out is folded under "How this is worked out". The 3D view no longer freezes as a flat slab for several seconds on dense blocks: the page's sunlight figures are worked out apart from the drawing, and nothing in the drawing can be clicked until the building has risen, so an early click can't open the wrong building (QA-147). The hover hint flips to the left of the pointer near the right edge.
## 2026-11-29 21:00 — Ask: a subject the bar doesn't know goes to Ask, never to the place's rent

"smokeshops in bedstuy" opened Bed-Stuy's rent map: the bar knew the place, not "smokeshops", and let
one unknown word through. Now any word it doesn't know, beside a place and no measure, sends the
question to Ask, which matches the subject against the catalog of everything the app holds. Borough
names, "area" and "please" are not unknown. Test: test/parse "<thing> in <place>".

"Here", "near me" and "my block" mean the place on screen, which the bar can't see, so those go to
Ask too (QA-146: "highest noise complaints here" with a tract selected ranked the whole city). A word
that names a category of its dataset picks it: "noise complaints" is 311's Noise, not every request.

## 2026-11-29 21:33 — Click buildings in the 3D and Sunlight views

The building page's 3D drawing can now be clicked. Click the dashed planned building, or its callout, to see a card with its stories and height, address, distance, when DOB approved the plans or issued the permit, the sun it would take on the day shown, the DOB job number, and links to its lot's page and DOB's own record. Click a neighboring building to open its page. The building under the pointer is traced brighter, the pointer turns into a hand, and a hint says what a click will do. Dragging still turns the model.
## 2026-11-29 20:47 — Fixes from the staging check of the new Ask answers

- "Near the L train" counts a neighborhood when any part of it is near a station, so Bushwick, Ridgewood and Canarsie are no longer missed (QA-133).
- A last sale far below what the homes on the lot could sell for (under $20,000 a home on a lot with 20 or more) is labeled as a part of the lot or a transfer and isn't given as the building's price (QA-132).
- "My street at night" after an answer about a place split in parts (Bushwick's West and East) reads that place.

## 2026-11-29 20:41 — "Highest … here" on one tract ranks its neighborhood

A ranking asked with one tract on screen ("highest noise complaints here") now ranks the tracts of that tract's neighborhood and names the neighborhood. It used to rank the whole city under a headline that said "in Tract 23".

## 2026-11-29 20:24 — "Who owns it" and "what did it sell for" answer in a sentence

"Who owns 1 Stuyvesant Oval?" now answers with the owner of record and its landlord network, and "what did this building last sell for?" answers with the month and price and lists the recent sales. Both used to jump to a section of the building page and leave the reader to find it. An address in two boroughs where one is a landmark ("350 5th Ave", the Empire State Building, against a small Brooklyn building) answers for the landmark instead of asking which borough.

## 2026-11-29 20:18 — Ask answers the closest question instead of "couldn't match"

When Ask can't plan a view for a question, it now answers the closest question the app answers from its own data, and the bar shows that question. "Can I sleep with my windows open in Astoria" becomes "how noisy is Astoria at night". The model is told these questions, so it can rephrase messy wording onto them, and the same words-based match works when the model is off or at its daily limit.

## 2026-11-29 20:09 — "My street at night" right after a neighborhood answer

After an answer about Bushwick, "is my street noisy at night" answers for Bushwick instead of asking which neighborhood. A building's tract reads "240 1st Avenue's census tract", not "240 1 Avenue's".

## 2026-11-29 19:58 — "Cheap 2 bedroom near the L train", and a clearer daily limit

- A place to rent near a subway line ("cheap 2 bedroom near the L train", "affordable studio near the G") now answers from the data: the cheapest neighborhoods within a 10-minute walk of one of that line's stations, with the walk on each row. It no longer needs Ask, so it still answers after the daily limit. A size asked for is noted: neighborhood rents aren't split by apartment size.
- The guide's rent box keeps a whole question as typed, instead of turning it into "rent in cheap 2 bedroom…".
- At a daily limit, Ask now says which limit it is (each visitor's, each network's, or today's part of the pool), so it doesn't contradict the pool meter. It also says that rent, safety, building and neighborhood questions still answer.

## 2026-11-29 19:21 — Building verdict reads as a sentence

A building with too few neighbors to compare now reads "… has too few neighbors with homes on record to compare it with", not "has the rest of its block has…". A building that matches its block reads "… has records per home about the same as…".

## 2026-11-29 18:51 — Big complexes get a real verdict; "my street" at night

- A building alone on its tax block, like a big complex, is now compared per home with buildings its
  size in its borough ("Manhattan buildings with 100 or more homes"), instead of "Hard to say".
- "Is my street noisy at night" answers for the neighborhood on screen, or asks which neighborhood,
  instead of asking for a building.

## 2026-11-29 17:40 — Examples name the Empire State Building and Stuyvesant Town

- The examples on the home guide, under the search box and in the building box now use public
  landmarks instead of a family home: 350 5th Ave (the Empire State Building) for a building's
  records, and 1 Stuyvesant Oval (Stuyvesant Town) for renting and sunlight questions.
- Addresses on an oval ("1 Stuyvesant Oval") are read as addresses, and kept out of the question log.
## 2026-11-29 17:56 — When to rent, and whether a place is loud at night

- "When's the cheapest time to rent in Astoria?" answers with the month and the gap ("February … about
  5% under July and August"), with advice to start looking in October or November, for the 44 busiest
  rental neighborhoods. Elsewhere it gives the borough's season and says so. Source: StreetEasy.
- "Is Bushwick loud at night" now opens with a plain call ("Noisier at night than most of the city").

## 2026-11-29 17:19 — The rats verdict says what it counts

- "Does Bed-Stuy have rats" now says first that it counts inspections that found rats, which go where
  people complain, so "6.9 times the city" doesn't read as 6.9 times the rats.

## 2026-11-29 15:45 — Side-by-side measures say what they mean

- "Bedbugs" lines up as units reported with bedbugs. The owners' yearly filings mostly say "none" and
  count buildings, not infestations, so the same question gave opposite answers depending on which
  one you started from. The add list no longer offers a second bedbugs.
- Pair cards say "often in the same tracts" instead of "link", drop the bare coefficients, and say in
  every sentence that turning up together is not one causing the other.
- Each small map leads with how the place compares with the city ("6.6× the city"), because the
  measures count per home or per resident and their raw rates don't compare with each other.
- A line that more than doubles in one year is circled and flagged as more likely a change in how
  records are kept.
- The Measures chip gives a count, so it never names a measure differently from the panel.
## 2026-11-29 15:50 — "Williamsburg vs Bushwick" compares what a renter weighs

- Comparing places now leads with median rent, then serious crime, shootings, housing-code violations
  and rats, each per 1,000 residents or homes beside the city's rate, and says in words where they
  differ most ("Bushwick has about 2 times Williamsburg's rate of …"). Other records follow.
- A place the city splits in parts, like Bushwick (West) and (East), is one column, and the Where
  chip reads "Williamsburg vs Bushwick".
- A building's verdict shows one number per record, the building's own count, with "about 2 times its
  block" in words beside it. The rates per 100 homes fold away under the list, and nothing is cut off on a phone.

## 2026-11-29 14:50 — A verdict on Bushwick is about Bushwick, not its two halves

- "Is Bushwick safe" now focuses the map on Bushwick as one place, instead of comparing its western and
  eastern halves: the Where chip reads "Bushwick", no comparison follows the verdict, and the map draws on phones.
- On a building's page, "is this a good building to rent in?" or "should I rent here?" answers with
  that building's verdict, instead of the citywide rent map.
- "Illegal parking hotspots" ranks places by how many reports were made there, with the rate per
  resident beside each, so a tract of offices no longer reads as 49 times its neighbors. "Worst for
  residents" keeps the order per resident.
- The safety verdict counts pedestrians hurt by cars again; the crash set publishes them as their own
  count, which the map and the per-resident ranks now read instead of falling back to all crashes.

## 2026-11-29 14:27 — "Is Bushwick expensive?" and "does Bed-Stuy have rats?" get plain answers too

- "Is Bushwick expensive" or "how affordable is Astoria" opens with a call on the neighborhood's median
  rent against the typical neighborhood's, with how fast it rose against the city's typical rise.
- "Does Bed-Stuy have rats" answers from the city's rat inspections per resident against the city.
- "Is Bushwick loud at night" keeps its night-noise answer.
## 2026-11-29 16:45 — Building pages: stabilized counts that don't double, sale prices that don't overlap

- A building's rent-stabilized units no longer jump to twice the count for one year. The tax bill
  scrapes sometimes read a building's units twice (599 Baltic St read 70, then 140 in 2017, then 70
  again), so the page said it lost 70. About 500 such bill years now read as the years around them.
- Sale prices on a building's month-by-month strip no longer run into each other or into the
  "12 months" heading. Near the end of the strip a price sits left of its line, and when two sales
  are too close, only the later one is labeled (the line for each stays).

## 2026-11-29 11:40 — The legend and timeline under the map, readable and never cut off

- The strip under the map (legend, notes and the year timeline) grows to fit, so the year labels and
  play buttons are never cut off at the bottom of the window.
- Its text is larger: the legend title, notes and keys, the scale labels, the timeline's names,
  values and years, and the play buttons.
- On a phone, a building page no longer spills sideways: the breadcrumb shows just the building, the
  rent chart's key wraps, and the records table hides its total column.
## 2026-11-29 14:55 — "Is Joe's Pizza clean?" opens the restaurant

- Asking about a restaurant or shop by name in the main bar ("is joe's pizza clean", "does
  greenberg's bagels have rats") now opens its page, with its grade and inspections. Before, only a
  bare name did, so a question fell through to a citywide map. When the name is a chain, the bar
  says how many locations it has and lists them, and adding a street picks one.
- The home page's "A restaurant" goal opens the same page ("Joe's Pizza, Carmine St"). Until the
  businesses list is published on a site, that goal is hidden rather than leading to a citywide map.
## 2026-11-29 15:00 — Rank leaders you can believe

- Ranking by resident, a ZIP code needs 10,000 residents. Business districts like the Garment
  District, with few residents and many workers, no longer top "most ambulance calls".
- A landlord filed under a street address reads "Owner at 1200 Grand Concourse", and big rates read
  "3,036 per 100 homes, about 30 a home".
- A building with no house number in the records names its block and lot, instead of a bare street.

## 2026-11-29 14:00 — See several measures for one place side by side

- After you pick a neighborhood and a dataset, "+ Add a measure" lines up a second one (up to four)
  for the same place: bedbugs, failed rat inspections and HPD violations in Bed-Stuy, say.
- Each measure gets a small map of the place's tracts, drawn on the same shapes, and hovering a
  tract lights it up on every map. Under the maps, one line chart shows how each measure moved over
  the years, indexed to its first year.
- The side panel says, for every pair, whether the tracts with more of one also tend to have more
  of the other, how strongly, and when the numbers are too thin or the link could be chance. It
  never says one causes the other, and it adds how the same pair looks across the whole borough.
## 2026-11-29 14:01 — "Is Bushwick safe?" gets a plain answer against the city

- "Is Bushwick safe", "how safe is Astoria" and "is Mott Haven dangerous" open with a call in plain
  words ("Less safe than most of the city: Bushwick has about 1.6 times the city's rate of shootings
  per resident"), then serious crimes, shootings and pedestrians hurt, each per 1,000 residents here
  and citywide, with where the neighborhood falls among all of them. The map shows the first measure.
- "Is Astoria noisy" answers the same way from noise complaints.

## 2026-11-29 13:38 — Per-resident ranks don't crown near-empty tracts; the bike-lane answer draws its map

- "Illegal parking hotspots", "which precincts have the most complaints" and every other per-resident
  rank now order places by their rate weighed toward the city's by a typical place's residents, so a
  tract of 1,900 people with one busy depot can't lead on that alone. Each row still shows its own rate.
- "Does a new bike lane reduce crashes?" colors each neighborhood that got a lane by how its cyclist
  injuries compared, instead of leaving rent on the map.

## 2026-11-29 13:18 — Trends by place say when a source's location coverage changed

- "Is X rising in my neighborhood?" and "how has X changed since …" now say when the source located far
  more or fewer of its records one year (crashes: 7.8% with no location in 2024, 0.8% in 2025), since
  counts by place then move with the geocoding, and point to the citywide total instead.
- The building verdict reads bedbugs as apartments reported infested, not the yearly filing every
  building makes. An address our index knows in one borough also checks the city's geocoder for the
  same address in another, and asks which.
## 2026-11-29 11:30 — Search for a business by its name

- Type a restaurant or shop's name in ⌘K ("greenberg's bagels", "joes pizza health grade"). A chain such as Starbucks lists its locations; add a street or borough to pick one. The
  name can be part of a word, with or without the apostrophe. Picking one opens its page: the health
  grade, every inspection in the last three years with each violation in the Health Department's
  words, and closures. Businesses DCWP licenses show their licenses, inspections and consumer
  complaints. Each page links to its building, where the 311 complaints and violations are.
- People are never named: DCWP licenses held by individuals and sole proprietors' names are left out.
## 2026-11-29 13:30 — Busy buildings open on their records

- On a tract, neighborhood or building page, a row under "Most active buildings" (or "Most active
  nearby") now opens that building on its HPD violations, listed and lit up, instead of the top of
  the page. A building with no HPD violations opens on its full record strip.

## 2026-11-29 12:58 — "Is it a good building to rent in?" gets a straight answer

- Asking whether a building is good to rent in (or "should I rent at …", "any red flags at …") now
  answers first with a verdict: Mostly yes, Mixed, Think twice, or Hard to say when there's too little
  to go on. Reasons come in one sentence, then each record (violations, complaints, housing court,
  bedbugs, evictions) over the last three years against the rest of its block per home, in words
  ("about 3 times its block per home"), its owner, and a link to the building's page.

## 2026-11-29 12:36 — An address that's in two boroughs asks which, and "bike lanes" means bike lanes

- Typing a bare address the city doesn't have ("123 Main St") says it couldn't find it, instead of
  opening the geocoder's nearest guess (a Main Street building on Roosevelt Island). An address that
  exists in several boroughs ("1 Main St") lists each one and asks which.
- "bike lanes" answers with where the protected bike lanes went and what happened to cyclist injuries,
  not Citi Bike trips.


## 2026-11-29 10:05 — Ask from any page

- Building, ZIP code, tract and neighborhood pages now have the command line at the top (⌘K focuses
  it). A question about "this building", "this block", "the landlord" or "here" typed there is
  answered about the page's own place: "Are there rats on this block?" on a building page opens the
  rodent inspections on that block. Anything else searches the city as usual.
## 2026-11-29 10:20 — Every search replaces the view; the side panel always matches the map
## 2026-11-29 11:40 — Planned buildings in the Sun view
## 2026-11-29 12:10 — Sunlight on every building page, and what's going up next door

- The Sun view opens at the moment that makes the point: the middle of the sunniest stretch, or, from
  "See what it would take", when the planned building takes the most sun. The owner card steps
  off the 3D view while the sun is shown, so it no longer covers a planned building to the west.
- When a planned building takes less than half an hour, the Sunlight box says the minutes ("would
  cost the ground floor only about 10 minutes") instead of saying it wouldn't cut the sun, so it
  agrees with the 3D view (QA-115).
- The Sunlight box opens with a plain call ("Sunny, even in winter.", "Fair winter sun.", "Little
  direct sun in winter.") and gives the hours out of the hours the sun is up, then June's (QA-117).
- A building page now says how much sun it gets without any clicks: "Top floor: about 9 hours of
  direct sun. Ground floor: about 7½ hours", on Dec 21, the shortest day. The 3D view's switch
  says "Sunlight" instead of "Sun".
- Ask "how much sun does 475 Tompkins Ave get?", "is this apartment sunny" or "is anything being
  built near 475 Tompkins Ave?" and the building opens on its sunlight. Both are among the examples
  under the search box, which now says it finds owners, violations, sunlight and what's being built.

## 2026-11-29 11:40 — Planned buildings in the Sun view

- A building page now names approved new buildings nearby that are not up yet: stories, height,
  how far away and on which side, and whether a permit is out, with the sun each would take. They
  come from the city's new-building filings, without stale, built or low ones.
- The Sun view draws each one as a ghost tower at its permitted height, and "With planned
  building" (on by default) shows the sun it would take: lanes read "4 h → 2 h" for a floor, and
  the shade it would add is hatched on the ground and the walls.

## 2026-11-29 11:05 — Sunrise and sunset to the minute

- The Sun view gave sunrise and sunset rounded to ten minutes (7:30 AM on Dec 21). It now gives
  them to the minute, as almanacs do (7:16 AM and 4:32 PM).

## 2026-11-29 10:20 — Every search replaces the view; the side panel always matches the map

- A new search used to patch the view before it, so a neighborhood, a dataset, a ranking or an
  earlier answer's panel stayed behind ("harlem vs east harlem" still showed Astoria's crime map and
  dossier). Now every search, example, Brief card or saved step starts the view over; only your
  display choices (dollars, classes, the rail, 3D, the camera) carry over.
- A question answered in the side panel now selects the places it is about on the map, and colors
  the map by its dataset when there is one.
- An answer that arrives late no longer overwrites a newer search, and Back and Forward bring a
  question's answer card back with its view.
- Clicking another place on the map moves the side panel to that place, instead of leaving an
  answer about somewhere else above it.
- Back after clicking a neighborhood no longer breaks the whole page ("requires TrustedHTML"): the
  page's security policy now allows the inert empty script React makes for the page's structured data.
- Under an answer that isn't about one place, the city's rent summary no longer sits beneath it.
## 2026-11-29 11:00 — "Couldn't find that home"

- A comparison link that names a home the city's files don't have now says so ("Couldn't find Lot
  1999999999. This tax lot is not in the city's lot file.") and leaves it out, instead of comparing
  an empty dossier. A link that names no home at all shows one address box and says what was wrong.

## 2026-11-29 11:05 — A first visit says what this is

- The side panel opens with a short "New here": every public record about a New York City place, on
  one map, and four questions to try (a building, a report card, a map, a comparison). Click one and
  the command line runs it. Hide puts it away for good in this browser.
- "Brief" is now "What changed lately", and "Found" is "Patterns we found".
## 2026-11-29 10:40 — Every count on a building page opens its records

- On a building page, click any record type in the strip (HPD violations, complaints, bedbugs, sales
  and the rest) or its count. The row lights up, and a box above names its months and, where the
  city publishes them, the records themselves: date, what it was, its status and apartment, newest
  first. Click the row again to see every record type.
## 2026-11-29 12:00 — Building records stay current

- The named records behind a building's counts (violations, complaints, evictions, sales and the
  rest) now refresh every day: this year's records daily, the three years before weekly. A day's
  update uploads only the blocks whose records changed.
## 2026-11-29 11:45 — Rent rankings skip guesses

- "Where is rent rising fastest?" no longer leads with a Midtown tract at +288% whose margin was
  ±190 points. A change now ranks only when the change itself passes the Census Bureau's reliability
  test, not just the two rents it compares. It still shows on the map.

## 2026-11-29 11:17 — Evictions against rent, and an address we can't find

- "Do evictions track rent increases?" answers: every residential neighborhood's evictions per 1,000
  homes against its rent change after inflation, by rank, with the correlation, its 95% interval
  and the neighborhoods furthest off the pattern. Any "does X track rent" question works the same way.
- An address the city's address points don't have ("123 Main St") says so and asks for it again
  (with the borough), instead of a model's refusal to advise.
- "Does a new bike lane reduce crashes?" works on the published data: the lanes file writes install
  years as text, which put every after-period in the year 20171. The map's note under a neighborhood
  ranking says neighborhoods, not tracts.


## 2026-11-29 09:55 — Rankings without rail yards, and "why" answered

- "Most expensive neighborhoods" and other neighborhood rankings leave out areas the city marks as
  non-residential (rail yards, parks, airports, cemeteries, Rikers). Sunnyside Yards topped the
  list on a rent from a handful of homes.
- Ask "why is Sunnyside Yards so expensive?" and Ask explains from that place's own published
  numbers: its rent and margin of error, the typical neighborhood, how many homes and renters the
  census counts there, its tracts. When a number rests on too few homes, it says so first.
- Rent rankings leave out estimates the Census Bureau would call unreliable (a margin of error
  more than about half the number), so a tract that "rose 365%" on a handful of homes no longer
  leads "where is rent rising fastest". Neighborhood rankings show names, not codes.
- "Which restaurants in Astoria are failing" reads every Astoria neighborhood; it said "none of 0".
- "What changed this month" compares the last month that is really over, not the one under way.
- "Does a new bike lane reduce crashes?" no longer prints NaN: parks are left out, and when nearly
  every neighborhood got a lane, the comparison is the quarter that got the least.
- Intersections on airport or park land (JFK's Brewer Blvd & Rockaway Blvd) and tracts inside parks
  no longer lead the "most dangerous" and "most crashes" lists. Every question typed into the bar
  in the end-to-end tests now fails if its answer shows NaN, "none of 0" or a raw neighborhood code.
- "Is Joe's Pizza clean?" points to restaurant inspections, not the Clean Trucks and Clean Heat
  datasets, and the "asked a lot today" note says plainly that Ask shares a small daily budget.
## 2026-11-29 10:55 — Who owns a building, in plain words

- When a building's owner of record isn't the name its landlord network goes by, the page now says
  how they relate: "This building's owner, Example Owner LLC, is one of 4 owner names that HPD
  filings tie together. The network is named after the owner on most of its lots, Example Network LLC…".
  The header links to the network too, and the links under it are labelled "How this building is
  linked".
- The 3D building no longer draws over the owner card while it loads.

## 2026-11-29 10:35 — Every home's pin in view

- With three homes, the comparison map now zooms out far enough to show every home's pin and keeps
  the pins in the strip below the verdict card instead of under it.

## 2026-11-29 10:30 — No page scrolls sideways

- Every page is now checked at laptop widths for content wider than its panel. On neighborhood pages,
  the rent chart's last period label ("2020–24") hung past the panel's edge; the end labels now sit
  inside the chart.
## 2026-11-29 10:40 — Sunlight on a building, floor by floor

- A building page's 3D view has a Sun switch. Drag the clock or play the day: walls in direct sun
  light up and shadows from the real buildings around fall on the ground. Under the stage, each floor
  shows when it gets sun and for how many hours, with a table by side of the building. Pick today,
  the shortest day, the equinox or the longest day. Trees and awnings aren't in the data, so real
  light is a little less than shown.

## 2026-11-29 10:20 — The right distance between three homes

- With three homes, the line under the map said "A to C · 1.1 km" but gave the distance from A to
  B. It now gives the distance between the two homes on screen.

## 2026-11-29 09:45 — A clicked count lands on that count

- Clicking a building's count anywhere (a row in a comparison, a landlord's worst buildings, rats or
  construction on the block, Worth knowing) opens the building page scrolled to that record type. Its
  row is lit and the others step back, and a box above names the months it happened in, with a way
  back.

## 2026-11-29 09:50 — No more "Failed to fetch dynamically imported module"

- A tab left open across a deploy keeps working: every build's code files stay available. If one
  still fails to load, the page reloads once onto the new version, on the same view, instead of
  showing an error.

## 2026-11-29 10:05 — Three homes compared as three, and one count of open violations

- Add a third home to a comparison and the verdict now covers all of them: which home reads better
  than each of the others (or that none does), and every pair's score. Click a pair with A to see
  it side by side. The new home is the one shown first, and the month-by-month records list every
  home, not only the first two.
- A building page gave two counts of open violations (12 in the report card, 13 under Still open).
  Both now use HPD's live list of open violations, which is newer than the monthly records.
- The street map's legend sits on its own plate, so a street name under it no longer runs through
  "Same block".

## 2026-11-29 09:35 — A building goes by the address you searched

- Search "350 5th Ave" and the building page and the comparison now call it 350 5th Avenue, with
  "Tax lot listed as 338 5th Avenue" underneath, instead of only the one address the tax lot file
  gives the lot. An address compared by its tract says "Shown for Census tract 227".
## 2026-11-29 10:15 — Ask keeps its own words, and its machinery private

- Ask no longer names the AI behind it anywhere on the page: not in the answer card, the steps it
  streams, the Case tab or this changelog. The browser isn't told which models ran.
- Everything the AI writes (messages, follow-ups, headlines, report titles, the words in its steps)
  passes one check before it is shown or cached: it is dropped whole if it carries a link, markup,
  a model's name or talk about its own instructions, and hidden characters are stripped.
- Ask answers only this site's own pages: another site can't make its visitors' browsers spend the
  shared question pool, and oversized requests are turned away before any model runs.
- A follow-up's view is rebuilt from the fields a view can have before the AI reads it.
- An adversarial suite (jailbreaks, prompt-leak tries, link bait, made-up tools, endless loops) runs
  offline in the tests, and against a live Ask with `bun apps/web/evals/ask/adversarial.ts <url>`.

## 2026-11-29 09:30 — A roomier sidebar you can hide

- The left sidebar is a little wider and has more space between its sections, tabs and layers, so
  it no longer feels crammed against the map.
- Hide it for more map with the panel button at its top right, or press \\ anywhere outside a text
  field. The same button or key brings it back.
- The side panel no longer scrolls sideways when a finding's note is long; the note wraps onto
  more lines instead.

## 2026-11-29 09:10 — Adding a third home no longer breaks the comparison

- Adding another address on a comparison opened a blank "Something broke" page; it now loads the
  comparison with the new home. The warning under the verdict reads "B’s tract stands out against it".

## 2026-11-29 08:45 — Two addresses compare even before the building files are built

- Where the server hasn't built the building files yet (staging today), two addresses now open the
  comparison of the census tracts they sit in, instead of falling through to a guess by the model.

## 2026-11-29 08:40 — Easier on the eyes: graphite panels and map

- The workspace is no longer near-black. Panels, water and the city's land now sit at distinct
  graphite steps, with a visible hairline where each panel meets the map, so the regions separate.
- Land outside the five boroughs (New Jersey, Long Island) has its own quiet tone, and roads are a
  little firmer, so the shoreline and the city read at a glance.
- The cheapest rent and lowest count classes are lifted, so those tracts no longer disappear into
  the background. Areas with no estimate are a softer gray.
- The faintest text is brighter (about 8:1 against the panels).

## 2026-11-29 08:48 — Questions the bar used to drop

- Questions about "this building" or "my neighborhood" with nothing on screen now ask which one,
  with a box to type the address or pick the neighborhood, and answer for it. They used to open a
  citywide map.
- When the data a question needs isn't published, Ask says which set is missing instead of opening a
  map of something close to it.
- Rankings per resident leave out neighborhoods that are parks, cemeteries, airports or Rikers
  Island, and ZIP codes under 2,000 residents, so Rikers is no longer "safest" and the JFK ZIP no
  longer has "the most ambulance calls".
- "Where are new apartments being built?" no longer counts a demolition as 65,534 new homes, and
  "failed inspection" citywide counts against every restaurant, not only the failing ones.
- "What's unusual about Bushwick right now?" and "everything about Astoria" open that place's
  profile.

## 2026-11-29 08:35 — The search bar shows what it understands

- Click the search bar (or press ⌘K) and a list of working examples drops down: an address, a
  neighborhood, a ZIP code, a question and a comparison, each saying what it opens.
- An address inside any sentence ("is 475 Tompkins Ave a good building to rent in?") now opens that
  building. Pressing Enter before the suggestions load works too, and a ZIP code alone opens its page.

## 2026-11-29 08:30 — Two addresses open the comparison

- Typing two addresses in the command line ("compare 475 Tompkins Ave with 1200 Bedford Ave", or just
  "475 Tompkins Ave or 1200 Bedford Ave") now opens the two homes side by side, instead of a citywide
  rent map. A question about one address ("who owns 1 Broadway", "650 W 42nd St heat complaints")
  opens that building's answer; a bare address still finds it on the map.

## 2026-11-29 07:20 — Compare says when the winner has something against it

- "Worth knowing" in each home's dossier now weighs the building's own standouts, against buildings
  of its size and age, beside its tract's, strongest first. The strongest one that counts against
  the home always shows. When the home that wins on what you asked has one, the verdict over the
  map says so too.

## 2026-11-29 07:10 — The daily refresh, on time

- Data now refreshes every morning at 6:17 New York time, started by a Cloudflare cron instead of
  GitHub's scheduler, with a second try two hours later if the first didn't go through.

## 2026-11-29 06:40 — What isn't fixed, by name

- A building's page now lists its worst open HPD violations under the report card, immediately
  hazardous first, each in plain words with the apartment and the month HPD issued it. Ask's "is
  this a good building to rent in?" opens there.

## 2026-11-29 06:30 — Worth knowing for buildings, and landlords against buildings like theirs

- A building page now says what stands out about the building itself, against buildings in the same
  borough with about as many homes and built in the same era: "The second highest rate of class C,
  immediately hazardous HPD violations of 1,840 Brooklyn buildings with 20 to 49 homes, built
  before 1940, 10 times theirs." Only buildings with six homes or more are compared, and a
  standout needs two years running, at least 20 records and twice its peers' rate.
- The nightly scan now tests every owner network with five lots and 100 homes or more against
  buildings like its own. A landlord finding needs twice the rate, the year before too, several of
  its buildings above their own expected count, and a high rate with its worst building left out.
  These name a landlord, so each one waits for a person's review and is never published
  automatically.

## 2026-11-29 06:30 — School zones, answered first

- Ask "what school zone is this address in?" and the home view opens led by the answer: the zoned
  elementary, middle and high school by name, each with its walk and the DOE's results against
  similar schools. Under each level are the three nearest schools the address isn't zoned for,
  within 2 km, with the same results. When there is no zoned high school, it says high school is by
  application.

## 2026-11-29 06:05 — What's being built, bike lanes, travel time and nearby stations

- "Is there construction planned next door?" now says what each job is: each lot on the block is
  described by its largest DOB job in two years (new building, demolition, alteration), how it
  changes the stories and homes, and the filing's own words.
- "Where are new apartments being built?" now names the projects: each neighborhood's largest, and
  the largest citywide with their stage and HPD's affordable homes.
- "Where do cyclists get hit most?" shows whether each corner has a protected, painted or shared
  bike lane within 25 m, and when it went in, and counts how many of the worst corners have none.
- "Cheapest neighborhoods near Midtown" keeps neighborhoods within a 30-minute weekday-morning
  subway trip, waits and transfers included, instead of a straight-line radius ("within 45 minutes"
  works too). From the command line it now opens this ranking instead of a crime map.
- "How far is the nearest subway?" opens an answer for the building: the nearest entrance and its
  lines, every station within a 10-minute walk, and how many stations a half-hour trip reaches.
- These read the projects and transit data from the next data build; until it lands, each answer
  shows what it showed before.
## 2026-11-28 22:20 — Owner networks: the proof sheet

- A landlord network's page now answers "why are these lots one landlord?" with a proof sheet: a
  row per lot, a column per link (a shared office, an officer, an owner name, a nominal deed), and a
  filled cell for each public record that links them. Hover a column to light its lots on the map.
- The network's map draws its lots on every tax lot in the city, framed to the network.
- Nominal ACRIS deeds between two companies (for $100 or less) now link their buildings.

## 2026-11-29 05:50 — Restaurant closures as a history; parks and schools for families

- "Which restaurants have been closed by the health department?" now lists every restaurant closed
  in the last 12 months, newest first, each marked reopened or still closed, with how many reopened.
  Asked about a neighborhood, it reads that neighborhood's restaurants. Citywide it needs the
  closures file the next restaurants refresh writes; until then it lists the ones closed today.
- "Safest neighborhoods for families" now shows, beside the order, how much of each neighborhood is
  park and how many of its public elementary and middle schools score at or above schools serving
  similar students. The schools column needs the next schools build, which places each school in
  its neighborhood.

## 2026-11-29 03:25 — Rent rising fastest, who owns the worst buildings, and the findings

- "Where is rent rising fastest?" now ranks the change in rent, not the rent itself: the largest
  clear rises after inflation, leaving out changes inside their margin of error. "Falling fastest"
  ranks the falls, and any form of the words (rising, grew, declining) works.
- "Buildings with the most open violations" opens the list of named buildings from the command line,
  and each building now shows its landlord network or owner of record. When one network holds several
  of the buildings, the list says so and links to it.
- A landlord's standing now ends with its five worst buildings on the same measure and months, per
  100 homes, each opening its report card.
- "What's the weirdest pattern in the data?" now ends with the top published findings, each with
  its sentence, what it doesn't show and its last two years as a line, opening its own page.
- The changelog's entries from earlier tonight now carry the times they were made.

## 2026-11-29 02:54 — How sure a link is, and who breaks it

- When an answer sets two measures against each other ("do evictions track rent increases?"), it now
  gives the rank correlation's 95% interval, says when that interval includes no link at all, and
  names the places furthest off the pattern on each side, each selecting its area on the map.
- "Track", "follow", "go with" and "related" now read as relating two datasets.

## 2026-11-29 02:51 — Cleanest restaurants by cuisine

- "Best food safety grades in the East Village" now ends with the cleanest restaurant of each
  cuisine, and naming one ("best Chinese food grades in Flushing") keeps the list to it.

## 2026-11-29 02:49 — Slowest kinds of 311 request; a lighter command line

- "Where do 311 complaints go unanswered longest?" now also lists the slowest kinds of request
  citywide, each opening its own neighborhood rank, and any kind can be named ("how long do
  plumbing requests take to close?"), matched on 311's own category names.
- The checks that send a typed question to Ask instead of a map now load when the command line is
  focused, not with the first view, which takes almost 1 KB off the home page.

## 2026-11-29 02:38 — How many evictions has this building had?

- Ask how many evictions (or HPD violations, complaints, housing court cases, bedbug filings,
  permits) a building on screen has had, and the answer gives each year over the last ten, per 100
  homes beside the same for the rest of its block, the total and the latest month. The record type
  is matched from the building page's own lane names.

## 2026-11-29 02:35 — Rats on the block

- Ask "are there rats on this street?" with a building on screen, and the answer lists the Health
  Department's rodent inspections over the last three years on the building and every lot of its
  tax block: how many were made, how many found rats and when, lots with rats first and nearest
  first, each opening that building's records.

## 2026-11-29 02:31 — Hotspots for any kind of call

- "Illegal parking hotspots", "where are the most 311 complaints about noise?" and "which areas have
  the most ambulance calls?" now rank places per 1,000 residents, with the count under each. When a
  kind of call is named, each place shows how much of its calls are that kind against the city's
  share; when none is, each shows the kind it has most of. The kind is matched from the words of the
  dataset's own categories, so any dataset with categories works the same way.

## 2026-11-29 02:23 — Failing restaurants near you, by distance

- "Restaurants that failed inspection near me" now measures from the place on screen: failing
  restaurants within 800 m (1.6 km when none are that close), across neighborhood lines, nearest
  first, each with its distance, grade or closure, and address.
- Restaurant questions typed with Enter now open the list instead of a count map.

## 2026-11-29 02:20 — Compare: rent without the cap, and what else is true of each tract

- Each home's dossier now leads its rent with its community district's median for renters who
  moved in within two years, uncapped, against the city's. A tract whose published median sits in
  the survey's top bracket reads "$3,500+" instead of an inflated dollar figure.
- After the measures you asked about, "Worth knowing" lists up to three things that stand out about
  each home's tract against its borough, leaving out what the comparison already shows. Each opens
  the map on that measure.
- Rainfall flooding reads "Not known" when the city's stormwater maps couldn't be read in a build,
  instead of calling the home dry, and it no longer counts toward either home.

## 2026-11-29 02:17 — What moved in a neighborhood this year

- "What's unusual about my neighborhood right now?" now also lists the counts that moved most in the
  latest year, each against the city's move in the same dataset, so a citywide change in reporting
  doesn't read as news about the place.

## 2026-11-29 02:01 — Construction next door, noise at night, heat in winter, trends, walkability

- Ask "is there construction planned next door?" with a building on screen, and the answer lists
  the lots on its block with DOB job filings or permits issued in the last two years, nearest
  first, with how far away each is and the latest month, each opening that building's records.
- Ask "how noisy is this block at night?" (or a neighborhood: "how noisy is Bushwick at night?")
  and the answer gives 311 noise complaints made between 10 pm and 7 am, per 1,000 residents against
  every place, and how much of the place's noise comes at night against the city.
- Ask "has this building had heat complaints in winter?" and the answer counts HPD heat and hot
  water complaints in each heat season, October to May, with the months they came and the block's
  other apartment buildings per home beside.
- Ask "is crime going up in my neighborhood?" (or any count, in a named neighborhood or tract) and
  the answer sets the last full year against the year before and three years before, saying a rise
  or fall only when it is larger than chance, with the city's change beside and every year listed.
- Ask "most walkable areas with parks" and neighborhoods are ranked on open shops, subway entries
  and street trees per km² of land and the share of land that is park, each measure on its own rail.
- "Where are rents still affordable in Brooklyn?" lists the cheapest neighborhoods with each one's
  rent change after inflation beside, and the typical neighborhood's, so "still" has an answer.
- "Where are the fewest trees?" answers with tree canopy from the command line too, and
  "greenest" ranks the most canopy.

## 2026-11-29 01:33 — This year against last, and what changed this month

- Ask "shootings in the Bronx this year vs last" (any dataset counted by month, the city or a
  borough) and the answer sets January through the last full month against the same months of every
  earlier year, and says whether the change is beyond normal year-to-year swings.
- Ask "what changed in NYC this month" and every dataset counted by month is set against the same
  month in earlier years, so seasons don't read as change; those that moved beyond chance are
  listed, largest first, each with its last two years as a line.

- Ask where the fewest trees are and the answer ranks neighborhoods by tree canopy, the share of
  land shaded by trees, from the Health Department, against the city. Street-tree counts by
  condition or species still open the tree census. "Fewest" now ranks lowest first on the map too.
- Health answers measured as a percent read as one ("7.1%"), not as a rate.
- Asking where a hazard is (cooling towers, for example) is answered as a data question.
- Compare and change answers mark rent the census caps.

## 2026-11-29 01:20 — Where stabilized homes are disappearing

- Rent-stabilized units now have their own map data: the units on each lot's tax bills, summed by
  tract, neighborhood and ZIP code for every bill year on file, so Ask can show where they're
  falling. A lot counts only in years it has a bill, and the source changes in 2018.
- The citywide file lists the 100 buildings that lost the most stabilized units between the first
  and latest bill years.

## 2026-11-28 23:56 — How a neighborhood has changed

- Ask "how has Bushwick changed since 2010" and the answer is a set of small lines: rent first, its
  typical tract against the city's after inflation, then every yearly record count the neighborhood
  has enough of, in order of how far its change strayed from the city's. A citywide rise doesn't read
  as the neighborhood's own, and a row maps that dataset. Typed into the command line, both this and
  "Astoria vs Long Island City" now open these answers; naming rent still opens the rent map.

## 2026-11-28 23:23 — Accessibility and security pass

- Every page and state passes axe (WCAG 2.2 AA and best practices) with no violations, and Lighthouse
  scores 100 for accessibility, best practices and SEO on the production build.
- Buttons now show their designed colors and sizes. The CSS reset was unlayered, so it overrode
  every StyleX rule on buttons and inputs; it now sits in the lowest cascade layer.
- Keyboard: a "Skip to the dossier" link comes first; the map and the query show a focus ring;
  every clickable row answers Enter and Space; [ and ] rotate only while the map has focus, and the
  single-key "/" shortcut is gone (⌘K stays), so speech input can't trigger them by accident.
- Screen readers: one h1 per page, a main landmark on error and empty pages, real column headers in
  the table, the map hidden behind the table view, and the Casefile's small buttons at 24 px.
- Pages are served with a nonce-based Content Security Policy that also enforces Trusted Types,
  plus HSTS, nosniff, a strict referrer policy, a permissions policy (location only) and
  framing denied. Turnstile is the one outside script allowed, for Ask's visitor check.

## 2026-11-28 23:24 — The catalog lists every dataset

- /catalog said "2 live datasets" because it read only the two manifests the map inlines. It now
  reads every published manifest on the server (once per publish) and lists all of them: rent first,
  then the datasets people ask about most, then the rest by name.
- Each row's source, cadence and licence come with the page, so nothing shifts as it loads, and the
  page no longer downloads the dataset details in the browser. The stale "next from the city's
  inventory" line is gone, since those datasets are live.

## 2026-11-28 22:44 — End-to-end and visual tests

- Playwright tests drive the production build on workerd: the landing map, Ask, building pages,
  tract, neighborhood and ZIP pages and the catalog, each with a screenshot compared in CI.
- They run against a 4 MB fixture cut from real published data that keeps all 431 dataset
  manifests, so Ask is tested against the real catalog size, plus invented building lots.
- A fake model service stands in for the real one and rejects what the real models reject (more
  than 255 options for one, a forced tool choice for the other). CI needs no account.
- The map footer, top bar and side panel are checked at 1280, 1440 and 1512 px wide, with and
  without a selection: Flat/3D stays in the footer and nothing overlaps or is cut off.

## 2026-11-28 23:16 — Two neighborhoods, side by side

- Ask "Astoria vs Long Island City" (two to four neighborhoods, no dataset named) and the answer
  lines them up on rent and then on every dataset, in order of where they differ most: each place's
  count and where it falls among all neighborhoods. A row maps that dataset with the places selected.

## 2026-11-28 23:15 — Health by neighborhood, and what bike lanes do

- Ask about asthma, lead, obesity, smoking, park access or any of the Health Department's 264
  portal indicators "by neighborhood" and the answer ranks community districts for the latest year,
  against the city, with each district's change, and selects the district's neighborhoods on the
  map. Ask for the lowest and it ranks the other way. Rates are age-adjusted where the Health
  Department publishes them that way. "Hottest neighborhoods" now ranks by summer surface
  temperature.
- Ask whether new bike lanes reduce crashes and the answer is a before and after: cyclists injured
  in the three years before and after each neighborhood got a protected lane, against the same years
  where almost no protected lane went in, with what such a comparison can't show.
- Ask where rent-stabilized homes are disappearing and neighborhoods rank by the stabilized units
  their tax bills lost from the first year on file to the last, with the buildings that lost the most.
- Ask where new apartments are being built and neighborhoods rank by net new apartments over five
  years from City Planning's Housing Database, market-rate and affordable alike.
- With a place selected, "my neighborhood" and "here" in a question now mean that place.

## 2026-11-28 23:05 — Cheap and safe, and what gentrifying means

- Ask for the cheapest neighborhoods near a place with low crime ("near Midtown", "within 3 miles
  of Downtown Brooklyn") and neighborhoods rank by median rent within reach, kept to those at or
  below the city's typical felony rate per resident, with crime on a rail beside each.
- Ask which neighborhoods are gentrifying and the answer says what it means: neighborhoods that
  started below the city's typical rent, ranked by how far they have outpaced the rest on real rent,
  new building and sale prices, each part on its own rail, with what the measure leaves out.

## 2026-11-28 22:50 — Trees, restaurants and the worst buildings

- Ask "where are street trees dying?" and neighborhoods rank by the share of their street trees in
  poor health or dead, each with its count, against the city's share. "Healthiest trees" ranks the
  other way. It works for any dataset with categories, not only trees.
- Ask which restaurants the Health Department has closed, which failed inspection near you, or the
  best grades in a neighborhood, and the answer is the list: names, addresses, grades, points and the
  violation cited.
- Ask for the buildings with the most open violations, by count or per home, and each one opens
  its report card. It fills in after tonight's building data run.

## 2026-11-28 22:45 — The strangest patterns

- Ask "what's the weirdest pattern in the data?" and the answer is tonight's strongest standouts
  across the city: neighborhoods that stand furthest from the rest of their borough on something,
  one per dataset, each opening the map there. "What changed this month?" opens the findings page.
- A standout no longer counts when one place holds most of the city's records for a measure (one
  filing listing every unit of a complex is a record-keeping artifact, not a pattern).

## 2026-11-28 23:15 — Rent without the cap

- A tract's or neighborhood's panel now leads its rent with the community district's median from
  the Census Bureau's ACS microdata, which isn't cut off at $3,500: what renters who moved in within
  the last two years pay (the nearest public measure of a new lease) against the city, all renters,
  and studios to three bedrooms, each with its margin. It appears once that set is published.
- A tract whose published median sits at the survey's cap now reads "$3,500+" (or "$2,000+" before
  the 2011–15 estimates) instead of an inflated dollar figure.
- Comparing places adds the districts' recent-mover rent, with the margin-of-error test on the gap,
  and shows capped tract medians as "$3,500+".

## 2026-11-28 22:55 — The question chips fit

- On a 1280- or 1440-pixel screen the question chips above the map no longer cut off the When
  chip mid-date. The long values (a place's name, "all five boroughs, by …") shorten with an
  ellipsis first, the When chip always shows in full, and the "or ask in your own words" hint
  steps aside when there's no room for it.

## 2026-11-28 22:45 — Ties at the Census cap

- "Top 10 tracts with the highest rent" showed ten Brooklyn tracts. 94 tracts sit at the Census
  Bureau's cap ($3,619+ in 2025 dollars), which says only that the median is at least that, and
  the ten shown were simply the ten with the lowest tract IDs (Brooklyn's county code sorts before
  Manhattan's). Ranked answers now keep a tie at the cut whole: all 94 are outlined, mostly in
  Manhattan, every capped value carries its "+", tied rows are marked "=1", and the answer says
  how many share the cap. This applies to every ranked measure, not just rent.

## 2026-11-28 22:50 — Building and place pages stand on the map

- A building page is now a workspace: the dossier on the left with a report card (are the
  violations fixed, bedbugs, rats, rent-stabilized homes, the last sale), a street map in the
  middle with the building's footprint lit and its block outlined, the month-by-month records
  under it with each sale marked, and the owner's other buildings, the stabilized-homes chart and
  sales on the right.
- Tract, neighborhood and ZIP pages use the same frame: the place cut out of a dimmed city with its
  streets inside, an "at a glance" card, and the records under the map.
- The maps are drawn on the server from the basemap, so they arrive as one picture with no map code
  in the browser. The compare page now shares the same frame.
## 2026-11-28 22:50 — Every ranked answer on one frame

- Landlords, precincts, air quality, heat, dangerous intersections and 311 response times now
  answer in the same frame as "safest neighborhoods": the answer as one sentence first, each value
  on a rail of every place it is ranked against (the notch is the median), what the data can't
  show, and buttons for the next question (another measure, the other end, a borough). The 311
  answer ends with Worth knowing for the slowest neighborhood. "Landlords with the most DOB or ECB
  violations" now ranks by those, not by HPD's.

## 2026-11-28 22:35 — Worth knowing

- Every neighborhood, tract and ZIP is now measured each night on every count the site publishes
  (about 1,800 measures), against the rest of its borough. Where a place stands far apart, and did
  the year before too, the profile and Ask's ranked answers end with "Worth knowing": up to three
  things you didn't ask about, like "the highest rate of defective boilers of the Bronx's 37
  neighborhoods, 6.5 times the borough's". Each one opens the map of that measure with the place
  selected. Nothing shows when nothing clears the bar. No model is involved.

## 2026-11-28 22:25 — Answers drawn against the whole city

- The "safest neighborhoods" answer now opens with the answer as a sentence, and every value sits on
  a thin rail of every neighborhood in the city: faint ticks crowd where most places are, a notch
  marks the median and a bright mark this place. Follow-up buttons ask the next question (least
  safe instead, by ZIP code). This is the shared frame the other local answers move onto next.
## 2026-11-28 22:20 — Finding pages you could put on a screen

- A finding's page now leads with its ratio as a large figure beside the claim, then the evidence at
  full width with its notes written on the chart: where the shift starts, the usual level, and the
  peak month. Under it: how sure we are, what it does not show, a map link, and a share button that
  copies the link (or opens the share sheet on a phone). Other findings in the same place are listed.
- /findings lists each finding with its ratio, where and since when, and a small chart of its months.

## 2026-11-28 22:40 — The map's footer fits

- The bar under the map no longer runs its readouts into each other on smaller screens (a 14-inch
  laptop at full screen). As it narrows, the cursor position goes first, then the bearing, then
  the map credit shortens to "© OSM"; Map/Table, the scale, the compass and Flat/3D always stay.
- Chart value labels sit in their own gutter, so a line ending near a label no longer runs
  through it, and the rent chart no longer crowds "2020" into "2024".

## 2026-11-28 22:20 — Counts as a rate

- A place's panel for a dataset now gives the count per 1,000 residents (or per 1,000 homes for
  housing records) beside the citywide rate, from the Census ACS 5-year estimates. A raw count
  mostly maps where people live; the rate is the fair comparison. Places too small to carry a
  rate, such as parks and airports, show none. It appears once the ACS set is published.

## 2026-11-28 22:10 — How long 311 takes

- Ask "where do 311 complaints go unanswered longest?" and the panel ranks neighborhoods by the
  average days from a request to the agency closing it, for the latest full year, with the city's
  average beside. Name a type ("noise", "heat", "parking", "street") to rank only those. No model
  call.

## 2026-11-28 22:10 — Compare, redrawn around the map

- Comparing two homes now looks like the rest of bludhaven: a dossier for each home on either
  side, and between them a map of both tracts with the homes pinned.
- Each dossier opens with what stands out in plain sentences, then the measures that clearly
  differ, each marked better or worse; the rest fold under one line. Zoned schools, the walk to
  the subway and parks, and flood risk sit at the end, with the owner, rent and the state's sex
  offender registry search.
- A verdict card over the map says which home reads better and where each is ahead, section by
  section. Under the map, the buildings' own violations and complaints month by month.

## 2026-11-28 22:03 — Dangerous intersections

- Ask "most dangerous intersections in Queens" and the panel ranks intersections by people killed,
  then injured, over the last five years, inside the borough you name. Each one shows its crashes
  and the pedestrians and cyclists hurt there, and maps crashes in its neighborhood. "Where do
  cyclists get hit most?" and "where are pedestrians hit most?" rank by those. No model call.

## 2026-11-28 22:01 — Air and heat

- Ask "where is air quality worst?" and the panel ranks community districts by fine particles from
  the NYC Community Air Survey, with nitrogen dioxide beside and the city's value for scale. Each
  district lists its neighborhoods and selects them on the map.
- Ask "hottest neighborhoods in summer" and the panel lists the ZIP codes at the top two levels of
  the city's Heat Vulnerability Index, by borough, each one selectable. No model call for either.

## 2026-11-28 21:58 — Precincts ranked

- Ask "which precincts have the most complaints?" (or felonies, arrests, shootings) and the panel
  ranks NYPD precincts per 1,000 residents for the latest full year, with the count and the
  residents beside. Counts are by the precinct NYPD records; residents are summed from the census
  tracts inside each precinct. No model call.

## 2026-11-28 21:54 — Safest neighborhoods, on more than one measure

- Ask "safest neighborhoods for families" (or "most dangerous ZIP codes") and the panel ranks
  places on felonies, shootings and pedestrians hurt together, each per 1,000 residents. The order
  is the average of where a place falls on each, and every measure stays beside it with its own
  bar, so a place that is calm on crime but hard on pedestrians shows both. No model call.

## 2026-11-28 21:50 — How does this landlord compare?

- With a building on screen, ask "does this landlord have a lot of violations?" (or evictions,
  complaints, housing court cases) and Ask shows the building's landlord network against every
  network with 50 or more homes: its rate per 100 homes over 36 months, where that falls among
  all of them, the typical rate, and its place in the ranking. Networks too small to rank say so.
  No model call.

## 2026-11-28 21:48 — Building questions open the part of the page that answers

- Ask a question about one building and it opens that building's page at the section that answers:
  who owns it opens the landlord network, what it sold for opens its sales, and bedbugs, rats,
  violations or evictions open its records month by month. Questions about what is around it
  (flood zones, schools, the nearest subway, noise, safety) open the home view instead. With a
  building on screen, "how far is the nearest subway?" now answers for that building.

## 2026-11-28 21:40 — Ranks of counts are fair to big and small places

- "Which neighborhood has the most rat complaints?" now ranks places per 1,000 residents, and
  housing and building datasets per 1,000 homes, so a large tract no longer wins because it is
  large. The podium names the rate and still shows the count behind it. Places with fewer than
  500 residents (or 200 homes) are left out of a rate rank.

## 2026-11-28 21:25 — Everything about a place, led by what stands out

- Ask "tell me everything about this tract" or "what's unusual about my neighborhood" with a tract,
  neighborhood or ZIP code selected, and the panel lists every dataset counted there. It leads
  with the counts that are in the top or bottom 5% of all places of that kind and further from the
  typical place than chance allows. Places with homes are compared per 1,000 homes. Each standout
  shows where it falls among all those places, the typical value, and the change on the year
  before. Published findings for the neighborhood come next, then every other dataset by theme.
  This question needs no model call.
- Ask a question that names a building by its address ("is 123 Main St a good building to rent
  in?"), two addresses ("compare 475 Tompkins Ave and 300 Jefferson Ave"), or "this building" while
  one is on screen. Ask opens the home view for those buildings straight from the city's address
  points, with no model call. Before, Ask refused these questions or showed a citywide map.
- Ask "worst landlords in NYC" or "which landlords file the most evictions?" and the panel ranks
  owner networks with 50 or more homes by violations, complaints, housing court cases or
  evictions per 100 homes over the last three years. Each row links to the network's page.
- Right-click a place and pick "Everything here" to open the same view. It follows the selection,
  and the link keeps it (`?op=profile&e=tract:…&m=@all`).

## 2026-11-28 21:40 — Building pages answer the common questions

- Building pages now say how many HPD violations are still open, and how many of those are
  immediately hazardous.
- Bedbug filings and the Health Department's rat inspections are two new rows on the strip.
  Inspections that found rats show brighter.
- The facts list the last bedbug filing and whether rats were found in the last three years.
- A Sales list shows each recorded sale with its price.
- A new chart shows how many homes were rent-stabilized on each year's tax bill since 2007. The
  data comes from taxbills.nyc and JustFix.

## 2026-11-28 21:30 — Bigger, brighter text

- Text across the app is larger and brighter: body text is 14px (was 13), captions 13px (was 12),
  headline sentences and values 16px (was 14). Main text is near-white, and the gray text is far
  brighter: secondary text has 12:1 contrast (was 8.7:1), the faintest meta text 7.9:1 (was 5.4:1).
- Text no longer renders in the thinner antialiased style on Macs, and the last hard-coded sizes
  (chart ticks, figure labels) follow the shared sizes.

## 2026-11-28 21:30 — Ask runs on a shared question pool

- Ask answers no longer show what each one cost. "How we got this" still names the models, the
  steps and the time.
- Questions a model answers now come from one pool everyone shares, which starts at 10,000.
  Under each answer a quiet line shows how many are left. Answers already asked, follow-ups,
  the map, building pages and typed searches never draw from it.
- When the pool runs out, Ask says so and offers a way to chip in, showing first where the money
  goes: the card fee, 25% to keep the site running, and the rest as questions for everyone.
- Someone asking a lot may be asked for a quick check that they're a person.

## 2026-11-28 21:17 — Compare two homes

- New page, /compare: put two addresses (up to four) side by side. Each home gets a card with when
  it was built, its homes, its owner or landlord network, rent in its tract, and a short list of
  what stands out, in plain sentences: "19 HPD violations in the last 12 months; the other has none".
- Sections follow: the building, tenancy, safety, schools, getting around, flood risk and the
  streets. Each one says which home comes out ahead, and only the measures that really differ are
  open, drawn as bars. The rest fold into one line, such as "8 more measures: too close to call".
- A building's own records are counts; crime, crashes, noise and the rest are rates per 1,000
  residents for the tract. A home is called better only when the gap is bigger than chance. Every
  number links to the records behind it.
- Flood risk: FEMA's flood zone at the building and the city's stormwater maps, today and with
  sea level rise.
- The sex offender registry is linked to the state's own search rather than copied.
- A building page has a "Compare with another home" link.

## 2026-11-28 20:59 — A new question starts from its own view

- An Ask answer opened after another view kept that view's place, year and baseline when the new
  answer named none ("noise in Harlem vs East Harlem" asked after a Brooklyn question stayed
  focused on Brooklyn). Answers now open exactly the view they describe.
- "Counted per nta" reads "Counted per neighborhood".

## 2026-11-28 21:00 — Failing restaurants by name

- When the map shows restaurant inspection violations, a selected tract, neighborhood or ZIP code's
  panel now names its failing restaurants, worst first: closed by the Health Department, a latest
  grade of C, or a latest score of 28 or more. Each row shows the grade or a closed mark, the
  address, cuisine and score; open one for its latest inspection and the violations cited. The
  list appears once the restaurant records are published.

## 2026-11-28 20:54 — The buildings behind a count

- When the map shows records filed against buildings (HPD violations and complaints, housing court
  cases, evictions, DOB violations, complaints and filings, ECB, sales), a selected tract or ZIP
  code's panel now names the buildings behind the count: the ones with the most HPD violations, or
  the busiest by every record, in the last 36 months, each linking to its building page. Owners
  are not named here.

## 2026-11-28 20:50 — Findings: patterns nobody asked about

- A nightly scan (`bun pipeline discover`) compares every neighborhood's monthly records with its
  own earlier share of the city and keeps only shifts and unusual months that hold on months they
  were not found in, at a 5% false-discovery rate. Citywide one-month jumps are labelled as
  changes in the records. Findings wait for review until approved.
- The Brief shows the top published findings under "Found", each opening its data on the map.
  Every finding has its own page at /f/{id} with its evidence, how sure we are and what it does
  not show, a share image, and a list at /findings that keeps retired findings.

## 2026-11-28 20:50 — Landlord networks

- Buildings owned through different LLCs are now grouped into landlord networks, from HPD's
  registrations: owners that share a name, an owner's own business office, or a head officer.
  About 11,800 networks cover some 55,000 lots and 1.1 million homes. People's names are used
  only as hidden, salted keys inside the build and never shown or published; a business address
  that may be a home is withheld. One- and two-family homes, co-ops, condominiums, public owners
  and trustee banks are never included, and a firm's address that serves many owners links nothing.
- Building pages show the lot's network: what links this lot, and the network's largest lots.
- A network page at /o/{id} lists every lot with the evidence that links it, the owner names on
  its lots, and where its lots are. "Show its lots on the map" draws them as rings, sized by homes.
  Network pages are not offered to search engines, and each has a link to report a wrong grouping.

## 2026-11-28 20:49 — Letter grades beside restaurant violations

- A place's restaurant inspection panel now also shows the letter grades posted there: the share
  of graded inspections that got an A against the city's, and A, B, C and pending as one bar for
  here and one for the city. Fewer than ten graded inspections give counts, not a share.
## 2026-11-28 20:47 — Places side by side

- Asking Ask to compare places ("rent in Astoria vs Long Island City", "evictions in Brooklyn vs
  the Bronx") lays them out side by side, the same as shift-clicking them, with the gap between the
  highest and the lowest. A rent gap within the combined margin of error is called no clear
  difference; counts are called totals, not rates. Hover a row to find the place on the map.

## 2026-11-28 20:42 — Answers over time

- A question about a dataset over time ("how have evictions in Brooklyn changed since 2018") gets
  its own layout: the count every full year as a line, the city's shape dashed beside it, and the
  change from the start year with whether it beats chance. A lasting change in level is marked
  only when it stands well clear of the usual swings; a dip that came back is called that, and a
  shift the whole city shares is flagged as possibly citywide or a change in recording.
- A dataset question that asks about change but names no start year now reads the last five
  full years, and says so in the assumptions. Count answers offer "How it changed since" as a
  follow-up view.
- A rent change answer about a place draws the typical tract every survey year, here and in the
  city, with the asked years on a faint band.

## 2026-11-28 20:36 — The panel leads with what you asked about

- Selecting a place while the map shows a dataset ("food safety ratings in Bed-Stuy") used to
  lead with rent. The panel now leads with that dataset: the count here this year against the
  typical place, the change on the year before tested against chance, where the place stands
  among every place of its kind, the count over time against the typical place nearby and
  citywide, and the categories behind it (critical and not critical violations, for
  restaurants) against the city's mix. Rent follows lower down, as context. It works for a
  tract, a neighborhood or a ZIP code.

## 2026-11-28 20:32 — Ask ranks a dataset at its own level, and streams without delay

- "Which Bronx ZIP codes had the most 311 requests" ranked rent change by tract, because the
  ranking only knew tract-level datasets. A dataset drawn by neighborhood or ZIP code is now ranked,
  outlined, framed and counted at that level, and a focused borough becomes its ZIP codes.
- Ask's streamed steps could arrive all at once with the answer, held back by a compressing
  proxy. The stream now opts out of transforms and sends its first line at once.

## 2026-11-28 20:28 — Two measures, area by area

- An Ask answer that compares two datasets ("do evictions track rent increases") gets its own
  layout: one dot per area, placed by rank on both measures, with the rank correlation in words.
  Hover a dot to read both values and find the area on the map; click to select it. Ties (common
  for small counts) spread across the ranks they share.
- Joined questions that pick areas ("evictions where rent rose most") use the Comparison layout:
  the picked areas against every other area.

## 2026-11-28 20:30 — Compare over time

- Compare now draws every compared place's median rent over time on one chart, each line with its
  90% margin as a faint band. Where the bands overlap, the survey can't tell the places apart that
  year. Top-coded years are hollow dots with a "+". A pointer or the arrow keys read every line at
  a year, and a click moves the map there.

## 2026-11-28 20:27 — The timeline follows a selected neighborhood

- With a neighborhood or ZIP code selected, the timeline's rent lane is now that place's own median
  with its margin band, not the city's. A neighborhood's count lanes are summed over its tracts; a
  ZIP code shows rent only, since counts aren't mapped to ZIP codes yet.

## 2026-11-28 20:24 — Neighborhoods and ZIP codes get a full side panel

- Selecting a neighborhood or ZIP code on the map used to show one sentence. The side panel now
  shows where it stands among every place of its kind on the map's own key (with its margin),
  its rent over time with the 90% band against the city's typical place, and for neighborhoods
  its counts across datasets summed over its tracts, each against the median neighborhood with
  a sparkline. Neighborhood medians start with 2016–20, so the chart adds the neighborhood's
  typical tract and the city's back to 2005–09 for the long view.
- Year labels on trend charts no longer collide at the ends.

## 2026-11-28 20:19 — Sparklines show the typical tract

- In a tract's "Across datasets" list, each count's sparkline now carries the median tract as a
  faint dotted line on the same scale, and a short tick at the map's year, so the "×" beside it
  reads as a history: a restaurant block that was ordinary until 2021 and has run far above since.

## 2026-11-28 21:05 — The table draws its margins

- The Table view starts each row with its map color (dotted when the change is within its margin,
  hatched with no estimate), and ends it with the value as a dot and its 90% margin as a whisker on
  one axis from the 1st to the 99th percentile. A change within its margin is a hollow dot with a
  dashed whisker; a value past either edge is an arrow. Sorting by the biggest rises now shows at a
  glance which ones the survey can't tell apart from small ones.

## 2026-11-28 20:50 — Where records rose or fell

- A dataset on the map (HPD violations, crime complaints, 311 and the rest) can show change as
  well as counts: "Change since 2019" in its legend colors each area by the percent change in the
  same diverging colors as rent. A change is dotted when it is within what chance alone would give
  at 90% (for counts a and b, a gap under 1.645 √(a + b)), so a quiet tract going from 4 to 8 does
  not read as a surge.
- The default baseline is five years back, moved to 2019 when that would land on 2020 or 2021,
  whose counts the pandemic pushed down.

## 2026-11-28 20:35 — The typical place over time

- Each lane of the records strip on place pages carries a thin line for the typical place of the
  same kind, year by year, on the same scale as the bars, so a place running above or below
  typical shows across the whole history, not just last year. The readout gives it after a slash.
- "Against typical" is bright exactly when the printed ratio is 2× or more, or 0.5× or less.
- The ranked list under an Ask answer can start after the rows the answer already shows.
- On the map, a tract's "Across datasets" list gives each count against the median tract the same
  year ("1.7×").

## 2026-11-28 20:06 — Ask answers take the shape of the question

- While Ask works, its steps stream in as plain words ("Reading the question",
  "Looking up “queens”"), newest brightest. No extra model calls; the JSON route is
  unchanged for the eval runner.
- Each answer is laid out from a small typed set, picked from the view it opens: **Answer** (the
  place against its borough and the city, and where its middle half of tracts sits on the city's
  range), **Ranking** (the top three with bars; hover a row to find it on the map, click to select),
  **Change** (then and now, a slope against the city, and how many tracts changed beyond their
  margin), **Comparison** (near and away from NYCHA side by side) and **Nearest data** for refusals.
  Every number is computed in the browser from the data the map draws.
- Follow-ups are views: "Where it's highest", "How rent changed since 2010", "All of Brooklyn" open
  at once with no model and no cost, and get their own answer. Questions a model wrote still ask.
- The map frames the answer's place when it arrives. Parts enter one after another (35 ms apart,
  fade only under reduced motion).

## 2026-11-28 20:25 — Compare shows the margins

- Compare (shift-click a second area) draws each area's median rent as a dot with its 90% margin
  of error as a whisker on one shared axis, then says in a sentence whether the gap is clear of the
  combined margin. Rent change gets the same plot around zero; a change within its margin is a
  hollow dot with a dashed whisker.
- Record counts in Compare read as rows: the dataset's name across, then each area's count with a
  bar against the largest in the row. The Difference column is gone, so three or four areas fit.
- Compare leaves out lists of places and infrastructure (tax lots, subway stations, bike docks,
  trees) and keeps the twelve record types with the most activity.

## 2026-11-28 20:10 — Records against the typical place

- On tract, neighborhood and ZIP pages, the records strip has an "Against typical" column: the
  last full year's count as a multiple of the typical place of the same kind ("6.2×"), with a bar
  on a doubling scale centered on 1×. Twice or half typical and beyond is drawn bright.
- The rent chart's readout keeps "ZIP" upper case.

## 2026-11-28 19:58 — Where a place stands, and rent against its neighborhood

- Tract, neighborhood and ZIP pages open with "Where it stands": the place's median rent and its
  change after inflation, each placed among every place of its kind on the map's own color key. A
  rug of the city's percentiles shows where places crowd, a bracket shows the 90% margin of error,
  and the sentence beside it says how far that margin lets the percentile move ("anywhere from the
  24th to the 59th"). Top-coded estimates are open above; changes within their margin are dashed.
- The rent chart now draws the neighborhood (dashed) and the typical place of the same kind
  (dotted) behind the place's own line. Point at it, or focus it and use the arrow keys, to read
  every line at one estimate, with how much higher or lower the place is.
- Building pages show the same comparison lines and standing for the building's tract.
- The map legend doubles as a histogram: a short bar over each color class says how many areas are
  in it, so an empty class reads as empty.

## 2026-11-28 19:21 — Every page ready for search engines and link previews

- Every building, tract, neighborhood and ZIP page has its own title and description written from
  its data (address, building type, homes, violations since 2010, the tract's median rent), a
  canonical URL, and Open Graph and Twitter cards. The owner is named only where the page names it:
  never for one- and two-family homes.
- Pages describe themselves to search engines with schema.org data: the building as an apartment
  complex or home with its address and coordinates, places with their parent neighborhood, rent as
  a Dataset with its years and source, and a breadcrumb trail.
- Each page gets its own share image, drawn at the edge by a separate Worker (apps/og) and cached:
  the address or place, three figures and a small chart in the map's colors.
- /sitemap.xml indexes every page: static pages, all tracts, neighborhoods and ZIPs, and building
  pages in shards of 45,000 that `bun pipeline buildings:build` now writes. /robots.txt points at it.
- New /places page lists every neighborhood and ZIP code by borough. Building pages list the other
  lots on their block, and place pages list nearby tracts, neighborhoods and ZIPs.
- A shared map link names what it shows ("Median rent in 2020 by neighborhood") and its canonical
  URL drops the camera, so panning never makes a new page. Typed questions are not indexed.
- 1-00835-0041 style lot numbers redirect to /b/1008350041.
- Staging stays out of search: nothing is indexable until SITE_ORIGIN and INDEXING=on are set.

## 2026-11-28 18:58 — Building and place pages from the map

- A searched address now shows its building at the top of the right panel, with its tax lot. Click
  it to open the building page (owner, violations, permits, sales and evictions since 2010). It
  appears only where building pages are published.
- A tract, neighborhood or ZIP in the right panel links to its own page ("Open the tract page").
- New `bun pipeline index:binbbl`: building (BIN) to tax lot (BBL) for about 1.08 million
  buildings, in 1,292 small files, so finding an address's lot costs one request of a few kilobytes.

## 2026-11-28 23:59 — Building pages, and pages for every tract, neighborhood and ZIP

- Every tax lot has its own page at /b/{BBL} (for example /b/1008350041). It names the building,
  its owner of record, homes, year built and floors, then shows every HPD, DOB and ECB violation,
  complaint, permit, filing, sale, eviction, housing court case and 311 request filed against it,
  month by month since 2010, as one strip. Point at the strip or use the arrow keys to read a month.
- The page sets the building in context: rent in its tract with the margin of error drawn as a
  band, the owner's other buildings, and the most active buildings nearby.
- Owners are shown for buildings with three or more homes and for companies and agencies. One- and
  two-family homes, usually owned by a person, are not named or linked.
- Tracts (/t/{GEOID}), neighborhoods (/n/{NTA}) and ZIP codes (/z/{ZIP}) get the same page: rent
  with its margin, records year by year against the typical area, the busiest buildings, and the
  tracts a neighborhood holds.
- These pages are rendered on the server, so they open fast and can be linked and indexed.
## 2026-11-28 19:45 — About 390 more datasets from the inventory's tier 2

- Every tier 2 dataset in the inventory that has a place (coordinates, a lot, a building or a ZIP)
  is now counted by tract, neighborhood and ZIP, by month or year and by up to six categories:
  city and state licenses, inspections, permits, facilities, schools, health programs and more.
  Configs are generated from the inventory, so adding the next tier is a rerun, not new code.
- The catalog loads as a small index, with each dataset's details fetched when you open it.
- Staging now reads all of it from R2.

## 2026-11-28 18:52 — Tier 2 datasets in links, Ask and Around; fixes

- Dataset ids can now be hyphenated slugs up to 32 characters (tier 2, such as
  dob-safety-violations), so those datasets work in shared links, the Measure chip, Ask's catalog and
  the Around index. Before, links dropped them and Around left them out.
- Escape during Present ends Present only; it no longer also clears the place the step focused.
- Casefile steps name every selected area: a compare reads "Astoria (Central) vs Long Island City",
  and a neighborhood or ZIP step no longer says "New York City". A step waits for place names to
  load instead of being labeled with a raw id.
- Going back to a Casefile step, presenting it, or opening a report section now restores that view
  exactly: a place focus, year or question left over from the current view no longer carries into it.

## 2026-11-28 18:50 — Around for neighborhoods and ZIPs, and the nearest NYCHA

- Right-click works at every level now, not only on tracts. A neighborhood's counts are the exact
  sum of its tracts. A ZIP shows datasets published by ZIP (311 requests) exactly; tract datasets
  are summed over the tracts whose center is in the ZIP and marked ≈, and the menu says so.
  Picking a dataset from a neighborhood or ZIP focuses that area and draws the dataset tract by tract
  inside it.
- A tract's Around menu names its nearest NYCHA development and how far it is, or the development it
  is part of. Click it to open the development.
- Compare now lists every dataset's count for compared neighborhoods and ZIPs too, not only tracts.
- `bun pipeline index:around` builds the tract, neighborhood and ZIP files in about a second. The app
  still reads an older tract-only index.

## 2026-11-28 18:46 — Compare neighborhoods by name

- Typing two to four neighborhoods with "vs", "versus" or "compare" ("Astoria vs Long Island City",
  "rent in east harlem versus lic") now opens them side by side, the same as shift-clicking them:
  the map switches to neighborhoods, frames them all, and the right panel shows a column for each.
  A neighborhood split into several areas (Astoria (Central) and Astoria (East)) brings each part
  while they fit in four columns; otherwise each name brings its first part, named in its column.

## 2026-11-28 20:20 — Deep analysis

- Next to Ask there is now Deep (⌘⇧↵). Ask plans two to five views that together answer a
  bigger question ("Is Bushwick gentrifying?": rent level, rent change, sales, evictions and permits
  there). Our checks validate each view like any Ask answer, and the report lists them with
  headlines whose numbers come from each view's own data. Click a section to show it on the map;
  "Open as case" turns the report into Casefile steps, and Present steps through them. About 5 to 30
  seconds and under a tenth of a cent a report, under the same monthly cap.

## 2026-11-28 20:05 — Brush the timeline

- Drag across years on the timeline to compare its two ends: with rent on the map, it switches to
  rent change from the first year to the last (snapped to the nearest years with five years
  between them); with a dataset on the map, it jumps to the last year. A click still picks one year.

## 2026-11-28 19:55 — Steps for every Ask answer, and Present

- An Ask answer now lists its steps in plain words: how sure Ask was that it is a data
  question, which dataset and ranking it chose and how sure it was, where the place came from, or,
  when the question needed a closer reading, each catalog search and place lookup it made and whether our
  checks accepted its answer the first time.
- Present: the Case tab's Present button replays the case one step at a time over the map, with
  arrow keys or the ← → buttons. Stepping never adds steps; Done or Escape ends it.

## 2026-11-28 19:40 — Overview and Breakdown

- When a dataset with kinds colors the map (311 by complaint type, NYPD complaints by severity, sales
  by building class and so on), the right panel has Overview and Breakdown tabs. Breakdown shows the
  dataset's largest kinds as bars for the place in view, with the change on the year before; click
  a kind to color the map by it, and click it again to go back to all kinds.

## 2026-11-28 19:30 — Compare

- Shift-click a second area (up to four) to compare them. The right panel splits into a column per
  area plus a difference column: median rent with its margin of error, and every dataset's latest
  count in each tract, largest first. A rent difference smaller than the two margins combined says
  "no clear difference" instead of a gap. The compared areas stay lit on the map, the Where chip
  reads "Tract 419 vs Tract 61", and shift-clicking a compared area takes it out.

## 2026-11-28 19:15 — The Brief, and datasets on their own years

- The opening view starts with a Brief: the biggest real changes in the data, each written as a
  question with its number worked out from the published data ("Evictions rose 14% in 2025. Where
  are there the most?"). One click opens that question on the map. Follow keeps a card at the top in
  this browser.
- A dataset on the map now uses its own latest full year (or the year you ask for), not rent's
  latest year, so "DOB violations in 2025" shows 2025. The When chip lists that dataset's years and
  marks the current year as "so far".
- A ranked dataset question no longer lists the same tracts twice in the right panel.

## 2026-11-28 19:05 — The Casefile

- The left panel is now the Casefile, with three tabs. Case lists every step of the current
  investigation: each typed question, Ask answer, chip change and Around pick, labeled in plain
  words. Click a step to go back to it exactly; open its details to see how it was made (and, for
  Ask, which model read it and what it cost); remove steps you don't want. Save case keeps it under a
  name in this browser, and Saved lists those cases. Data is what the rail used to be: lens,
  geography and every layer.

## 2026-11-28 18:55 — Around: right-click a tract

- Right-click any tract to see what is there: every dataset's count in that tract for the latest
  full year, with the change on the year before, largest first (311 requests, rodent inspections,
  HPD violations, tax lots, street trees and so on). Pick one and the map switches to that dataset
  with the tract open. The menu also opens the tract, focuses its neighborhood, or shows rent there.
- The counts come from a new "around" index (`bun pipeline index:around`): one small file per tract
  built from the published cubes, so the menu costs one request.

## 2026-11-28 18:40 — The Lens bar: the question as chips

- The line under the search box is now a row of chips that read like a sentence: Measure, Where,
  When (and Rank, and the NYCHA steps when a question has them). Each chip opens a menu: Measure
  lists rent and every mapped dataset by domain with a filter, plus a dataset's kinds; Where lists
  the city, the five boroughs and any neighborhood by typing; When lists the years, or the baseline
  and end for a change. Each chip has a × that resets it. A NYCHA step's chip switches between
  within 400 m, inside, over 800 m from, and near vs away.

## 2026-11-28 18:25 — Ask: questions the parser can't read

- Ask is live in the search bar. Questions the local parser reads instantly ("rent in bushwick",
  "crime in bushwick") still need no server. Anything else, or any question sent with ⌘↵, goes to
  Ask: a decision model (about $0.00007 a question, 150 to 600 ms) picks a
  dataset, ranking, NYCHA relation and view from our own lists. Only when it is unsure does a small
  model (about $0.0008 a question, 3 to 6 s) look things up and fill in the same
  checked form.
- The answer opens the view and an answer card at the top of the right panel. The headline's numbers
  are filled from the map's own data, never from a model; a headline with any other number is
  rejected. "How we got this" shows which model read the question, how long it took and what it cost.
- Questions about a private person, advice and predictions ("is Bushwick safe"), places outside NYC
  and anything that is not a data question get one sentence and the closest datasets instead.
- A hard spend cap: $15 a month, spread evenly over the days left, with per-session and per-IP shares
  so no single visitor can use up a day. Repeat questions come from a cache at no cost.
- A ranking question about a dataset ("where do people get evicted the most") now ranks that
  dataset's tracts, not rent.
- A ranking word alone no longer counts as understood, so it goes to Ask instead of quietly showing
  rent.

## 2026-11-28 20:00 — Categories, and the rest of tier 1

- When a dataset colors the map, a Category menu beside its name in the legend switches between its
  categories: NYPD felonies, misdemeanors and violations, 311 by complaint type, DOB violations by
  type, sales by building class and so on. "felonies in bushwick" opens on felonies directly. The
  caption names the category.
- Merged the rest of the data thread's tier 1 work (label fixes, snapshot handling for liquor
  licenses, corrected shooting coordinates).

## 2026-11-28 19:40 — Phone: layers and a strip that fits

- Phones get a Layers button next to "Near me" (use my location). It opens the rail as a full-screen
  sheet with every lens, geography and dataset, and Done closes it.
- The instrument strip drops the scale bar on phones so Map / Table and Flat / 3D always fit.

## 2026-11-28 19:30 — Thirty datasets on the map

- Every dataset the data thread ingested is now in the app (merged from data/tier1): NYPD
  complaints, shootings and arrests, collisions, restaurant inspections, business, liquor and
  cannabis licenses, DOB violations, complaints, filings and permits, PLUTO lots, property sales,
  Citi Bike and subway ridership, rodents, bed bugs, trees, storefronts, child care, energy and more.
- Layers in the rail are grouped by domain (Housing, Buildings and land, Safety, Transit and
  streets, Business and jobs, Health and environment, 311), each opening to its datasets.
- Ask about a dataset without rent ("crime in bushwick", "rats in harlem", "crashes in queens") and
  that dataset colors the map: its count per tract, neighborhood or ZIP for the latest full year,
  in its own scale. The panel opens with its total, the change on the year before, its trend and the
  areas with the most. Add "rent" to the question to see it as rings over rent instead.
- The first page no longer carries every dataset's description: only rent, boundaries and NYCHA are
  inlined, and the rest load when a question needs them.

## 2026-11-28 19:05 — A contrast pass over every control

- Timeline: play, previous and next are 26 px framed buttons with drawn arrows, play is filled, the
  shown period is bright, and each says what it does on hover. Space plays or pauses when the
  timeline has focus.
- Rail tabs, section headings, lane names and the parse line's editable values are brighter; the
  chart toggles (After inflation / Nominal, sort) are framed switches like the map's.
- Folded dossier sections show a ▸ so they read as openable.
- The map's switches fit on laptop widths ("3D" instead of "3D relief", tighter spacing), with hover
  hints on each.

## 2026-11-28 18:55 — Controls you can find

- Map / Table and Flat / 3D relief are framed switches with the chosen side filled, instead of
  faint text. The compass is a framed button that says what it does on hover.
- "What is this number?" is a framed button with a ? mark next to the legend.
- On narrower screens the instrument strip drops the coordinates and bearing text first, so the
  switches never fall off the edge.

## 2026-11-28 18:45 — The address index is on Cloudflare

- All 967,870 address points are loaded into the production D1 database and answer searches there.
  The load wrote about three rows per address (the row, the search index and the location index),
  which the loader's notes now say. The app on your Mac still reads the identical local copy until the
  API Worker is deployed.

## 2026-11-28 18:35 — Address search on our own index

- NYC's 967,870 address points (City Planning's CSCL, NYC Open Data) are joined to their 2020 tract
  and neighborhood and indexed for full-text search. Typing an address now shows up to 8 matches as
  you type, each with its neighborhood; arrow keys and Enter pick one, and the map goes straight to
  its tract with a pin. "5th av", "w 55th street" and Queens numbers like "10-38" all match.
- The search and locate API (/api/v1) is a small Hono app that reads D1 in production and the same
  SQLite file locally. NYC GeoSearch stays as the fallback.
- The D1 load is split into 13 files of 80,000 rows, with a loader that remembers progress.

## 2026-11-28 18:20 — Nothing from the map shows through the panels

- Map labels could spill out of the map onto the command bar and both side panels. The map stage
  now clips everything it draws, labels included, and the command bar sits above it.
- Neighborhood and borough labels are white with a crisp dark outline instead of a soft glow, so
  they read on the palest and the darkest tracts and no longer look like shadows.
- The parse line stays on one line on wide screens instead of wrapping over the map, and the
  legend's scale has room for every break.

## 2026-11-28 18:15 — A question about NYCHA shows NYCHA

- "nycha" alone no longer paints a rent heat map behind the developments: every tract is one quiet
  gray, textures are off, and the blue developments are the subject. Rent colors return only when the
  question asks for a measure, such as "rent around it". The legend says so.

## 2026-11-28 18:10 — Every view explains itself

- A one-line caption docked above the map says what it shows right now, for example "Lit: 804
  tracts within 400 m of a NYCHA development, colored by median rent, 2020–24. Gray: every other
  tract. Blue shapes: NYCHA developments."
- The legend gains a key line for everything else on the map: NYCHA development shapes, gray for
  outside your question, outlined top or bottom tracts, overlay rings and what they count, lined
  (top-coded) and hatched (no estimate) tracts.
- NYCHA shapes are easier to see and show their name, apartments and NYCHA rent on hover.
- A new question starts from rent alone: layers turned on for an earlier question no longer linger.
- The map starts drawing sooner after the page loads.

## 2026-11-28 18:00 — Questions that build on each other, starting with NYCHA

- NYCHA developments are a new dataset: 216 mapped developments from NYCHA's own map, joined to the
  Development Data Book (apartments, residents, and NYCHA's average income-based rent). Each tract
  knows how much of its land is NYCHA and how far it is from the nearest development.
- Questions now stack. "nycha" puts the developments on the map and opens their dossier; a
  follow-up like "rent around it" becomes step 2: tracts within 400 m of a development stay lit,
  the rest of the city recedes, and the dossier compares them with tracts that are mostly NYCHA
  land, tracts over 800 m away, and the whole city, by borough and over time.
- The steps show under the command line, numbered, each with a remove button, and live in the URL
  in the same shape AI search will produce. "inside", "away from" and "compare" work as follow-ups.
- Click a development's shape for its dossier: apartments, residents, NYCHA's rent, and the tracts
  nearest to it with their market rents.

## 2026-11-28 17:55 — 29 more datasets (data only, not yet on the map)

- New on NYC Open Data and the state's portal, each by 2020 census tract, neighborhood (NTA) and
  ZIP, by year and month, with categories: business licenses (tobacco and e-cigarette dealers are
  their own categories), cannabis licenses (ZIP only), NYPD complaints (felony, misdemeanor,
  violation, since 2006), 311 requests by complaint type (since 2020), motor vehicle collisions
  (crashes, injuries and deaths, pedestrians and cyclists), restaurant inspection violations,
  DOB violations and DOB complaints by type, PLUTO tax lots (lots, homes and floor area by land
  use), property sales with median price (since 2016), subway ridership by payment method and
  Citi Bike trips (2025 on).
- Also: rodent inspections, bedbug filings, HPD housing litigations and tenant complaints,
  shootings, arrests, liquor licenses, DOB ECB violations, certificates of occupancy, DOB job
  filings and permits from the older BIS system, storefront vacancy, the 2015 street tree census,
  DCWP inspections, child care programs, and large buildings' energy use (Local Law 84).
- One shared pipeline does all of them: pulls are gated on each source's update stamp and only
  re-pull the years whose rows changed, counts are aggregated by the portal, and locations are
  placed on the same shapes the map draws. Person-name fields are never downloaded.
- They are in the catalog and each place's Sources list now. Map layers for them come next.

## 2026-11-28 17:50 — Addresses and streets

- Type an address ("450 Grand St Brooklyn"): NYC's own geocoder finds it, the map flies there and
  drops a pin, and the tract under it opens with every dataset. Only the typed address is sent.
- Streets now draw as faint hairlines from a self-hosted Protomaps extract of the city
  (OpenStreetMap data, credited in the instrument strip), so the map reads at street zoom.

## 2026-11-28 17:40 — Affordable housing and building permits

- Two more real datasets from NYC Open Data: affordable housing units started under Housing New
  York (by project start year, since 2014) and DOB NOW building permits issued (since 2017), both by
  2020 tract. The pipeline now picks each source's tract vintage by which one places more counts.
- Both appear in Layers, as rings over rent, in the lanes, and in each place's dossier. Asking about
  "affordable" or "permits" turns them on.
- A tract's or neighborhood's dossier and lanes no longer show citywide 311 totals as if they were
  local; 311 is published by ZIP.

## 2026-11-28 17:35 — Thirteen more datasets (data only, not yet on the map)

- New on NYC Open Data and the state's portal, each by 2020 census tract, neighborhood (NTA) and
  ZIP, by year and month, with categories: business licenses (tobacco and e-cigarette dealers are
  their own categories), cannabis licenses (ZIP only), NYPD complaints (felony, misdemeanor,
  violation, since 2006), 311 requests by complaint type (since 2020), motor vehicle collisions
  (crashes, injuries and deaths, pedestrians and cyclists), restaurant inspection violations,
  DOB violations and DOB complaints by type, PLUTO tax lots (lots, homes and floor area by land
  use), property sales with median price (since 2016), subway ridership by payment method and
  Citi Bike trips (2025 on).
- One shared pipeline does all of them: pulls are gated on each source's update stamp and only
  re-pull the years whose rows changed, counts are aggregated by the portal, and locations are
  placed on the same shapes the map draws. Person-name fields are never downloaded.
- They are in the catalog and each place's Sources list now. Map layers for them come next.

## 2026-11-28 17:30 — Superlative questions

- "cheapest rent in queens", "where did rent rise most", "most expensive tracts in harlem": the map
  focuses the place, frames and outlines the ten highest or lowest tracts, and the dossier opens with
  that ranked list. For change questions, only clear changes count.

## 2026-11-28 17:20 — Fix: "Cannot read properties of null (reading 'useRef')"

- The crash came from the dev server: the new Table view pulled in a library Vite had not
  pre-bundled, so it re-bundled while the page was open and the page ended up with two copies of
  React. Every library the app imports is now pre-bundled at start, React is deduplicated, and a
  test fails if a new import is missing from that list.
- If anything does crash, the page now says what broke and offers Reload, in the app's own style.

## 2026-11-28 17:15 — Table view and smoother panels

- A Map / Table switch in the instrument strip. The Table lists every tract (or only the focused
  place's) with its rent, margin and change, sortable by any column, virtualized, and driven by the
  keyboard. Hovering a row outlines the tract on the map; Enter or a click opens its dossier.
- The dossier fades in when its subject changes, and "What is this number?" opens from its link
  instead of appearing at once (both kept short, and opacity only under reduced motion).

## 2026-11-28 17:05 — Gates, phone layout and the decision records

- The local gates run with `bun run gates`: lint, the token rule (no raw colors or durations outside
  the design tokens), types, tests, palette lightness checks, a secret scan and a licence scan. All
  pass. The CI workflow is written but will not run until the repository can push again.
- The secret scan caught Cloudflare hostnames and bucket names in the spike write-ups; the copies in
  docs/spikes are redacted.
- Phone layout: the parse line and legend are compact, and the map fills the space above the sheet.
- Ten decision records (docs/adr) seed the architecture choices, a PR template and CODEOWNERS.

## 2026-11-28 16:50 — Focus on a place, and dossiers you can explore

- Naming a place in the command line now focuses the map on it: "rent price in bed stuy" frames
  Bedford-Stuyvesant (both of its NTAs), outlines it in white, and pushes every other tract down to
  gray at matched lightness. Boroughs work the same way, and Escape clears the focus.
- Common nicknames are understood: Bed-Stuy, LES, UES, UWS, FiDi, LIC, Wburg and others.
- The focused place gets its own dossier: plain-language takeaways (how its typical tract compares
  with the borough and the city, how fast it rose, how many changes are clear), a trend chart of its
  typical tract against the borough and city with the middle half of its tracts as a band, an
  After inflation / Nominal toggle, and a click on the chart moves the map's year.
- "Rent across its tracts" is a histogram against the whole city; drag across it to outline those
  tracts on the map while the rest of the place recedes.
- A ranking strip of every neighborhood with this one marked, the neighbors above and below it, and
  its tract list; hovering a row outlines that tract on the map.
- HPD violations, evictions and 311 counts summed for the place, with sparklines, and the lanes
  under the map switch to the place's own numbers.
- A selected tract's dossier now charts its rent path with its margin band against its
  neighborhood and the city. The city dossier adds a brushable histogram of every tract and the
  neighborhoods at the top and bottom, each one click from focus.

## 2026-11-28 16:40 — HPD violations, evictions and 311

- Yearly counts pulled from NYC Open Data, aggregated by Socrata: HPD housing code violations by
  2020 tract since 2010, residential evictions by marshals since 2017 (moved from 2010 tracts by
  housing units; 93.6% of counts placed), and 311 requests by ZIP since 2010.
- Turning a dataset on in Layers draws it as rings sized by count over rent in gray, and adds its
  lane under the map. A /catalog page lists every live dataset with its coverage and licence.

## 2026-11-28 16:30 — The workspace draws real rent

- The landing page is the docked console from the approved prototype: command line, map stage with
  its instrument strip, legend, timeline lane and the city dossier. Level 0 hides the rail.
- The map draws all 2,325 census tracts (2020 boundaries, clipped to the shoreline) colored by rent
  change after inflation, 2006–10 to 2020–24. Changes inside their margin of error are gray with a
  dot texture; top-coded tracts are lined; tracts with no estimate are hatched.
- The city dossier states the real headline: the typical tract rose +18.6% after inflation; 888
  tracts rose a clear 15% or more. "Largest clear rises" and borough rows come from the data.
- Hover shows each tract's value and margin; click opens its dossier with its whole rent path,
  borough, neighborhood and the five tracts with the most similar rent path since 2010.
- The command line understands neighborhoods, boroughs, tract numbers, years and words like
  "change", "rent", "3d" or "nominal", and shows how it read the question as an editable line.
- Flat and Relief (3D) views, compass with [ and ] rotation, scale bar and cursor coordinates.

## 2026-11-28 16:15 — Rent cubes, breaks and profiles

- Tract values on 2020 boundaries for 2000, 2005–09 and every ACS 5-year release from 2006–10 to
  2020–24. Earlier boundaries are moved onto 2020 tracts by housing units and labelled.
- Three dollar bases (2025 dollars by all-items CPI, by rent CPI, and nominal), so the inflation
  toggle is a fetch, not a recalculation.
- Neighborhood (NTA) and ZIP cubes, class breaks for each lens, and one profile file per tract.

## 2026-11-28 16:12 — Boundaries and map tiles

- Shoreline-clipped 2020 census tracts and borough lines from NYC City Planning, NTAs, and ZIPs
  clipped to the shoreline, each built into one PMTiles file and served tile by tile.
- A place index for search and the dossier, and map labels for boroughs and neighborhoods.

## 2026-11-28 16:10 — Rent history in the warehouse

- 448,000 rent observations from 15 sources imported from the rent-map lab into the warehouse
  layout, each with the year its dollars are in and flags for top-coding and missing estimates.
- Publishing writes immutable hashed files first and the manifest last, so a failed publish never
  breaks the live version. Rollback points a dataset back at an earlier version and pauses it.

## 2026-11-28 16:05 — Foundation

- A fresh repository: Bun workspace, MIT licence, contributing and security guides, data source
  licences, and the contracts every part of the app is built against (data schema, cube format,
  manifests, URL state, design tokens and palettes).
