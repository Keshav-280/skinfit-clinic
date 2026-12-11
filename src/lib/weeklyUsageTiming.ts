/** Monday, from 9 in the morning clinic time. */
const SEND_DAY = 1;
const SEND_FROM_HOUR = 9;

/** The Monday on or before a calendar day, as YYYY-MM-DD. Used to send once per week. */
export function weekKey(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return dt.toISOString().slice(0, 10);
}

export function weeklyUsageDue(ymd: string, hm: string): boolean {
  const [y, m, d] = ymd.split("-").map(Number);
  const day = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return day === SEND_DAY && Number(hm.slice(0, 2)) >= SEND_FROM_HOUR;
}
