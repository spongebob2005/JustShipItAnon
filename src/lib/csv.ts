/**
 * One spreadsheet cell. Text starting with = + - @ would run as a formula in Excel and Sheets, and
 * clients choose their own names, so those get an apostrophe in front. So does the same thing after a
 * separator inside the text: Excel splits on ";" in many countries, whatever the quotes say.
 */
const cell = (v: string) => {
  const safe = v.replace(/[\t\r\n]+/g, " ").replace(/(^|[;,|"])(\s*)(?=[=+\-@])/g, "$1$2'");
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Rows as CSV, with the byte-order mark Excel needs to read accents properly. */
export const csv = (rows: string[][]) => `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
