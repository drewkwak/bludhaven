// C6: free help on the map (the Help layer). Kept out of palettes.json so the colors ship only with
// the map. One hue per kind, in @bludhaven/schema/help HELP_KINDS order, each at least 3:1 on the dark
// land; a place closed right now is a ring of its kind's color, not a dot.
export const help = {
  /** food, health, shelter, benefits, wifi, pets, legal, restrooms. */
  kind: ["#f0a030", "#f06b8c", "#5b9dff", "#e6d35a", "#4cc38a", "#a98bff", "#3cc8d8", "#9aa6b8"],
  picked: "#ffffff",
  casing: "#13181e",
};
