"use client";

import { useMemo, useState } from "react";
import { FILE_KIND_LABEL, parseBrokerCsv, type Dividend, type ParseResult, type Trade } from "@/lib/importers";
import { buildPortfolio, dedupe, type Holding } from "@/lib/portfolio/positions";

const BROKER_LABEL = { sbi: "SBI", rakuten: "楽天", monex: "マネックス" } as const;
const ACCOUNT_LABEL = {
  tokutei: "特定",
  ippan: "一般",
  nisa_growth: "NISA成長",
  nisa_tsumitate: "NISAつみたて",
  nisa_old: "旧NISA",
  unknown: "—",
} as const;
const ASSET_LABEL = { jp_stock: "日本株", us_stock: "米国株", fund: "投信" } as const;

const yen = (n: number) => `${Math.round(n).toLocaleString("ja-JP")} 円`;
const fmt = (n: number, digits = 0) =>
  n.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });

interface LoadedFile {
  name: string;
  result?: ParseResult;
  error?: string;
}

export function ImportWorkbench() {
  const [files, setFiles] = useState<LoadedFile[]>([]);

  async function onSelect(list: FileList | null) {
    if (!list) return;
    const loaded = await Promise.all(
      [...list].map(async (file): Promise<LoadedFile> => {
        try {
          const result = parseBrokerCsv(new Uint8Array(await file.arrayBuffer()));
          return { name: file.name, result };
        } catch (e) {
          return { name: file.name, error: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    setFiles((prev) => [...prev.filter((p) => !loaded.some((l) => l.name === p.name)), ...loaded]);
  }

  const portfolio = useMemo(() => {
    const trades: Trade[] = [];
    const dividends: Dividend[] = [];
    for (const f of files) {
      if (!f.result) continue;
      trades.push(...f.result.trades);
      dividends.push(...f.result.dividends);
    }
    if (trades.length === 0 && dividends.length === 0) return null;
    return buildPortfolio(dedupe(trades), dedupe(dividends));
  }, [files]);

  return (
    <div className="mt-8 space-y-10">
      <section>
        <label className="inline-flex cursor-pointer items-center rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900">
          CSVを選ぶ（複数可）
          <input
            type="file"
            accept=".csv,text/csv"
            multiple
            className="sr-only"
            onChange={(e) => onSelect(e.target.files)}
          />
        </label>
        {files.length > 0 && (
          <table className="mt-4 w-full text-sm">
            <thead className="text-left text-neutral-500">
              <tr>
                <th className="py-1 font-normal">ファイル</th>
                <th className="py-1 font-normal">種類</th>
                <th className="py-1 font-normal num">取引</th>
                <th className="py-1 font-normal num">配当</th>
                <th className="py-1 font-normal num">読み飛ばし</th>
              </tr>
            </thead>
            <tbody>
              {files.map((f) => (
                <tr key={f.name} className="border-t border-neutral-200 dark:border-neutral-800">
                  <td className="py-1">{f.name}</td>
                  {f.result ? (
                    <>
                      <td className="py-1">{FILE_KIND_LABEL[f.result.kind]}</td>
                      <td className="py-1 num">{fmt(f.result.trades.length)}</td>
                      <td className="py-1 num">{fmt(f.result.dividends.length)}</td>
                      <td className="py-1 num">{fmt(f.result.skipped.length)}</td>
                    </>
                  ) : (
                    <td className="py-1 text-red-600" colSpan={4}>
                      {f.error}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {portfolio && (
        <>
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat label="保有銘柄の取得額" value={yen(portfolio.holdings.reduce((s, h) => s + h.costJpy, 0))} />
            <Stat label="現物の実現損益" value={yen(portfolio.cashRealizedPnlJpy)} />
            <Stat label="信用の実現損益" value={yen(portfolio.marginRealizedPnlJpy)} />
            <Stat label="受取配当（税引後）" value={yen(portfolio.dividendsNetJpy)} />
          </section>

          {portfolio.warnings.map((w) => (
            <p key={w} className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {w}
            </p>
          ))}

          <section>
            <h2 className="text-lg font-semibold">保有銘柄（{portfolio.holdings.length}）</h2>
            <p className="mt-1 text-sm text-neutral-500">
              取得額は移動平均法。現在値と評価損益は、価格の取り込み（次の作業）で表示します。
            </p>
            <HoldingsTable holdings={portfolio.holdings} />
          </section>

          <section>
            <h2 className="text-lg font-semibold">信用建玉（{portfolio.marginPositions.length}）</h2>
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-neutral-500">
                <tr>
                  <th className="py-1 font-normal">証券会社</th>
                  <th className="py-1 font-normal">銘柄</th>
                  <th className="py-1 font-normal">売買</th>
                  <th className="py-1 font-normal num">株数</th>
                  <th className="py-1 font-normal num">平均建単価</th>
                  <th className="py-1 font-normal num">建玉金額</th>
                </tr>
              </thead>
              <tbody>
                {portfolio.marginPositions.map((m) => (
                  <tr key={m.key} className="border-t border-neutral-200 dark:border-neutral-800">
                    <td className="py-1">{BROKER_LABEL[m.broker]}</td>
                    <td className="py-1">
                      <span className="text-neutral-500">{m.code}</span> {m.name}
                    </td>
                    <td className="py-1">{m.direction === "long" ? "買建" : "売建"}</td>
                    <td className="py-1 num">{fmt(m.quantity)}</td>
                    <td className="py-1 num">{fmt(m.openValueJpy / m.quantity, 1)}</td>
                    <td className="py-1 num">{yen(m.openValueJpy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-1 text-lg font-semibold num text-left">{value}</div>
    </div>
  );
}

function HoldingsTable({ holdings }: { holdings: Holding[] }) {
  return (
    <table className="mt-3 w-full text-sm">
      <thead className="text-left text-neutral-500">
        <tr>
          <th className="py-1 font-normal">証券会社</th>
          <th className="py-1 font-normal">口座</th>
          <th className="py-1 font-normal">種類</th>
          <th className="py-1 font-normal">銘柄</th>
          <th className="py-1 font-normal num">数量</th>
          <th className="py-1 font-normal num">平均取得単価</th>
          <th className="py-1 font-normal num">取得額（円）</th>
        </tr>
      </thead>
      <tbody>
        {holdings.map((h) => {
          const unitDivisor = h.assetClass === "fund" ? h.quantity / 10000 : h.quantity;
          const avg = h.costLocal / unitDivisor;
          return (
            <tr key={h.key} className="border-t border-neutral-200 dark:border-neutral-800">
              <td className="py-1">{BROKER_LABEL[h.broker]}</td>
              <td className="py-1">{ACCOUNT_LABEL[h.accountType]}</td>
              <td className="py-1">{ASSET_LABEL[h.assetClass]}</td>
              <td className="py-1">
                {h.code && <span className="text-neutral-500">{h.code} </span>}
                {h.name}
                {h.incomplete && <span className="ml-2 text-xs text-amber-600">履歴不足</span>}
              </td>
              <td className="py-1 num">{fmt(h.quantity)}</td>
              <td className="py-1 num">
                {h.currency === "USD" ? `$${fmt(avg, 2)}` : `${fmt(avg, 2)} 円`}
                {h.assetClass === "fund" && <span className="text-xs text-neutral-500">/万口</span>}
              </td>
              <td className="py-1 num">{yen(h.costJpy)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
