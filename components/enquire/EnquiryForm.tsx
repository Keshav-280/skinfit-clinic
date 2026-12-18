"use client";

import { useState, type FormEvent } from "react";
import { ENQUIRY_CLINICS, ENQUIRY_CONCERNS } from "@/src/lib/wa/enquiry";

const field = "mt-1 w-full rounded-full border border-skinfit-navy-dark bg-white px-5 py-3 text-base text-skinfit-navy";

export function EnquiryForm({ chatNumber }: { chatNumber: string }) {
  const chatUrl = `https://wa.me/${chatNumber}?text=` + encodeURIComponent("Hi, I would like to know more about SkinFit Wellness.");
  const [state, setState] = useState<"idle" | "sending" | "done">("idle");
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setState("sending");
    const d = Object.fromEntries(new FormData(e.currentTarget));
    try {
      const res = await fetch("/api/leads/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...d, whatsappOk: ok }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { message?: string }).message || "Please try again.");
      setState("done");
    } catch (er) {
      setError(er instanceof Error ? er.message : "Please try again.");
      setState("idle");
    }
  }

  const chat = (
    <a href={chatUrl} className="block rounded-full border border-skinfit-navy-dark bg-white px-5 py-3 text-center font-semibold text-skinfit-navy-dark">
      Chat with us on WhatsApp
    </a>
  );

  return (
    <main className="min-h-screen bg-skinfit-canvas px-4 py-8 text-skinfit-navy">
      <div className="mx-auto max-w-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/branding/skinfit-wellness-logo.svg" alt="SkinFit Wellness" className="mx-auto h-12" />
        {state === "done" ? (
          <div className="mt-10 space-y-6 text-center">
            <h1 className="text-2xl font-bold">Thank you</h1>
            <p>We have your details. Our team will get in touch with you.</p>
            {chat}
          </div>
        ) : (
          <>
            <h1 className="mt-8 text-2xl font-bold">Book a consultation</h1>
            <p className="mt-2 text-skinfit-navy-mid">Fill in this form and our team will contact you, or chat with us now.</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <label className="block">
                Name
                <input name="name" required maxLength={60} autoComplete="name" className={field} />
              </label>
              <label className="block">
                Mobile number
                <input name="phone" required type="tel" inputMode="tel" autoComplete="tel" className={field} />
              </label>
              <label className="block">
                What do you need help with?
                <select name="concern" required defaultValue="" className={field}>
                  <option value="" disabled>Choose one</option>
                  {ENQUIRY_CONCERNS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="block">
                Clinic
                <select name="clinic" required defaultValue="" className={field}>
                  <option value="" disabled>Choose one</option>
                  {ENQUIRY_CLINICS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="mt-1 h-4 w-4" />
                <span>I agree to get WhatsApp messages from SkinFit Wellness about my enquiry.</span>
              </label>
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px]" />
              {error ? <p role="alert" className="text-sm font-semibold">{error}</p> : null}
              <button disabled={state === "sending"} className="w-full rounded-full bg-skinfit-navy-dark px-5 py-3 font-semibold text-white disabled:opacity-60">
                {state === "sending" ? "Sending" : "Send my details"}
              </button>
            </form>
            <div className="mt-4">{chat}</div>
            <p className="mt-6 text-center text-sm text-skinfit-navy-mid"><a href="/privacy" className="underline">Privacy policy</a></p>
          </>
        )}
      </div>
    </main>
  );
}
