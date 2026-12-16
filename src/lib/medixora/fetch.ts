import { createHash } from "node:crypto";
import sharp from "sharp";
import {
  apiBaseFromViewerConfig,
  fromViewerData,
  httpsUrl,
  isMakerViewerHost,
  KNOWN_API_BASES,
  looseReportLink,
  parseReportLink,
  readMedixoraData,
  reportProblem,
  SHORT_LINK_HOSTS,
  VIEWS,
  type MedixoraReport,
  type View,
} from "@/src/lib/medixora/report";

/** A message that is safe to show clinic staff. */
export class MedixoraError extends Error {}

const TIMEOUT_MS = 30_000;
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;

type Candidate = { apiBase: string | null; host: string; reportSn: string; token: string };

/**
 * Follows a shared short link by hand, only through the short-link sites, until a report link
 * appears. The server never opens an address typed or scanned by someone else directly.
 */
export async function resolveReportLink(raw: string): Promise<Candidate> {
  let current = raw.trim();
  for (let hop = 0; hop < 5; hop++) {
    const known = parseReportLink(current);
    if (known) return { ...known, host: new URL(current).hostname };
    const url = httpsUrl(current);
    if (!url) break;
    if (!SHORT_LINK_HOSTS.includes(url.hostname)) {
      const loose = looseReportLink(current);
      if (loose) return { ...loose, apiBase: null };
      break;
    }
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const location = res.headers.get("location");
    if (!location) break;
    current = new URL(location, url).toString();
  }
  throw new MedixoraError("This is not a Medixora report link. Scan the QR on the Medixora screen.");
}

/** One-way id of a report, used to stop the same report being saved twice. */
export function reportKey(reportSn: string): string {
  return createHash("sha256").update(reportSn).digest("hex");
}

type Answer = { success?: boolean; data?: unknown };

async function ask(apiBase: string, action: string, link: Candidate): Promise<Answer> {
  const res = await fetch(`${apiBase}/api/h5/${action}`, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ report_sn: link.reportSn, token: link.token }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`data server ${res.status}`);
  return (await res.json()) as Answer;
}

/** The report data from one server, in either viewer's format; null when it has no such report. */
async function readFrom(apiBase: string, link: Candidate): Promise<unknown> {
  const older = await ask(apiBase, "getreportdata", link);
  const olderData = (older.data as { data?: unknown } | null | undefined)?.data;
  if (older.success && olderData) return olderData;
  const [main, overall] = await Promise.all([
    ask(apiBase, "GetData", link),
    ask(apiBase, "GetOverAllData", link),
  ]);
  return main.success && overall.success ? fromViewerData(main.data, overall.data) : null;
}

async function apiBaseOfViewer(host: string): Promise<string | null> {
  if (!isMakerViewerHost(host)) return null;
  try {
    const res = await fetch(`https://${host}/h5app/config.js`, {
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? apiBaseFromViewerConfig((await res.text()).slice(0, 5000)) : null;
  } catch {
    return null;
  }
}

export async function fetchMedixoraReport(
  raw: string
): Promise<{ key: string; report: MedixoraReport }> {
  const link = await resolveReportLink(raw);
  let answered = false;
  const tried = new Set<string>();
  const attempt = async (apiBase: string | null): Promise<unknown> => {
    if (!apiBase || tried.has(apiBase)) return null;
    tried.add(apiBase);
    try {
      const data = await readFrom(apiBase, link);
      answered = true;
      return data;
    } catch {
      return null;
    }
  };

  let data = await attempt(link.apiBase);
  // A new or moved viewer: ask it which server it uses, then try the servers we already know.
  if (!data) data = await attempt(await apiBaseOfViewer(link.host));
  if (!data && !link.apiBase) {
    console.warn("medixora link from a new address", { host: link.host });
    for (const base of KNOWN_API_BASES) {
      data = await attempt(base);
      if (data) break;
    }
  }
  if (!data) {
    throw new MedixoraError(
      answered
        ? "Medixora returned no report for this QR. It may have expired: open it again on the machine. If it keeps failing, upload the report PDF instead."
        : "Medixora did not answer. Try again in a minute."
    );
  }

  // Whatever address it came from, it is only accepted if it reads as a real Medixora report.
  const report = readMedixoraData(data);
  const problem = reportProblem(report);
  if (problem) throw new MedixoraError(problem);
  return { key: reportKey(link.reportSn), report };
}

export type Photo = { jpeg: Buffer; width: number; height: number };

async function fetchPhoto(url: string): Promise<Photo> {
  // `redirect: "error"`: the allowed storage must not forward us somewhere else.
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`photo ${res.status}`);
  const raw = Buffer.from(await res.arrayBuffer());
  if (raw.length === 0 || raw.length > MAX_PHOTO_BYTES) throw new Error("photo size");
  const { data, info } = await sharp(raw)
    .rotate()
    .resize({ width: 900, height: 1200, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { jpeg: data, width: info.width, height: info.height };
}

/** All photos the report offers. A photo that fails to download stops the save, so none go missing quietly. */
export async function fetchReportPhotos(
  report: MedixoraReport
): Promise<Record<View, Photo | null>> {
  const out: Record<View, Photo | null> = { front: null, left: null, right: null };
  await Promise.all(
    VIEWS.map(async (view) => {
      const url = report.photoUrls[view];
      if (!url) return;
      try {
        out[view] = await fetchPhoto(url);
      } catch {
        try {
          out[view] = await fetchPhoto(url);
        } catch {
          throw new MedixoraError("A photo could not be downloaded. Please try again.");
        }
      }
    })
  );
  return out;
}
