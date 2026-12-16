"use client";

import { useState } from "react";
import type { SymbolPnl } from "@/lib/portfolio/analytics";
import { ASSET_LABEL, pnlClass, signed } from "../labels";
import { TipRow, useTooltip } from "./tooltip";

const TOP = 20;

/**
 * 銘柄別損益。符号つきの量なので、0を中心に左右へ伸びる棒（損失は青、利益は赤）。
 * 上位と下位を見せ、残りは「すべて表示」で開く。
 */
export function SymbolPnlPanel({ rows }: { rows: SymbolPnl[] }) {
  const [all, setAll] = useState(false);
  const tip = useTooltip();
  const visible = all || rows.length <= TOP * 2 ? rows : [...rows.slice(0, TOP), ...rows.slice(-TOP)];
  const maxAbs = Math.max(...rows.map((r) => Math.abs(r.totalJpy)), 1);
  const total = rows.reduce((s, r) => s + r.totalJpy, 0);

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">銘柄別損益</h2>
        <span className={`text-sm tabular-nums ${pnlClass(total)}`}>合計 {signed(total)} 円</span>
      </div>
      <p className="mt-1 text-sm text-neutral-500">
        含み損益＋現物の実現損益＋信用の実現損益＋受取配当（税引後）。証券会社・口座をまたいで同じ銘柄はまとめています。
      </p>
      <div className="relative mt-3 overflow-x-auto" data-tip-root>
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-500">
            <tr>
              <th className="py-1 font-normal">銘柄</th>
              <th className="py-1 font-normal num">含み</th>
              <th className="py-1 font-normal num">実現（現物）</th>
              <th className="py-1 font-normal num">実現（信用）</th>
              <th className="py-1 font-normal num">配当</th>
              <th className="py-1 pl-4 font-normal num">合計</th>
              <th className="w-[28%] py-1 font-normal"><span className="sr-only">合計の棒</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r, i) => {
              const gap = !all && rows.length > TOP * 2 && i === TOP;
              const width = (Math.abs(r.totalJpy) / maxAbs) * 50;
              return (
                <tr key={r.key} className={`border-t ${gap ? "border-t-2 border-dashed border-neutral-300 dark:border-neutral-700" : "border-neutral-200 dark:border-neutral-800"}`}>
                  <td className="py-1">
                    {r.code && <span className="text-neutral-500">{r.code} </span>}
                    {r.name}
                    {r.assetClass !== "jp_stock" && <span className="ml-1 text-xs text-neutral-400">{ASSET_LABEL[r.assetClass]}</span>}
                    {r.incomplete && <span className="ml-2 text-xs text-amber-600">履歴不足</span>}
                    {r.missingPrice && <span className="ml-2 text-xs text-neutral-400">現在値なし</span>}
                  </td>
                  <Cell v={r.unrealizedJpy} />
                  <Cell v={r.realizedCashJpy} />
                  <Cell v={r.realizedMarginJpy} />
                  <Cell v={r.dividendsJpy} />
                  <td className={`py-1 pl-4 num font-medium ${pnlClass(r.totalJpy)}`}>{signed(r.totalJpy)}</td>
                  <td className="py-1 pl-3">
                    <div
                      className="relative h-4"
                      onMouseMove={(e) =>
                        tip.show(e, (
                          <>
                            <div className="mb-1 font-medium">{r.name}</div>
                            <TipRow label="含み" value={signed(r.unrealizedJpy)} />
                            <TipRow label="実現（現物）" value={signed(r.realizedCashJpy)} />
                            <TipRow label="実現（信用）" value={signed(r.realizedMarginJpy)} />
                            <TipRow label="配当" value={signed(r.dividendsJpy)} />
                            <TipRow label="合計" value={`${signed(r.totalJpy)} 円`} />
                          </>
                        ))
                      }
                      onMouseLeave={tip.hide}
                    >
                      <div className="absolute inset-y-0 left-1/2 w-px" style={{ background: "var(--viz-axis)" }} />
                      <div
                        className={`absolute inset-y-0.5 ${r.totalJpy >= 0 ? "rounded-r" : "rounded-l"}`}
                        style={{
                          left: r.totalJpy >= 0 ? "50%" : `${50 - width}%`,
                          width: `${width}%`,
                          background: r.totalJpy >= 0 ? "var(--viz-up-2)" : "var(--viz-down-2)",
                        }}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {tip.node}
      </div>
      {rows.length > TOP * 2 && (
        <button onClick={() => setAll((v) => !v)} className="mt-2 text-sm text-sky-700 hover:underline dark:text-sky-400">
          {all ? `上位・下位${TOP}銘柄だけ表示` : `すべて表示（${rows.length}銘柄）`}
        </button>
      )}
    </section>
  );
}

function Cell({ v }: { v: number }) {
  return <td className={`py-1 num ${pnlClass(v)}`}>{v === 0 ? "—" : signed(v)}</td>;
}
