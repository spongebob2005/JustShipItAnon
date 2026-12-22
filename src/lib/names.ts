/**
 * Names people choose (profile name, business name) end up as the sender name on emails and the
 * issuer on invoices. These helpers keep them from passing for the platform itself.
 */

/** NFKC-normalised, with control, format and bidi characters (zero-width, right-to-left marks…) removed. */
export const plainName = (name: string) => name.normalize("NFKC").replace(/\p{C}/gu, "").replace(/\s+/g, " ").trim();

/** Does the name contain the platform's name, however it's spaced, cased or punctuated? */
export const mentionsPlatform = (name: string) => plainName(name).replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase().includes("justshipit");

export const PLATFORM_NAME_ERROR = "Choose a name that isn't JustShipItAnon's: clients would take it for the site itself.";
