import type { Metadata } from "next";
import Link from "next/link";
import { loadUsageReport } from "@/src/lib/usage/load";
import { PERIODS } from "@/src/lib/usage/summary";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Usage report" };

export default async function UsageReportPage() {
  const report = await loadUsageReport();
  return (
    <main className="mx-auto max-w-4xl px-4 py-6 text-[#1E1B31]">
      <Link href="/clinic/ops" className="text-sm font-semibold text-[#2B2F63] underline">
        Back to Ops
      </Link>
      <h1 className="mt-3 text-2xl font-bold">Usage report</h1>
      <p className="mt-1 text-sm text-[#5B66A1]">
        {report.totalPatients} patient accounts. {report.excluded} testing{" "}
        {report.excluded === 1 ? "account is" : "accounts are"} left out of every number.
      </p>
      <p className="mt-4 text-sm font-semibold">
        Scans waiting for review now: {report.waiting}
        {report.overdue > 0 ? `, ${report.overdue} past the promised time` : ""}
      </p>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-[#E4E6F0] bg-white">
        <table className="w-full min-w-[36rem] text-sm">
          <thead>
            <tr className="border-b border-[#E4E6F0] text-right text-[#5B66A1]">
              <th scope="col" className="px-4 py-3 text-left font-semibold">
                What
              </th>
              {PERIODS.map((p) => (
                <th key={p} scope="col" className="px-4 py-3 font-semibold">
                  {p}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {report.rows.map((row) => (
              <tr key={row.label} className="border-b border-[#F0F1F7] text-right last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-semibold">
                  {row.label}
                  {row.note ? (
                    <span className="block text-xs font-normal text-[#5B66A1]">{row.note}</span>
                  ) : null}
                </th>
                {row.values.map((v, i) => (
                  <td key={PERIODS[i]} className="px-4 py-3 text-base tabular-nums">
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
