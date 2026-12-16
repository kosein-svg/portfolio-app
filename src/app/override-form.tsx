"use client";

import { useState } from "react";
import type { AccountType, AssetClass, Broker } from "@/lib/importers/types";
import type { HoldingOverride } from "@/lib/portfolio/overrides";
import { ACCOUNT_LABEL, ASSET_LABEL, BROKER_LABEL } from "./labels";

const input =
  "w-full rounded border border-neutral-300 bg-transparent px-2 py-1 text-sm dark:border-neutral-700";

/** 保有の手動補正を1件入力するフォーム。既存の保有から開いたときは値が入った状態で始まる */
export function OverrideForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Partial<HoldingOverride>;
  onSave: (o: HoldingOverride) => void;
  onCancel: () => void;
}) {
  const [o, setO] = useState<Partial<HoldingOverride>>({
    broker: "sbi",
    accountType: "tokutei",
    assetClass: "jp_stock",
    currency: "JPY",
    ...initial,
  });
  const set = <K extends keyof HoldingOverride>(k: K, v: HoldingOverride[K]) => setO((p) => ({ ...p, [k]: v }));
  const numOrNull = (v: string) => (v.trim() === "" ? null : Number(v));
  const valid =
    o.broker && o.accountType && o.assetClass && (o.code || o.name) && o.quantity != null && o.avgCost != null;

  return (
    <form
      className="grid grid-cols-2 gap-3 rounded-lg border border-neutral-200 p-4 sm:grid-cols-4 dark:border-neutral-800"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSave({
          broker: o.broker!,
          accountType: o.accountType!,
          assetClass: o.assetClass!,
          code: o.code?.trim() || null,
          name: o.name?.trim() ?? "",
          quantity: o.quantity!,
          avgCost: o.avgCost!,
          currency: o.assetClass === "us_stock" ? "USD" : "JPY",
          fxRate: o.fxRate ?? null,
          priceSymbol: o.priceSymbol?.trim() || null,
          manualPrice: o.manualPrice ?? null,
        });
      }}
    >
      <Field label="証券会社">
        <select className={input} value={o.broker} onChange={(e) => set("broker", e.target.value as Broker)}>
          {Object.entries(BROKER_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </Field>
      <Field label="口座">
        <select className={input} value={o.accountType} onChange={(e) => set("accountType", e.target.value as AccountType)}>
          {Object.entries(ACCOUNT_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </Field>
      <Field label="種類">
        <select className={input} value={o.assetClass} onChange={(e) => set("assetClass", e.target.value as AssetClass)}>
          {Object.entries(ASSET_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </Field>
      <Field label="コード・ティッカー">
        <input className={input} value={o.code ?? ""} onChange={(e) => set("code", e.target.value)} placeholder="4437 / AAPL" />
      </Field>
      <Field label="銘柄名">
        <input className={input} value={o.name ?? ""} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <Field label={o.assetClass === "fund" ? "口数" : "数量（0で削除）"}>
        <input className={input} type="number" step="any" value={o.quantity ?? ""} onChange={(e) => set("quantity", numOrNull(e.target.value) as number)} />
      </Field>
      <Field label={o.assetClass === "us_stock" ? "平均取得単価（ドル）" : o.assetClass === "fund" ? "平均取得単価（円/万口）" : "平均取得単価（円）"}>
        <input className={input} type="number" step="any" value={o.avgCost ?? ""} onChange={(e) => set("avgCost", numOrNull(e.target.value) as number)} />
      </Field>
      {o.assetClass === "us_stock" && (
        <Field label="取得時の為替（円/ドル）">
          <input className={input} type="number" step="any" value={o.fxRate ?? ""} onChange={(e) => set("fxRate", numOrNull(e.target.value))} />
        </Field>
      )}
      <Field label={o.assetClass === "fund" ? "ISIN（基準価額の自動取得用）" : "価格シンボル（任意）"}>
        <input className={input} value={o.priceSymbol ?? ""} onChange={(e) => set("priceSymbol", e.target.value)} placeholder="投信は ISIN（JP90C000H1T1 など）" />
      </Field>
      <Field label="現在値の手入力（任意）">
        <input className={input} type="number" step="any" value={o.manualPrice ?? ""} onChange={(e) => set("manualPrice", numOrNull(e.target.value))} />
      </Field>
      <div className="col-span-2 flex items-end gap-2 sm:col-span-4">
        <button type="submit" disabled={!valid} className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-neutral-900">
          保存
        </button>
        <button type="button" onClick={onCancel} className="rounded-md px-3 py-1.5 text-sm text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800">
          キャンセル
        </button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs text-neutral-500">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}
