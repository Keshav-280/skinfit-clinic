import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { toNewTemplate } from "@/src/lib/crm/templateRules";
import { allOptions, forgetOptions } from "@/src/lib/wa/options";
import { headerMedia } from "@/src/lib/wa/fileRules";
import { savePicture } from "@/src/lib/wa/store";
import { submitTemplate, uploadSample } from "@/src/lib/wa/templates";

export const dynamic = "force-dynamic";

const bad = (message: string, status = 400) => NextResponse.json({ error: "BAD_REQUEST", message }, { status });

/** Approved messages staff can pick from, and the new ones still waiting or refused. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  try {
    const all = await allOptions();
    const approved = (s: string) => s.toUpperCase() === "APPROVED";
    return NextResponse.json({ options: all.filter((o) => approved(o.status)), waiting: all.filter((o) => !approved(o.status) && o.template.startsWith("kaiceo_")), error: "" }, { headers: noStore });
  } catch (e) {
    console.error("[wa templates]", e instanceof Error ? e.message : e);
    return NextResponse.json({ options: [], waiting: [], error: "The list of approved messages could not be loaded just now." }, { headers: noStore });
  }
}

/** Sends a new message to WhatsApp for approval: an appointment message, or an offer with an optional picture or video. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (Number(request.headers.get("content-length") ?? 0) > 17_000_000) return bad("The file is too large.", 413);
  const form = await request.formData().catch(() => null);
  if (!form) return bad("Bad request");
  const written = String(form.get("text") ?? "");
  const offer = form.get("kind") === "offer";
  const picture = form.get("picture");
  const file = picture instanceof File && picture.size > 0 ? picture : null;
  if (file && !offer) return bad("A picture or video can only go on an offer.");
  // check the words before anything is uploaded
  const first = toNewTemplate(written, Date.now(), offer);
  if ("error" in first) return bad(first.error);
  try {
    let handle = "";
    let media: "IMAGE" | "VIDEO" = "IMAGE";
    if (file) {
      if (file.size > 16_000_000) return bad("The file is too large.");
      const data = Buffer.from(await file.arrayBuffer());
      // what the file really is, not what it says it is
      const checked = headerMedia(data);
      if ("error" in checked) return bad(checked.error);
      media = checked.type === "video/mp4" ? "VIDEO" : "IMAGE";
      handle = await uploadSample(data, checked.type);
      await savePicture(first.body.name, checked.type, data);
    }
    const made = toNewTemplate(written, Date.now(), offer, handle, media);
    if ("error" in made) return bad(made.error);
    // the same name the picture was saved under
    await submitTemplate({ ...made.body, name: first.body.name });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "WhatsApp refused it.", 502);
  }
  forgetOptions();
  return NextResponse.json({ ok: true });
}
