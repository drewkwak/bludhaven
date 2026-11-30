// "a" or "an" by sound, not by letter: "a one-family home", "a unit", "an apartment building".
// Pure, so the building page and its tests share it.

/** The article a word takes when spoken. */
export const article = (w: string) => (/^[aeiou]/i.test(w) && !/^(one\b|once|uni|use|usu|eu)/i.test(w) ? "an" : "a");
