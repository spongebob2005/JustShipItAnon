/**
 * Names people choose (profile name, business name) end up as the sender name on emails and the
 * issuer on invoices. These helpers keep them from passing for the platform itself.
 */

/** NFKC-normalised, with control, format and bidi characters (zero-width, right-to-left marks…) removed. */
export const plainName = (name: string) => name.normalize("NFKC").replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();

/**
 * Letters from other scripts, and digits, that pass for the Latin letters in the platform's name
 * (the "А" in "JustShipItАnon" can be Cyrillic). Lowercase keys: names are lowercased first.
 * l, 1, | and ı all read as the capital I in "ShipIt" in most fonts, so they count as i.
 */
const LOOKALIKES: Record<string, string> = {
  // Cyrillic
  а: "a", в: "b", е: "e", ѕ: "s", і: "i", ї: "i", ј: "j", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", һ: "h", ԁ: "d", ո: "n", п: "n", и: "u", ս: "u",
  // Greek
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
  // Latin and digits that read as other letters
  ı: "i", ɩ: "i", l: "i", "1": "i", "|": "i", "!": "i", "0": "o", "5": "s", "$": "s", "4": "a", "@": "a", "7": "t", "+": "t",
};

/** The name reduced to plain Latin letters as a reader would see them: accents, spacing, case and lookalikes gone. */
const skeleton = (name: string) =>
  Array.from(plainName(name).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase(), (ch) => LOOKALIKES[ch] ?? ch)
    .join("")
    .replace(/[^a-z]+/g, "");

const PLATFORM = skeleton("JustShipIt");

/** Does the name contain the platform's name, however it's spaced, cased, punctuated, accented or spelled with lookalike letters? */
export const mentionsPlatform = (name: string) => skeleton(name).includes(PLATFORM);

export const PLATFORM_NAME_ERROR = "Choose a name that isn't JustShipItAnon's: clients would take it for the site itself.";
