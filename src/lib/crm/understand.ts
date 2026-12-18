import "server-only";
import OpenAI, { toFile } from "openai";
import { APPT_TYPES, ASK_FACETS, ASK_PERIODS, CMD_INTENTS, CMD_METHODS, CMD_STATUSES, ITEM_KINDS, MAX_COMMAND_CONTEXT_NAMES, MAX_QUESTION_CHARS, normalizeCommand, normalizeUnderstanding, type Command, type Understanding } from "@/src/lib/crm/rules";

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
  "list": boolean,                     // true if they want a list of names/items ("kaun kaun", "list batao")
  "is_command": boolean                // true if they are ASKING THE SYSTEM TO DO something (add a client, book, cancel, move, check-in, make an invoice, record a payment) instead of asking a question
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

export type CommandContext = {
  today: string; // YYYY-MM-DD in India
  weekday: string;
  nowTime: string; // HH:MM in India
  staff: string[];
  procedures: string[];
  pending: { intent: string; asking: string } | null;
};

const COMMAND_SYSTEM = `You read instructions that a receptionist at a skin and wellness clinic in Bengaluru types or speaks to the clinic's records system. The words may be English, Hindi in Devanagari, or Hinglish (Hindi in Roman letters mixed with English). Voice typing can contain mistakes.

You do NOT do anything and you do NOT answer. You only return JSON describing what the person wants and the details they actually said. Never invent a detail: leave it empty when it was not said.

{
  "reply_lang": "en" | "hl" | "hi",   // "hi" if Devanagari is used, "hl" if Hinglish, else "en"
  "intent": ${CMD_INTENTS.map((i) => `"${i}"`).join(" | ")} | "",   // add_person = add someone but not said whether client or lead. "" if this is not an instruction (for example it is only an answer to a pending question, a yes/no, or a normal question)
  "is_question": boolean,              // true if it is a normal question about records, not an instruction
  "name": string,                      // the PATIENT's name in Roman letters (transliterate Devanagari). Never the doctor's name
  "phone": string,                     // 10 digit mobile number if said
  "email": string,
  "gender": "Female" | "Male" | "Other" | "",
  "kind": "client" | "lead" | "",      // when they say whether a new person is a client or a lead
  "appt_type": ${APPT_TYPES.map((i) => `"${i}"`).join(" | ")} | "",
  "appt_for": string,                  // the procedure name or the skin/hair concern the appointment or lead is for, as said
  "doctor": string,                    // doctor or therapist as said (choose the closest from the staff list below)
  "date": string,                      // YYYY-MM-DD. The date the appointment is FOR (for a move: the NEW date). Work it out from today's date below
  "time": string,                      // HH:MM in 24 hours (for a move: the NEW time). Clinic hours are about 09:00 to 20:00, so "4 baje" is 16:00 and "11 baje" is 11:00
  "duration": number,                  // minutes, 0 if not said
  "status": ${CMD_STATUSES.map((i) => `"${i}"`).join(" | ")} | "",   // for set_status: check-in = patient arrived, engaged = treatment started, check-out = finished/left, no-show = did not come
  "items": [{"kind": ${ITEM_KINDS.map((i) => `"${i}"`).join(" | ")}, "name": string, "qty": number, "rate": number}],   // for create_invoice: what is billed. rate 0 if no price was said
  "discount": {"type": "percent" | "amount", "value": number} | null,
  "amount": number,                    // rupees, for a payment or an invoice payment. 5k = 5000, 2 hazaar = 2000
  "full": boolean,                     // true if they say the full / whole / poora amount
  "method": ${CMD_METHODS.map((i) => `"${i}"`).join(" | ")} | "",
  "invoice_no": string,                // the last number of an invoice, if they name one
  "answer": "yes" | "no" | "",         // only when the sentence is a yes or no to a confirmation: haan, ji, theek hai, kar do, confirm = yes. nahi, ruko, mat karo, rehne do = no
  "abort": boolean                     // true if they want to drop what was being set up: rehne do, chhodo, never mind, cancel that
}

If a question is pending, the sentence is probably the answer to it: put the answer in the matching field. The pending question is described below (intent and which detail was asked). A bare number after "amount" is the amount; after "itemPrice" it is the item's price in rupees (put it in amount).

Words: kal = tomorrow, parso = day after tomorrow, aaj = today, agle somvar = next Monday, 25 tareekh = the 25th. "shaam" evening, "subah" morning, "dopahar" afternoon. "sadhe 4" = 4:30, "dedh" = 1:30, "dhai" = 2:30.
Examples:
"Priya Sharma ko kal shaam 4 baje Dr Ruby ke saath LHR ke liye book karo" -> {"reply_lang":"hl","intent":"book","name":"Priya Sharma","appt_type":"Procedure","appt_for":"LHR","doctor":"Ruby","date":"<tomorrow>","time":"16:00"}
"naya client Rahul Mehta 9876543210" -> {"reply_lang":"hl","intent":"add_client","name":"Rahul Mehta","phone":"9876543210"}
"Mihira ki payment 5000 UPI se aayi" -> {"reply_lang":"hl","intent":"record_payment","name":"Mihira","amount":5000,"method":"UPI"}
"parso 11 baje kar do" while moving an appointment -> {"intent":"","date":"<day after tomorrow>","time":"11:00"}
Return only the JSON object.`;

export async function readCommand(text: string, ctx: CommandContext): Promise<Command | null> {
  const ai = client();
  if (!ai) return null;
  const q = text.trim().slice(0, MAX_QUESTION_CHARS);
  const model = chatModel();
  const system = `${COMMAND_SYSTEM}

Today is ${ctx.weekday} ${ctx.today}, the time now is ${ctx.nowTime} (India).
Doctors and staff: ${ctx.staff.slice(0, 40).join(", ") || "none listed"}.
Procedures offered: ${ctx.procedures.slice(0, MAX_COMMAND_CONTEXT_NAMES).join(", ") || "none listed"}.
Pending question: ${ctx.pending ? `intent ${ctx.pending.intent}, asked for: ${ctx.pending.asking || "confirmation"}` : "none"}.`;
  const res = await ai.chat.completions.create({
    model,
    messages: [{ role: "system", content: system }, { role: "user", content: q }],
    response_format: { type: "json_object" },
    max_completion_tokens: 500,
    ...(/^(gpt-5|o\d)/i.test(model) ? {} : { temperature: 0 }),
  });
  const content = res.choices[0]?.message?.content ?? "";
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return null; }
  return normalizeCommand(parsed);
}

/** Speech to text. Hinglish is written in Roman letters so names can be matched. */
export async function transcribeAudio(audio: Buffer, mime: string, hints: string[]): Promise<string | null> {
  const ai = client();
  if (!ai) return null;
  const ext = mime.includes("mp4") ? "mp4" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "webm";
  const prompt = `Receptionist at a skin clinic in Bengaluru asking about patients, procedures, payments, pending amounts and appointments, or asking the system to add a client, book, move or cancel an appointment, make an invoice or record a payment, in Hindi, Hinglish or English. Write Hindi words in Roman letters (Hinglish), for example: "Is patient ne abhi tak kitne procedures le liye, kitne ki payment ho gayi aur kitna pending hai". Words that may come up: ${hints.slice(0, 40).join(", ")}.`;
  const res = await ai.audio.transcriptions.create({
    file: await toFile(audio, `speech.${ext}`, { type: mime || "audio/webm" }),
    model: speechModel(),
    prompt,
  });
  return (res.text ?? "").trim() || null;
}
