import "server-only";
import OpenAI from "openai";
import { botSystemPrompt, normalizeBotAnswer, type BotAnswer, type ChatTurn } from "@/src/lib/wa/core";

let cached: OpenAI | null = null;
function client(): OpenAI | null {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  return (cached ??= new OpenAI({ apiKey: key, timeout: 20_000, maxRetries: 1 }));
}

const model = () => process.env.OPENAI_CHAT_MODEL?.trim() || "gpt-4o-mini";

/** The bot's next message for this chat, or null when it cannot answer safely. */
export async function botAnswer(knowledge: string, history: ChatTurn[], photo?: string, canBook = false): Promise<BotAnswer | null> {
  const ai = client();
  if (!ai || !history.length) return null;
  const today = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "full" }).format(new Date());
  try {
    const res = await ai.chat.completions.create({
      model: model(),
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: botSystemPrompt(knowledge, today, canBook) },
        ...history.slice(-14).map((t) => ({ role: t.dir === "in" ? ("user" as const) : ("assistant" as const), content: t.text })),
        // the photo just sent, when staff have allowed the bot to look at photos
        ...(photo ? [{ role: "user" as const, content: [{ type: "image_url" as const, image_url: { url: photo, detail: "low" as const } }] }] : []),
      ],
    });
    return normalizeBotAnswer(JSON.parse(res.choices[0]?.message?.content ?? "{}"));
  } catch (e) {
    console.error("[wa bot]", e instanceof Error ? e.message : e);
    return null;
  }
}
