/**
 * Names people choose (profile name, business name) end up as the sender name on emails and the
 * issuer on invoices. These helpers keep them from passing for the platform itself.
 */

/** NFKC-normalised, with control, format and bidi characters (zero-width, right-to-left marks…) removed. */
export const plainName = (name: string) => name.normalize("NFKC").replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();

/**
 * Letters from other scripts that pass for the Latin letters in the platform's name (the "А" in
 * "JustShipItАnon" can be Cyrillic), after lowercasing. Letters only: symbols and digits that pass for
 * letters are in SHAPES below, because they can also be mere separators ("Just|ShipIt").
 */
const LOOKALIKES: Record<string, string> = {
  // Cyrillic
  а: "a", в: "b", е: "e", ѕ: "s", і: "i", ї: "i", ј: "j", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x",
  һ: "h", ԁ: "d", ո: "n", п: "n", и: "u", ս: "u", ӏ: "i", "ꙇ": "i",
  // Greek
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ϳ: "j",
  // Latin variants: dotless and small-capital letters
  ı: "i", ȷ: "j", ɩ: "i", ɪ: "i", ᴊ: "j", ᴜ: "u", ꜱ: "s", ʜ: "h", ᴘ: "p", ᴛ: "t",
  // Cherokee (lowercased forms)
  "ꭻ": "j", "ꮪ": "s", "ꮋ": "h", "ꭲ": "t", "ꮲ": "p", "ꮖ": "i", "ꭵ": "i", "ꮮ": "l", "ꮜ": "u",
};

/** What can stand for each letter of the name: the letter, or a digit or symbol that looks like it. */
const SHAPES: Record<string, string> = { j: "j", u: "u", s: "s5$", h: "h", i: "il1|!", p: "p", t: "t7+" };
const esc = (c: string) => c.replace(/[\\\]^-]/g, "\\$&");
/** Each letter in turn, as itself or a lookalike (or "*", a letter from another script mixed into a Latin word), with anything that isn't a letter allowed in between. */
const PLATFORM_PATTERN = new RegExp(
  Array.from("justshipit", (c) => `[${esc(SHAPES[c])}*]`).join("[^a-z*]*"),
);

const isLatin = (ch: string) => /\p{Script=Latin}/u.test(ch);

/** The name as a reader would see it: lowercase, accents gone, lookalike letters turned Latin. */
function readerForm(name: string) {
  const plain = plainName(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return plain
    .split(/(\s+)/)
    .map((word) => {
      const letters = Array.from(word).filter((ch) => /\p{L}/u.test(ch));
      // A word mixing Latin with another script is a disguise: its other letters can stand for anything.
      const mixed = letters.some(isLatin) && letters.some((ch) => !isLatin(ch));
      return Array.from(word, (ch) => LOOKALIKES[ch] ?? (mixed && /\p{L}/u.test(ch) && !isLatin(ch) ? "*" : ch)).join("");
    })
    .join("");
}

/** Does the name contain the platform's name, however it's spaced, cased, punctuated, accented or spelled with lookalikes? */
export const mentionsPlatform = (name: string) => PLATFORM_PATTERN.test(readerForm(name));

export const PLATFORM_NAME_ERROR = "Choose a name that isn't JustShipItAnon's: clients would take it for the site itself.";
