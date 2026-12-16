"use client";

import { useState } from "react";
import { overrideKey } from "@/lib/portfolio/overrides";
import type { OpeningPosition } from "@/lib/portfolio/openings";
import type { Holding } from "@/lib/portfolio/positions";
import { ACCOUNT_LABEL, BROKER_LABEL, fmt } from "./labels";

const th = "py-1 font-normal";
const td = "py-1";
const row = "border-t border-neutral-200 dark:border-neutral-800";
const input = "w-28 rounded border border-neutral-300 bg-transparent px-2 py-1 text-right text-sm dark:border-neutral-700";

/**
 * 履歴より前から持っていた分の入力。
 * 「売った数が履歴上の保有数より多い」銘柄を並べ、不足した株数と当時の平均取得単価を入れてもらう。
 */
export function OpeningsPanel({
  incomplete,
  openings,
  onSave,
  onRemove,
}: {
  incomplete: Holding[];
  openings: OpeningPosition[];
  onSave: (o: OpeningPosition) => void;
  onRemove: (o: OpeningPosition) => void;
}) {
  const entered = new Map(openings.map((o) => [overrideKey(o), o]));
  const rows = [
    ...incomplete.map((h) => ({ h, o: entered.get(h.key) })),
    // 入力したので不足が消えた銘柄も、直せるように並べておく
    ...openings.filter((o) => !incomplete.some((h) => h.key === overrideKey(o))).map((o) => ({ h: null, o })),
  ];
  if (rows.length === 0) return null;

  return (
    <section>
      <h2 className="text-lg font-semibold">履歴より前の保有（{rows.length}）</h2>
      <p className="mt-1 text-sm text-neutral-500">
        取引履歴が始まる前から持っていた株の数と平均取得単価を入れると、その後の売却の実現損益が正しくなります。数量の初期値は「履歴上の保有数を超えて売った数」です。いま持っている分もあれば足してください。単価は証券会社の取引報告書や年間取引報告書で確認できます。
      </p>
      <table className="mt-3 w-full text-sm">
        <thead className="text-left text-neutral-500">
          <tr>
            <th className={th}>証券会社</th>
            <th className={th}>口座</th>
            <th className={th}>銘柄</th>
            <th className={`${th} num`}>不足した数</th>
            <th className={`${th} num`}>履歴前の数量</th>
            <th className={`${th} num`}>平均取得単価</th>
            <th className={th}></th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ h, o }) => {
            const base = (h ?? o)!;
            return (
              <OpeningRow
                key={h?.key ?? overrideKey(o!)}
                label={{ broker: BROKER_LABEL[base.broker], account: ACCOUNT_LABEL[base.accountType], code: base.code, name: base.name }}
                shortfall={h?.shortfall ?? null}
                initial={o}
                onSave={(quantity, avgCost, fxRate) =>
                  onSave({
                    broker: base.broker,
                    accountType: base.accountType,
                    assetClass: base.assetClass,
                    code: base.code,
                    name: base.name,
                    currency: base.currency,
                    quantity,
                    avgCost,
                    fxRate,
                  })
                }
                onRemove={o ? () => onRemove(o) : undefined}
                usd={base.currency === "USD"}
                fund={base.assetClass === "fund"}
              />
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function OpeningRow({
  label,
  shortfall,
  initial,
  onSave,
  onRemove,
  usd,
  fund,
}: {
  label: { broker: string; account: string; code: string | null; name: string };
  shortfall: number | null;
  initial?: OpeningPosition;
  onSave: (quantity: number, avgCost: number, fxRate: number | null) => void;
  onRemove?: () => void;
  usd: boolean;
  fund: boolean;
}) {
  const [qty, setQty] = useState(String(initial?.quantity ?? shortfall ?? ""));
  const [cost, setCost] = useState(initial ? String(initial.avgCost) : "");
  const [fx, setFx] = useState(initial?.fxRate ? String(initial.fxRate) : "");
  const q = Number(qty);
  const c = Number(cost);
  const valid = qty !== "" && cost !== "" && q > 0 && c >= 0 && (!usd || Number(fx) > 0);
  const changed = !initial || q !== initial.quantity || c !== initial.avgCost || (usd && Number(fx) !== initial.fxRate);

  return (
    <tr className={row}>
      <td className={td}>{label.broker}</td>
      <td className={td}>{label.account}</td>
      <td className={td}>
        <span className="text-neutral-500">{label.code}</span> {label.name}
      </td>
      <td className={`${td} num`}>{shortfall !== null && shortfall > 0 ? fmt(shortfall) : "—"}</td>
      <td className={`${td} num`}>
        <input className={input} type="number" step="any" min="0" value={qty} onChange={(e) => setQty(e.target.value)} aria-label={`${label.name} の履歴前の数量`} />
      </td>
      <td className={`${td} num`}>
        <input
          className={input}
          type="number"
          step="any"
          min="0"
          value={cost}
          onChange={(e) => setCost(e.target.value)}
          placeholder={usd ? "ドル" : fund ? "円/万口" : "円"}
          aria-label={`${label.name} の平均取得単価`}
        />
        {usd && (
          <input className={`${input} ml-2 w-20`} type="number" step="any" min="0" value={fx} onChange={(e) => setFx(e.target.value)} placeholder="為替" aria-label={`${label.name} の取得時の為替`} />
        )}
      </td>
      <td className={`${td} whitespace-nowrap pl-3 text-right`}>
        <button
          disabled={!valid || !changed}
          onClick={() => onSave(q, c, usd ? Number(fx) : null)}
          className="rounded-md bg-neutral-900 px-3 py-1 text-xs text-white disabled:opacity-30 dark:bg-neutral-100 dark:text-neutral-900"
        >
          {initial ? "更新" : "保存"}
        </button>
        {onRemove && (
          <button onClick={onRemove} className="ml-1 rounded-md px-2 py-1 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800">
            削除
          </button>
        )}
      </td>
    </tr>
  );
}
