/** What staff may attach to a chat, within WhatsApp's own limits. Pure, so it can be tested. */
export type FileKind = "image" | "document" | "video" | "audio";
const TYPES: Record<string, FileKind> = {
  "image/jpeg": "image",
  "image/png": "image",
  "video/mp4": "video",
  "audio/mpeg": "audio",
  "audio/ogg": "audio",
  "audio/mp4": "audio",
  "application/pdf": "document",
  "text/plain": "document",
  "application/msword": "document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "document",
  "application/vnd.ms-excel": "document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "document",
};
export const MAX_FILE: Record<FileKind, number> = { image: 5_000_000, document: 16_000_000, video: 16_000_000, audio: 16_000_000 };

export function fileKind(type: string, size: number): { kind: FileKind } | { error: string } {
  const kind = TYPES[type.split(";")[0].trim().toLowerCase()];
  if (!kind) return { error: "This kind of file cannot be sent. Use a JPG or PNG photo, PDF, Word or Excel file, MP4 video or audio." };
  if (size <= 0) return { error: "The file is empty." };
  if (size > MAX_FILE[kind]) return { error: `Too large: ${kind === "image" ? "photos" : "files"} can be ${MAX_FILE[kind] / 1_000_000} MB at most.` };
  return { kind };
}
