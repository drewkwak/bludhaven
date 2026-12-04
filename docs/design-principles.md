# Design principles

Pier is a dense tool for reading city records, laid out like a calm desktop app: panes float on a dark
window, controls are soft capsules, and the map stays the stage. Every screen is checked against these
rules before it ships. The values live in `packages/ui/src/tokens/`, and the shared parts live in
`packages/ui/src/`.

1. **Nothing touches.** Panes float on the window with a gutter (`shape.gutter`) on every side,
   including under the header. On a phone, panes run edge to edge instead.
2. **Highlights are bigger than their text.** Text keeps the column's left edge, and a hover or
   selected fill reaches about 10 px past it on each side. Rows are at least 36 px tall.
3. **One left edge per pane.** Headings, captions and rows start at the same x position. Text under a
   tab strip starts where the first tab's word starts.
4. **Shape says what it is, and corners nest.** Pane `radiusLg`, card `radiusMd`, control `radius`,
   and anything you choose between is a capsule (`round`). An inner radius equals the outer radius
   minus the gap. Corners are continuous (squircle) where the browser supports `corner-shape`, while
   circles and capsules keep round arcs.
5. **One look for "chosen".** Selected items get `color.select` and `depth.lift`. Ice blue is only
   for keyboard focus and links.
6. **Layers, not lines.** There are four depths: the window, panes, cards and wells inside panes, and
   glass only over the map. Space and depth separate things. Rules are kept for tables of figures,
   and there are no colored left-border accent boxes.
7. **Motion carries you.** Lists, tab strips and chip rows share one sliding highlight (`useGlide`).
   Changes fade or settle in 150–260 ms (`motion`). Frequent and keyboard actions stay instant, and
   reduced motion turns movement off.
8. **Sentence case, real capitals, few words.** Labels start with a capital, even when the data is
   lowercase, and there are no spaced capitals. Copy stays short (G17).
9. **Answers, not inventory.** A panel leads with the answer to one question people actually ask.
   Panels that answer nothing are removed, not restyled.
10. **Color means something.** The interface is graphite. Mint means better, amber typical, coral
    worse, and ice means interactive. There is no decorative color.
11. **Things in a row share one center line.** Items side by side are centered on the same line, and
    text of different sizes in one line shares a baseline.
12. **Spacing comes from one scale.** Gaps are 2, 4, 6, 8, 12, 16, 24 or 32 px. Padding inside a
    container is one step larger than the gap between its items (6 px gaps get 8 px padding), not a
    big jump.
13. **No dead space.** A panel is as big as its content, related things sit together, and leftover
    room goes to the map.
14. **Anything you can press looks pressable.** Actions are filled capsules that react on hover and
    press. Targets are 32 px on desktop and 44 px on touch screens. Underlines are for links inside
    sentences only.
15. **One of each part.** There are three buttons (solid, raised, quiet), one input, one chip, one tab
    strip, one list row and one card. A one-off style needs a reason written next to it.
16. **Hierarchy comes from size and weight.** Each panel has one title and at most three text sizes.
17. **Numbers are set for reading.** Columns of figures are right-aligned with tabular digits and the
    same precision, and units are quieter. Every number names what, where and when nearby.
18. **Every action answers within a tenth of a second.** Placeholders take the answer's final shape,
    and nothing shifts when data arrives.
19. **The map stays visible.** Overlays are small, frosted and in corners. Anything long goes in a
    side panel.
20. **Phones get their own design.** On a phone the panel is a sheet that slides up from the bottom.
    Targets are 44 px, nothing scrolls sideways, and the answer is visible without scrolling.
