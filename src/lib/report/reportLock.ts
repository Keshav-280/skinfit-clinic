/**
 * A report without a staff review keeps its markings, scores and "what moved" closed. Only for scans
 * taken from this moment: older ones may never be reviewed, so they stay as the patient has seen them.
 */
export const LOCK_SCANS_FROM = new Date("2027-01-01T00:00:00+05:30");

export const reportLocked = (takenAt: Date, staffScored: boolean): boolean => !staffScored && takenAt >= LOCK_SCANS_FROM;
