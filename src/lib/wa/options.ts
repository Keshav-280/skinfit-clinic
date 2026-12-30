import "server-only";
import { toOption, type Option } from "@/src/lib/crm/templateRules";
import { listTemplates } from "@/src/lib/wa/templates";

let cache: { at: number; options: Option[] } | null = null;

/** Every template that can be sent by hand, approved or still waiting, remembered for a minute. */
export async function allOptions(): Promise<Option[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.options;
  const options = (await listTemplates()).map(toOption).filter((o): o is Option => o !== null);
  cache = { at: Date.now(), options };
  return options;
}
export const approvedOptions = async () => (await allOptions()).filter((o) => o.status.toUpperCase() === "APPROVED");
/** After a new message is submitted, so it shows at once. */
export const forgetOptions = () => {
  cache = null;
};
