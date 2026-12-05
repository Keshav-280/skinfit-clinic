/** Counting for the staff usage report. Pure module: the page loads the rows, this counts them. */

/** The founder's own testing accounts. Nothing they do is counted. Add more here. */
export const TEST_ACCOUNT_EMAILS = ["keshav10580@gmail.com"];

/** Gmail ignores dots and "+anything", so test aliases are the same account holder. */
function mailbox(email: string): string {
  const [name = "", domain = ""] = email.trim().toLowerCase().split("@");
  if (domain !== "gmail.com" && domain !== "googlemail.com") return `${name}@${domain}`;
  return `${name.split("+")[0]!.replace(/\./g, "")}@gmail.com`;
}

export type UsagePatient = { id: string; email: string; phone: string | null; createdAt: Date };

/** Test accounts by email, plus any other account on the same mobile number. */
export function testAccountIds(
  patients: UsagePatient[],
  testEmails: string[] = TEST_ACCOUNT_EMAILS
): Set<string> {
  const wanted = new Set(testEmails.map(mailbox));
  const byEmail = patients.filter((p) => wanted.has(mailbox(p.email)));
  const digits = (phone: string | null) => (phone ?? "").replace(/\D/g, "").slice(-10);
  const phones = new Set(byEmail.map((p) => digits(p.phone)).filter((d) => d.length === 10));
  return new Set(
    patients
      .filter((p) => wanted.has(mailbox(p.email)) || phones.has(digits(p.phone)))
      .map((p) => p.id)
  );
}

export type UsageEvent = { userId: string; at: Date };

export const PERIODS = ["Last 7 days", "7 days before", "Last 30 days", "All time"] as const;

const DAY = 24 * 3600_000;

function inPeriod(at: Date, now: Date): boolean[] {
  const age = now.getTime() - at.getTime();
  return [age < 7 * DAY, age >= 7 * DAY && age < 14 * DAY, age < 30 * DAY, true];
}

/** One number per period. `people` counts each patient once however many events they have. */
export function countByPeriod(
  events: UsageEvent[],
  counted: Set<string>,
  now: Date,
  people = false
): number[] {
  return PERIODS.map((_, i) => {
    const hits = events.filter((e) => counted.has(e.userId) && inPeriod(e.at, now)[i]);
    return people ? new Set(hits.map((e) => e.userId)).size : hits.length;
  });
}
