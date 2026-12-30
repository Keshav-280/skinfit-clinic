import "server-only";
import { welcomeValues } from "@/src/lib/wa/core";
import { sendTemplate } from "@/src/lib/wa/send";
import { campaignResult, claimCampaignSend, optedOut, recordMessage } from "@/src/lib/wa/store";

export async function runCampaign(id: number, opts: { template: string; language: string; withName: boolean; blanks?: string[]; headerImage?: string }, people: Array<{ phone: string; name: string }>): Promise<void> {
  let failures = 0;
  for (const p of people) {
    if ((await optedOut(p.phone)) || !(await claimCampaignSend(id, p.phone))) continue;
    const first = welcomeValues(p.name, "")[0];
    // "{name}" in a blank stands for the person's first name
    const values = opts.blanks ? opts.blanks.map((b) => b.replaceAll("{name}", first)) : opts.withName ? [first] : [];
    const res = await sendTemplate("91" + p.phone, opts.template, opts.language, values, opts.headerImage);
    await campaignResult(id, p.phone, res.ok ? res.messageId : null);
    if (res.ok) {
      failures = 0;
      await recordMessage({ phone: "91" + p.phone, name: p.name, waId: res.messageId, dir: "out", sender: "bot", text: `Bulk message sent: ${opts.template}` });
    } else if (++failures >= 10) {
      console.error("[wa campaign] stopped after repeated failures:", res.detail);
      return;
    }
  }
}
