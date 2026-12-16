"use client";

import { useState } from "react";
import { allocation, type AllocationDimension } from "@/lib/portfolio/analytics";
import type { ValuedHolding } from "@/lib/portfolio/valuation";
import { ACCOUNT_LABEL, ASSET_LABEL, BROKER_LABEL, fmt, pct } from "../labels";

const DIMENSIONS: { key: AllocationDimension; label: string }[] = [
  { key: "assetClass", label: "資産の種類" },
  { key: "accountType", label: "口座" },
  { key: "broker", label: "証券会社" },
];

const LABELS: Record<AllocationDimension, Record<string, string>> = {
  assetClass: ASSET_LABEL,
  accountType: ACCOUNT_LABEL,
  broker: BROKER_LABEL,
};

/** 資産配分。部分と全体の比較なので、割合の横棒（1色）で見せる */
export function AllocationPanel({ holdings }: { holdings: ValuedHolding[] }) {
  const [by, setBy] = useState<AllocationDimension>("assetClass");
  const { slices, totalJpy, usedCostCount } = allocation(holdings, by);
  const max = Math.max(...slices.map((s) => s.share), 0);

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">資産配分</h2>
        <div role="tablist" className="flex gap-1 rounded-md bg-neutral-100 p-1 text-sm dark:bg-neutral-800">
          {DIMENSIONS.map((d) => (
            <button
              key={d.key}
              role="tab"
              aria-selected={by === d.key}
              onClick={() => setBy(d.key)}
              className={`rounded px-3 py-1 ${by === d.key ? "bg-white shadow-sm dark:bg-neutral-950" : "text-neutral-500"}`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-neutral-500">
        合計 {fmt(totalJpy)} 円（現物のみ。信用建玉は含まない）
        {usedCostCount > 0 && `。現在値の無い${usedCostCount}銘柄は取得額で計算`}
      </p>
      <table className="mt-4 w-full text-sm">
        <caption className="sr-only">資産配分の内訳</caption>
        <tbody>
          {slices.map((s) => (
            <tr key={s.key}>
              <th scope="row" className="w-32 py-1.5 pr-3 text-left font-normal">{LABELS[by][s.key] ?? s.key}</th>
              <td className="py-1.5">
                <div className="h-5 w-full">
                  <div
                    className="h-full rounded-r"
                    style={{ width: `${max > 0 ? (s.share / max) * 100 : 0}%`, background: "var(--viz-series-1)", minWidth: 2 }}
                  />
                </div>
              </td>
              <td className="w-16 py-1.5 pl-3 text-right tabular-nums">{pct(s.share)}</td>
              <td className="w-36 py-1.5 pl-3 text-right tabular-nums text-neutral-500">{fmt(s.valueJpy)} 円</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
