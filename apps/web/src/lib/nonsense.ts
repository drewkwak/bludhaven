// Text that reads as no words at all ("asdfgh", "qwrtzp"): the search box says it couldn't read it and
// shows what it can read, rather than sending it to the written answers, which would guess a topic.

/** A word no language here spells: five consonants in a row, or none of a, e, i, o, u, y in four letters or more. */
const NOT_A_WORD = (w: string) =>
  /[bcdfghjklmnpqrstvwxz]{5}/.test(w) || (w.length >= 4 && !/[aeiouy]/.test(w)) || keyRun(w);

/** Keyboard rows: four keys in a row along one ("qwer", "asdf", "hjkl", "lkjh") is mashing, not a word. */
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
const keyRun = (w: string) =>
  ROWS.some((r) => {
    const back = r.split("").reverse().join("");
    for (let i = 0; i + 4 <= w.length; i++) {
      const s = w.slice(i, i + 4);
      if (r.includes(s) || back.includes(s)) return true;
    }
    return false;
  });

/** Whether every word typed is no word at all. Numbers, addresses and short abbreviations never are. */
export function isNonsense(text: string): boolean {
  const ws = text.toLowerCase().match(/[a-z]+/g) ?? [];
  if (!ws.length || /\d/.test(text)) return false;
  return ws.every(NOT_A_WORD);
}

/** What the box says instead, with examples it can read. */
export const NONSENSE_NOTE =
  'Couldn\'t read that. Try an address, a neighborhood, or a question like "rats in Bushwick".';
