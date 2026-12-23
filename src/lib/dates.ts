/** Limits for typed dates: a half-typed year in a date box arrives as 0229. */
export const FIRST_DAY = "2000-01-01";
export const LAST_DAY = "2099-12-31";

/** A day that exists ("2027-02-30" doesn't), between FIRST_DAY and LAST_DAY. */
export const realDate = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v) && v >= FIRST_DAY && v <= LAST_DAY;

/** The earliest day it can still be anywhere: yesterday in UTC is today for someone west of it. */
export const earliestToday = () => new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
