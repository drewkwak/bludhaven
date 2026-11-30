// C6: public restrooms on the map. Kept out of palettes.json so the colors ship only with the map.
// The verdict tones as elsewhere (color.stylex better, typical): open now, can't tell; closed now
// is the map's quiet dot, and a restroom the city lists as closed is a hollow ring.
export const restroom = {
  /** By RestroomTone: 0 open now, 1 can't tell, 2 closed now, 3 listed closed. */
  tone: ["#9fd6a8", "#e6d39a", "#8b97a5", "#5f6b79"],
  picked: "#ffffff",
  casing: "#13181e",
};
