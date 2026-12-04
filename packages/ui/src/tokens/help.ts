// C6: free help on the map (the Help layer). Kept out of palettes.json so the colors ship only with
// the map. One hue per kind, in @bludhaven/schema/help HELP_KINDS order, each at least 3:1 on its
// theme's land; a place closed right now is a ring of its kind's color, not a dot.
import { ld } from "./ink";

export const helps = {
  dark: {
    /** food, health, shelter, benefits, wifi, pets, legal, restrooms. */
    kind: ["#f0a030", "#f06b8c", "#5b9dff", "#e6d35a", "#4cc38a", "#a98bff", "#3cc8d8", "#9aa6b8"],
    picked: "#ffffff",
    casing: "#13181e",
  },
  light: {
    kind: ["#b86200", "#c8325c", "#2c66cc", "#857000", "#1d8250", "#7454d0", "#0b7f8f", "#66717f"],
    picked: "#12161b",
    casing: "#ffffff",
  },
};
/** The kinds as page paint (light-dark pairs), for keys and lists. */
export const help = {
  kind: helps.dark.kind.map((c, i) => ld(helps.light.kind[i]!, c)),
  picked: ld(helps.light.picked, helps.dark.picked),
  casing: ld(helps.light.casing, helps.dark.casing),
};
