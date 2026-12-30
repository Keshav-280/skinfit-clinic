import { NextResponse } from "next/server";
import { crmGuard, noStore, staffName } from "@/src/lib/crm/guard";
import { checkFill, filled } from "@/src/lib/crm/templateRules";
import { approvedOptions } from "@/src/lib/wa/options";
import { getReminderSettings } from "@/src/lib/crm/reminders";
import { botAnswer } from "@/src/lib/wa/bot";
import { insideReplyWindow, MAX_TEXT, type ChatTurn } from "@/src/lib/wa/core";
import { sendTemplate, sendText, waConnected } from "@/src/lib/wa/send";
import { botSettings, getChat, listChats, listMessages, markRead, recordMessage, saveSetting, setChatBot } from "@/src/lib/wa/store";

export const dynamic = "force-dynamic";

const bad = (message: string, status = 400) => NextResponse.json({ error: "BAD_REQUEST", message }, { status });

/** The inbox: all chats, and with ?phone= the messages of one. Staff only. */
export async function GET(request: Request) {
  const g = await crmGuard(request);
  if (g instanceof NextResponse) return g;
  const phone = new URL(request.url).searchParams.get("phone")?.replace(/\D/g, "") ?? "";
  if (phone) {
    await markRead(phone);
    return NextResponse.json({ chat: await getChat(phone), messages: await listMessages(phone) }, { headers: noStore });
  }
  const [chats, settings] = await Promise.all([listChats(), botSettings()]);
  return NextResponse.json({ chats, settings, connected: waConnected() }, { headers: noStore });
}

/** Staff actions: send a reply, switch the bot, save its information, or try it out. */
export async function POST(request: Request) {
  const g = await crmGuard(request, { write: true });
  if (g instanceof NextResponse) return g;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return bad("Bad request");
  }
  const phone = typeof body.phone === "string" ? body.phone.replace(/\D/g, "") : "";
  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_TEXT) : "";

  switch (body.action) {
    case "send": {
      const chat = phone ? await getChat(phone) : null;
      if (!chat || !text) return bad("Nothing to send.");
      if (!insideReplyWindow(chat.lastInAt)) return bad("More than 24 hours since their last message. WhatsApp only allows an approved template now.");
      const sent = await sendText(phone, text);
      if (!sent.ok) return bad(sent.detail, 502);
      await recordMessage({ phone, waId: sent.messageId, dir: "out", sender: "staff", text, by: await staffName(g.userId) });
      return NextResponse.json({ ok: true });
    }
    case "template": {
      // an approved message, which WhatsApp also allows after 24 hours of silence
      const chat = phone ? await getChat(phone) : null;
      if (!chat) return bad("No chat.");
      const option = (await approvedOptions().catch(() => [])).find((o) => o.template === body.template && o.language === body.language);
      if (!option) return bad("That message is not available. Reload the page and choose again.");
      const fill = checkFill(option, body.values, body.image);
      if ("error" in fill) return bad(fill.error);
      const sent = await sendTemplate(phone, option.template, option.language, fill.values, fill.image);
      if (!sent.ok) return bad(sent.detail, 502);
      await recordMessage({ phone, waId: sent.messageId, dir: "out", sender: "staff", text: filled(option, fill.values), by: await staffName(g.userId) });
      return NextResponse.json({ ok: true });
    }
    case "chatBot":
      if (!phone) return bad("No chat.");
      await setChatBot(phone, body.on === true);
      return NextResponse.json({ ok: true });
    case "botEnabled":
      await saveSetting("bot_enabled", body.on === true ? "1" : "0");
      return NextResponse.json({ ok: true });
    case "followups":
    case "photos":
      await saveSetting(body.action, body.on === true ? "1" : "0");
      return NextResponse.json({ ok: true });
    case "knowledge": {
      if (typeof body.text !== "string" || body.text.length > 60_000) return bad("The information is too long (60,000 characters at most).");
      await saveSetting("knowledge", body.text.trim());
      return NextResponse.json({ ok: true });
    }
    case "test": {
      // nothing is sent or saved: this is only the practice chat
      const turns: ChatTurn[] = (Array.isArray(body.turns) ? body.turns : [])
        .slice(-14)
        .map((t) => (t ?? {}) as Record<string, unknown>)
        .filter((t) => typeof t.text === "string" && (t.dir === "in" || t.dir === "out"))
        .map((t) => ({ dir: t.dir as "in" | "out", text: String(t.text).slice(0, MAX_TEXT) }));
      const answer = await botAnswer((await botSettings()).knowledge, turns, undefined, (await getReminderSettings()).botBooking);
      if (!answer) return bad("The bot could not answer. Check that the OpenAI key is set on the server.", 502);
      const b = answer.booking;
      return NextResponse.json({ answer: b ? { ...answer, reply: `${answer.reply}\n(Practice only: this would book ${b.date} at ${b.time}, ${b.clinic})` } : answer });
    }
    default:
      return bad("Unknown action");
  }
}
