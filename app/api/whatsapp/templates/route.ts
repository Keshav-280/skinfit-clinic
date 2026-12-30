import { NextResponse } from "next/server";
import { crmGuard, noStore } from "@/src/lib/crm/guard";
import { toNewTemplate } from "@/src/lib/crm/templateRules";
import { allOptions, forgetOptions } from "@/src/lib/wa/options";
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

/** Sends a new message to WhatsApp for approval: an appointment message, or an offer with an optional picture. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  if (Number(request.headers.get("content-length") ?? 0) > 6_000_000) return bad("The picture can be 5 MB at most.", 413);
  const form = await request.formData().catch(() => null);
  if (!form) return bad("Bad request");
  const written = String(form.get("text") ?? "");
  const offer = form.get("kind") === "offer";
  const picture = form.get("picture");
  const file = picture instanceof File && picture.size > 0 ? picture : null;
  if (file && !offer) return bad("A picture can only go on an offer.");
  // check the words before anything is uploaded
  const first = toNewTemplate(written, Date.now(), offer);
  if ("error" in first) return bad(first.error);
  try {
    let data: Buffer | null = null;
    let handle = "";
    if (file) {
      if (file.size > 5_000_000) return bad("The picture can be 5 MB at most.");
      data = Buffer.from(await file.arrayBuffer());
      // what the file really is, not what it says it is
      const type = data[0] === 0xff && data[1] === 0xd8 ? "image/jpeg" : data.subarray(1, 4).toString() === "PNG" ? "image/png" : null;
      if (!type) return bad("Use a JPG or PNG picture.");
      handle = await uploadSample(data, type);
      await savePicture(first.body.name, type, data);
    }
    const made = toNewTemplate(written, Date.now(), offer, handle);
    if ("error" in made) return bad(made.error);
    // the same name the picture was saved under
    await submitTemplate({ ...made.body, name: first.body.name });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "WhatsApp refused it.", 502);
  }
  forgetOptions();
  return NextResponse.json({ ok: true });
}
