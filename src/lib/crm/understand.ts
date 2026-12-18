import "server-only";
import OpenAI, { toFile } from "openai";
import { ASK_FACETS, ASK_PERIODS, MAX_QUESTION_CHARS, normalizeUnderstanding, type Understanding } from "@/src/lib/crm/rules";

let cached: OpenAI | null = null;
function client(): OpenAI | null {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  return (cached ??= new OpenAI({ apiKey: key, timeout: 12_000, maxRetries: 1 }));
}
export const openAiConfigured = () => Boolean(process.env.OPENAI_API_KEY?.trim());

const chatModel = () => process.env.OPENAI_CHAT_MODEL?.trim() || "gpt-4o-mini";
const speechModel = () => process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-4o-transcribe";

const SYSTEM = `You read questions that a receptionist at a skin and wellness clinic in Bengaluru types or speaks to the clinic's records system. The question may be in English, Hindi written in Devanagari, or Hinglish (Hindi written in Roman letters, often mixed with English). Voice typing can contain mistakes.

You do NOT answer the question. You only return JSON saying what is being asked:
{
  "reply_lang": "en" | "hl" | "hi",   // language to answer in: "hi" if the question uses Devanagari, "hl" if it is Hinglish (Roman Hindi), else "en"
  "patient_name": string | null,       // the person's name in ROMAN letters (transliterate Devanagari names, e.g. प्रिया फ्रांसिस -> "Priya Francis"). null if no name is said
  "refers_to_current": boolean,        // true when it says this/that patient without a name: "is patient ne", "iska", "इस मरीज़", "this patient", "her", "his"
  "phone": string | null,              // digits if a phone number is said
  "facets": string[],                  // what is being asked, any of: ${ASK_FACETS.join(", ")}
  "period": string | null,             // one of: ${ASK_PERIODS.join(", ")}, or null. aaj=today, kal=tomorrow (or yesterday if the verb is past), is mahine=month, pichle mahine=lastmonth, is hafte=week, ab tak/abhi tak/total=all
  "list": boolean                      // true if they want a list of names/items ("kaun kaun", "list batao")
}

Facet meanings: procedures = how many procedures/treatments/sessions done; paid = how much payment has been made/received; pending = how much is still due (baaki, bakaya, outstanding); billed = total billed amount; payment = payments in general; visits = how many times they came; last = last visit; next = next/upcoming appointment; appointments = appointments (today, tomorrow, upcoming); consultations; products = products bought; packages; phone/email/address = contact details; invoices = bills; doctor = which doctor saw them; revenue = clinic income/sales/collection; leads = leads/enquiries; stock = medicine/product stock or expiry; people = how many patients/clients.
One question can ask several things at once: include every facet it asks.

Examples:
"Is patient ne abhi tak kitne procedures le liye, kitne ki payment ho gyi and kitne amount pending hai" -> {"reply_lang":"hl","patient_name":null,"refers_to_current":true,"phone":null,"facets":["procedures","paid","pending"],"period":"all","list":false}
"प्रिया फ्रांसिस का अगला अपॉइंटमेंट कब है" -> {"reply_lang":"hi","patient_name":"Priya Francis","refers_to_current":false,"phone":null,"facets":["next"],"period":null,"list":false}
"aaj kitne appointments hain" -> {"reply_lang":"hl","patient_name":null,"refers_to_current":false,"phone":null,"facets":["appointments"],"period":"today","list":false}
"how much revenue this month" -> {"reply_lang":"en","patient_name":null,"refers_to_current":false,"phone":null,"facets":["revenue"],"period":"month","list":false}
Return only the JSON object.`;

export async function understandQuestion(text: string): Promise<Understanding | null> {
  const ai = client();
  if (!ai) return null;
  const q = text.trim().slice(0, MAX_QUESTION_CHARS);
  const model = chatModel();
  const res = await ai.chat.completions.create({
    model,
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: q }],
    response_format: { type: "json_object" },
    max_completion_tokens: 300,
    ...(/^(gpt-5|o\d)/i.test(model) ? {} : { temperature: 0 }),
  });
  const content = res.choices[0]?.message?.content ?? "";
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return null; }
  return normalizeUnderstanding(parsed, q);
}

/** Speech to text. Hinglish is written in Roman letters so names can be matched. */
export async function transcribeAudio(audio: Buffer, mime: string, hints: string[]): Promise<string | null> {
  const ai = client();
  if (!ai) return null;
  const ext = mime.includes("mp4") ? "mp4" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "webm";
  const prompt = `Receptionist at a skin clinic in Bengaluru asking about patients, procedures, payments, pending amounts and appointments, in Hindi, Hinglish or English. Write Hindi words in Roman letters (Hinglish), for example: "Is patient ne abhi tak kitne procedures le liye, kitne ki payment ho gayi aur kitna pending hai". Words that may come up: ${hints.slice(0, 40).join(", ")}.`;
  const res = await ai.audio.transcriptions.create({
    file: await toFile(audio, `speech.${ext}`, { type: mime || "audio/webm" }),
    model: speechModel(),
    prompt,
  });
  return (res.text ?? "").trim() || null;
}
