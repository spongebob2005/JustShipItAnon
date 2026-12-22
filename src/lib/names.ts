import { CONFUSABLES } from "./confusables";

/**
 * Names people choose (profile name, business name) end up as the sender name on emails and the
 * issuer on invoices. These helpers keep them from passing for the platform itself.
 */

/** NFKC-normalised, with control, format and bidi characters (zero-width, right-to-left marks…) removed. */
export const plainName = (name: string) => name.normalize("NFKC").replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();

/** Unicode's list of characters that look like Latin letters, a digit or a symbol (UTS #39), as a map. */
const CONFUSABLE = new Map<string, string>();
for (const pair of CONFUSABLES.split(" ")) {
  const [ch, ...seen] = Array.from(pair);
  CONFUSABLE.set(ch, seen.join(""));
}

/**
 * Lookalikes Unicode's list leaves out or maps elsewhere, after lowercasing. Letters only: symbols and
 * digits that pass for letters are in SHAPES below, because they can also be mere separators ("Just|ShipIt").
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
  ħ: "h", ŧ: "t", ƫ: "t", ƭ: "t", ɨ: "i", ɉ: "j", ʝ: "j", ʂ: "s", ʉ: "u", ᵽ: "p", ƥ: "p", ɦ: "h", ʈ: "t", ƈ: "c", ɗ: "d",
  "ꭻ": "j", "ꮪ": "s", "ꮋ": "h", "ꭲ": "t", "ꮲ": "p", "ꮖ": "i", "ꭵ": "i", "ꮮ": "l", "ꮜ": "u",
};

/** What can stand for each letter of the name: the letter, or a digit or symbol that looks like it. */
const SHAPES: Record<string, string> = { j: "j", u: "u", s: "s5$", h: "h", i: "il1|!", p: "p", t: "t7+" };
const PLATFORM = "justshipit";

/** A letter that's been disguised (it isn't a-z, in a word that has a-z letters): it can stand for any letter. */
const ANY = "\uE000";
/** A non-ASCII stroke ("ǀ", "ⵏ"…): it can pass for an i or l, or for a separator like "|". */
const STROKE = "\uE001";
// Both are private-use characters: plainName strips those, so a name can't contain one.

/** A character as a reader sees it. `soft`: it came from a symbol, so it can also be read as a gap. */
type Seen = { c: string; soft: boolean };
const isLetter = (ch: string) => /\p{L}/u.test(ch);
const SHAPE_CHARS = Object.values(SHAPES).join("");

/** Letters in boxes and circles, and flag letters (🅹, 🆄, 🇸…), which NFKD leaves alone. */
function enclosedLetter(ch: string): string | undefined {
  const cp = ch.codePointAt(0)!;
  for (const start of [0x1f150, 0x1f170, 0x1f1e6]) if (cp >= start && cp < start + 26) return String.fromCharCode(97 + cp - start);
  return undefined;
}

/** One character as a reader sees it: plain ASCII lowercased, anything else through the lookalike lists. */
function fold(ch: string): Seen[] {
  if (/^[\x00-\x7f]$/.test(ch)) return [{ c: ch.toLowerCase(), soft: false }];
  const lower = ch.toLowerCase();
  const seen = CONFUSABLE.get(ch) ?? CONFUSABLE.get(lower) ?? LOOKALIKES[lower] ?? enclosedLetter(ch);
  if (seen === undefined) {
    // Any other symbol (emoji, "§", "†"…) might be drawn as a letter somewhere: it can stand for one, or be a gap.
    return [isLetter(ch) || /\p{N}/u.test(ch) ? { c: lower, soft: false } : { c: ANY, soft: true }];
  }
  // Strokes ("ǀ", "‖"…) pass for i or l, or for a separator like "|".
  if (/^[l1|!]+$/.test(seen)) return Array.from(seen, () => ({ c: STROKE, soft: true }));
  if (/^[a-z]+$/.test(seen)) return Array.from(seen, (c) => ({ c, soft: !isLetter(ch) }));
  // Looks like a digit or symbol: keep it if it can stand for a letter here ("ƽ" → "5" → s).
  if (SHAPE_CHARS.includes(seen)) return [{ c: seen, soft: true }];
  return [{ c: isLetter(ch) ? ANY : seen, soft: true }];
}

/** The name as a reader would see it: accents gone, lookalikes turned Latin, disguised letters marked. */
function readerForm(name: string): Seen[] {
  const plain = plainName(name).normalize("NFKD").replace(/\p{M}/gu, "");
  return plain.split(/(\s+)/).flatMap((word) => {
    const folded = Array.from(word).flatMap(fold);
    // In a word with a-z letters (or strokes that pass for them), any other letter is a disguise.
    const latin = folded.some(({ c }) => /[a-z]/.test(c) || c === STROKE);
    return folded.map((x) => (latin && isLetter(x.c) && !/[a-z]/.test(x.c) ? { c: ANY, soft: true } : x));
  });
}

const stands = (ch: string, letter: string) => ch === ANY || SHAPES[letter].includes(ch) || (letter === "i" && ch === STROKE);

/**
 * Does the name contain the platform's name, however it's spaced, cased, punctuated, accented or spelled
 * with lookalikes? Reads the name once, tracking how much of "justshipit" each starting point has spelled:
 * a character that can stand for the next letter moves on, anything but a plain letter may sit in between.
 * Linear in the name's length, whatever it contains.
 */
export function mentionsPlatform(name: string) {
  let reached = new Set<number>([0]);
  for (const { c, soft } of readerForm(name)) {
    const next = new Set<number>([0]);
    for (const k of reached) {
      if (stands(c, PLATFORM[k])) {
        if (k + 1 === PLATFORM.length) return true;
        next.add(k + 1);
      }
      if (k > 0 && (soft || !/[a-z]/.test(c))) next.add(k); // a gap
    }
    reached = next;
  }
  return false;
}

export const PLATFORM_NAME_ERROR = "Choose a name that isn't JustShipItAnon's: clients would take it for the site itself.";
