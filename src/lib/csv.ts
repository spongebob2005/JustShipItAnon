/**
 * One spreadsheet cell. Text starting with = + - @ (or a tab or line break) would run as a formula in
 * Excel and Sheets, and clients choose their own names, so those get a leading apostrophe.
 */
const cell = (v: string) => {
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Rows as CSV, with the byte-order mark Excel needs to read accents properly. */
export const csv = (rows: string[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
