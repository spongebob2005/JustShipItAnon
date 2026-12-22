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
  // Lisu (shaped like Latin capitals)
  "ꓙ": "j", "ꓴ": "u", "ꓢ": "s", "ꓔ": "t", "ꓧ": "h", "ꓲ": "i", "ꓑ": "p", "ꓮ": "a", "ꓠ": "n", "ꓳ": "o", "ꓚ": "c", "ꓰ": "e",
  // Latin letters with strokes and hooks that don't come apart under NFKD
  ħ: "h", ŧ: "t", ƫ: "t", ƭ: "t", ɨ: "i", ɉ: "j", ʝ: "j", ʂ: "s", ʉ: "u", ᵽ: "p", ƥ: "p", ɦ: "h",
  "ꭻ": "j", "ꮪ": "s", "ꮋ": "h", "ꭲ": "t", "ꮲ": "p", "ꮖ": "i", "ꭵ": "i", "ꮮ": "l", "ꮜ": "u",
};

/** What can stand for each letter of the name: the letter, or a digit or symbol that looks like it. */
const SHAPES: Record<string, string> = { j: "j", u: "u", s: "s5$", h: "h", i: "il1|!", p: "p", t: "t7+" };
const esc = (c: string) => c.replace(/[\\\]^-]/g, "\\$&");
/** Marks a disguised letter. A private-use character: plainName strips those, so a name can't contain one. */
const ANY = "\uE000";
/** Each letter in turn, as itself, a lookalike or a disguised letter (ANY), with anything that isn't a letter allowed in between. */
const PLATFORM_PATTERN = new RegExp(Array.from("justshipit", (c) => `[${esc(SHAPES[c])}${ANY}]`).join(`[^a-z${ANY}]*`));

/** The name as a reader would see it: lowercase, accents gone, lookalike letters turned Latin. */
function readerForm(name: string) {
  const plain = plainName(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return plain
    .split(/(\s+)/)
    .map((word) => {
      const folded = Array.from(word, (ch) => LOOKALIKES[ch] ?? ch);
      // In a word with plain a-z letters, any other letter left over is a disguise: it can stand for anything.
      const latin = folded.some((ch) => /[a-z]/.test(ch));
      return folded.map((ch) => (latin && /\p{L}/u.test(ch) && !/[a-z]/.test(ch) ? ANY : ch)).join("");
    })
    .join("");
}

/** Does the name contain the platform's name, however it's spaced, cased, punctuated, accented or spelled with lookalikes? */
export const mentionsPlatform = (name: string) => PLATFORM_PATTERN.test(readerForm(name));

export const PLATFORM_NAME_ERROR = "Choose a name that isn't JustShipItAnon's: clients would take it for the site itself.";
