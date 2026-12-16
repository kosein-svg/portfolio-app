"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { SavedData } from "@/lib/db/load";
import { FILE_KIND_LABEL, parseBrokerCsv, type Dividend, type ParseResult, type Trade } from "@/lib/importers";
import { applyOverrides, overrideKey, type HoldingOverride } from "@/lib/portfolio/overrides";
import { heatmapCells, pnlBySymbol } from "@/lib/portfolio/analytics";
import { openingTrades, type OpeningPosition } from "@/lib/portfolio/openings";
import { buildPortfolio, dedupe } from "@/lib/portfolio/positions";
import { symbolsFor, valueHoldings, valueMargins, type ValuedHolding } from "@/lib/portfolio/valuation";
import type { Quote } from "@/lib/prices/yahoo";
import { USDJPY } from "@/lib/prices/yahoo";
import { AllocationPanel } from "./analysis/allocation-panel";
import { DividendChart } from "./analysis/dividend-chart";
import { Heatmap } from "./analysis/heatmap";
import { SymbolPnlPanel } from "./analysis/symbol-pnl";
import { createImportBatch, deleteOpening, deleteOverride, refreshSaved, saveOpening, saveOverride, saveRows } from "./actions";
import { ACCOUNT_LABEL, ASSET_LABEL, BROKER_LABEL, fmt, pnlClass, signed, yen } from "./labels";
import { OverrideForm } from "./override-form";
import { OpeningsPanel } from "./openings-panel";
import { useLocalOpenings, useLocalOverrides } from "./override-store";

interface LoadedFile {
  name: string;
  result?: ParseResult;
  error?: string;
  /** 保存の結果（保存済みのファイルだけ） */
  saved?: { newTrades: number; newDividends: number; error?: string };
}

/** 1回の保存で送る行数。サーバーアクションの送信サイズ上限（1MB）に収まる量 */
const SAVE_CHUNK = 1000;
const th = "py-1 font-normal";
const td = "py-1";
const row = "border-t border-neutral-200 dark:border-neutral-800";

const VIEWS = [
  { key: "holdings", label: "保有一覧" },
  { key: "analysis", label: "分析" },
  { key: "heatmap", label: "ヒートマップ" },
  { key: "dividends", label: "配当" },
] as const;
type View = (typeof VIEWS)[number]["key"];

/**
 * saved があればデータベース保存モード（取引・配当・補正をSupabaseに保存）、
 * 無ければローカルモード（CSVはその場で読むだけ、補正はこのブラウザに保存）。
 */
export function ImportWorkbench({ saved }: { saved: SavedData | null }) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [quotes, setQuotes] = useState<Record<string, Quote>>(saved?.quotes ?? {});
  const [priceState, setPriceState] = useState<{ loading: boolean; missing: string[]; error?: string; at?: string }>({
    loading: false,
    missing: [],
  });
  const [view, setView] = useState<View>("holdings");
  const [editing, setEditing] = useState<Partial<HoldingOverride> | null>(null);
  const local = useLocalOverrides();
  const localOpenings = useLocalOpenings();
  const overrides = saved ? saved.overrides : local.items;
  const openings = saved ? saved.openings : localOpenings.items;
  const save = (o: HoldingOverride) => (saved ? startSaving(async () => {
    await saveOverride(o);
    router.refresh();
  }) : local.save(o));
  const remove = (o: HoldingOverride) => (saved ? startSaving(async () => {
    await deleteOverride(o);
    router.refresh();
  }) : local.remove(o));
  const saveOpen = (o: OpeningPosition) => (saved ? startSaving(async () => {
    await saveOpening(o);
    router.refresh();
  }) : localOpenings.save(o));
  const removeOpen = (o: OpeningPosition) => (saved ? startSaving(async () => {
    await deleteOpening(o);
    router.refresh();
  }) : localOpenings.remove(o));
  const unsaved = files.filter((f) => f.result && !f.saved);

  async function onSelect(list: FileList | null) {
    if (!list) return;
    const loaded = await Promise.all(
      [...list].map(async (file): Promise<LoadedFile> => {
        try {
          return { name: file.name, result: parseBrokerCsv(new Uint8Array(await file.arrayBuffer())) };
        } catch (e) {
          return { name: file.name, error: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    setFiles((prev) => [...prev.filter((p) => !loaded.some((l) => l.name === p.name)), ...loaded]);
  }

  function saveFiles() {
    startSaving(async () => {
      for (const f of unsaved) {
        const { kind, trades, dividends } = f.result!;
        const outcome = { newTrades: 0, newDividends: 0, error: undefined as string | undefined };
        try {
          const batchId = await createImportBatch(f.name, kind);
          for (let i = 0; i < Math.max(trades.length, dividends.length); i += SAVE_CHUNK) {
            const r = await saveRows(batchId, trades.slice(i, i + SAVE_CHUNK), dividends.slice(i, i + SAVE_CHUNK));
            outcome.newTrades += r.newTrades;
            outcome.newDividends += r.newDividends;
          }
        } catch (e) {
          outcome.error = e instanceof Error ? e.message : String(e);
        }
        setFiles((prev) => prev.map((p) => (p.name === f.name ? { ...p, saved: outcome } : p)));
      }
      await refreshSaved();
      router.refresh();
    });
  }

  const portfolio = useMemo(() => {
    const trades: Trade[] = [...openingTrades(openings), ...(saved?.trades ?? [])];
    const dividends: Dividend[] = [...(saved?.dividends ?? [])];
    for (const f of files) {
      if (!f.result) continue;
      trades.push(...f.result.trades);
      dividends.push(...f.result.dividends);
    }
    const t = dedupe(trades);
    const d = dedupe(dividends);
    return { ...buildPortfolio(t, d), trades: t, dividends: d };
  }, [files, saved, openings]);

  const holdings = useMemo(
    () => valueHoldings(applyOverrides(portfolio.holdings, overrides), quotes),
    [portfolio, overrides, quotes],
  );
  const margins = useMemo(() => valueMargins(portfolio.marginPositions, quotes), [portfolio, quotes]);

  async function refreshPrices() {
    const symbols = symbolsFor(applyOverrides(portfolio.holdings, overrides), portfolio.marginPositions);
    setPriceState((s) => ({ ...s, loading: true, error: undefined }));
    try {
      const res = await fetch(`/api/prices?symbols=${encodeURIComponent(symbols.join(","))}`);
      const body = (await res.json()) as { quotes: Record<string, Quote>; missing: string[] };
      setQuotes((prev) => ({ ...prev, ...body.quotes }));
      setPriceState({ loading: false, missing: body.missing, at: new Date().toLocaleString("ja-JP") });
    } catch (e) {
      setPriceState({ loading: false, missing: [], error: e instanceof Error ? e.message : String(e) });
    }
  }

  const hasData = holdings.length > 0 || portfolio.marginPositions.length > 0 || portfolio.dividendsNetJpy !== 0;
  const valued = holdings.filter((h) => h.marketValueJpy !== null);
  const totalValue = valued.reduce((s, h) => s + h.marketValueJpy!, 0);
  const totalUnrealized = valued.reduce((s, h) => s + h.unrealizedPnlJpy!, 0);
  const marginUnrealized = margins.reduce((s, m) => s + (m.unrealizedPnlJpy ?? 0), 0);

  const latestQuoteAt = useMemo(() => {
    const times = Object.values(quotes).map((q) => q.asOf).filter((t): t is string => t !== null).sort();
    return times.length ? new Date(times[times.length - 1]).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) : null;
  }, [quotes]);

  return (
    <div className="mt-8 space-y-10">
      <section className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900">
          CSVを選ぶ（複数可）
          <input type="file" accept=".csv,text/csv" multiple className="sr-only" onChange={(e) => onSelect(e.target.files)} />
        </label>
        {saved && unsaved.length > 0 && (
          <button
            onClick={saveFiles}
            disabled={saving}
            className="rounded-md bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-600 disabled:opacity-40"
          >
            {saving ? "保存中…" : `${unsaved.length}件のCSVを保存`}
          </button>
        )}
        <button
          onClick={refreshPrices}
          disabled={!hasData || priceState.loading}
          className="rounded-md border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          {priceState.loading ? "価格を取得中…" : "価格を更新"}
        </button>
        <button
          onClick={() => setEditing({})}
          className="rounded-md border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800"
        >
          保有を手入力で追加
        </button>
        {!priceState.at && latestQuoteAt && (
          <span className="text-xs text-neutral-500">
            保存済みの価格（{latestQuoteAt} 時点）
            {quotes[USDJPY] && `・USD/JPY ${fmt(quotes[USDJPY].price, 2)}`}
          </span>
        )}
        {priceState.at && (
          <span className="text-xs text-neutral-500">
            {priceState.at} 取得
            {quotes[USDJPY] && `・USD/JPY ${fmt(quotes[USDJPY].price, 2)}`}
            {priceState.missing.length > 0 && `・取得できなかった銘柄 ${priceState.missing.join(", ")}`}
          </span>
        )}
        {priceState.error && <span className="text-xs text-red-600">価格の取得に失敗しました: {priceState.error}</span>}
      </section>

      {editing && (
        <OverrideForm
          initial={editing}
          onCancel={() => setEditing(null)}
          onSave={(o) => {
            save(o);
            setEditing(null);
          }}
        />
      )}

      {files.length > 0 && (
        <table className="w-full text-sm">
          <thead className="text-left text-neutral-500">
            <tr>
              <th className={th}>ファイル</th>
              <th className={th}>種類</th>
              <th className={`${th} num`}>取引</th>
              <th className={`${th} num`}>配当</th>
              <th className={`${th} num`}>読み飛ばし</th>
              {saved && <th className={th}>保存</th>}
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.name} className={row}>
                <td className={td}>{f.name}</td>
                {f.result ? (
                  <>
                    <td className={td}>{FILE_KIND_LABEL[f.result.kind]}</td>
                    <td className={`${td} num`}>{fmt(f.result.trades.length)}</td>
                    <td className={`${td} num`}>{fmt(f.result.dividends.length)}</td>
                    <td className={`${td} num`}>{fmt(f.result.skipped.length)}</td>
                    {saved && (
                      <td className={`${td} pl-4`}>
                        {!f.saved
                          ? <span className="text-neutral-500">未保存</span>
                          : f.saved.error
                            ? <span className="text-red-600">失敗: {f.saved.error}</span>
                            : `新規 取引${fmt(f.saved.newTrades)}・配当${fmt(f.saved.newDividends)}`}
                      </td>
                    )}
                  </>
                ) : (
                  <td className={`${td} text-red-600`} colSpan={saved ? 5 : 4}>{f.error}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {hasData && (
        <>
          <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="評価額" value={valued.length ? yen(totalValue) : "—"} />
            <Stat label="評価損益" value={valued.length ? `${signed(totalUnrealized)} 円` : "—"} tone={valued.length ? totalUnrealized : null} />
            <Stat label="信用の含み損益" value={margins.some((m) => m.price !== null) ? `${signed(marginUnrealized)} 円` : "—"} tone={marginUnrealized} />
            <Stat label="現物の実現損益" value={`${signed(portfolio.cashRealizedPnlJpy)} 円`} tone={portfolio.cashRealizedPnlJpy} />
            <Stat label="信用の実現損益" value={`${signed(portfolio.marginRealizedPnlJpy)} 円`} tone={portfolio.marginRealizedPnlJpy} />
            <Stat label="受取配当（税引後）" value={yen(portfolio.dividendsNetJpy)} />
          </section>

          {portfolio.warnings.map((w) => (
            <p key={w} className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {w}下の「履歴より前の保有」に、その分の数量と平均取得単価を入れてください。
            </p>
          ))}

          <nav role="tablist" className="flex gap-1 border-b border-neutral-200 text-sm dark:border-neutral-800">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                role="tab"
                aria-selected={view === v.key}
                onClick={() => setView(v.key)}
                className={`-mb-px border-b-2 px-4 py-2 ${view === v.key ? "border-neutral-900 font-medium dark:border-neutral-100" : "border-transparent text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"}`}
              >
                {v.label}
              </button>
            ))}
          </nav>

          {view === "analysis" && (
            <div className="space-y-12">
              <AllocationPanel holdings={holdings} />
              <SymbolPnlPanel rows={pnlBySymbol(holdings, portfolio.closedHoldings, portfolio.trades, portfolio.dividends)} />
            </div>
          )}
          {view === "heatmap" && <Heatmap cells={heatmapCells(holdings)} />}
          {view === "dividends" && <DividendChart dividends={portfolio.dividends} />}

          {view === "holdings" && (<>
          <section>
            <h2 className="text-lg font-semibold">保有銘柄（{holdings.length}）</h2>
            <HoldingsTable
              holdings={holdings}
              onEdit={(h) =>
                setEditing({
                  broker: h.broker,
                  accountType: h.accountType,
                  assetClass: h.assetClass,
                  code: h.code,
                  name: h.name,
                  quantity: h.quantity,
                  avgCost: Math.round((h.costLocal / (h.assetClass === "fund" ? h.quantity / 10000 : h.quantity)) * 100) / 100,
                  currency: h.currency,
                  priceSymbol: h.priceSymbol,
                  manualPrice: h.manualPrice,
                })
              }
              onReset={(h) => {
                const o = overrides.find((x) => overrideKey(x) === h.key);
                if (o) remove(o);
              }}
            />
          </section>

          <OpeningsPanel incomplete={portfolio.incompleteHoldings} openings={openings} onSave={saveOpen} onRemove={removeOpen} />

          <section>
            <h2 className="text-lg font-semibold">信用建玉（{margins.length}）</h2>
            <table className="mt-3 w-full text-sm">
              <thead className="text-left text-neutral-500">
                <tr>
                  <th className={th}>証券会社</th>
                  <th className={th}>銘柄</th>
                  <th className={th}>売買</th>
                  <th className={`${th} num`}>株数</th>
                  <th className={`${th} num`}>平均建単価</th>
                  <th className={`${th} num`}>現在値</th>
                  <th className={`${th} num`}>含み損益</th>
                </tr>
              </thead>
              <tbody>
                {margins.map((m) => (
                  <tr key={m.key} className={row}>
                    <td className={td}>{BROKER_LABEL[m.broker]}</td>
                    <td className={td}>
                      <span className="text-neutral-500">{m.code}</span> {m.name}
                      {m.incomplete && <span className="ml-2 text-xs text-amber-600">履歴不足</span>}
                    </td>
                    <td className={td}>{m.direction === "long" ? "買建" : "売建"}</td>
                    <td className={`${td} num`}>{fmt(m.quantity)}</td>
                    <td className={`${td} num`}>{fmt(m.openValueJpy / m.quantity, 1)}</td>
                    <td className={`${td} num`}>{m.price !== null ? fmt(m.price, 1) : "—"}</td>
                    <td className={`${td} num ${pnlClass(m.unrealizedPnlJpy)}`}>
                      {m.unrealizedPnlJpy !== null ? signed(m.unrealizedPnlJpy) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          </>)}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, tone = null }: { label: string; value: string; tone?: number | null }) {
  return (
    <div className="rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      <div className="text-xs text-neutral-500">{label}</div>
      <div className={`mt-1 text-lg font-semibold tabular-nums ${pnlClass(tone)}`}>{value}</div>
    </div>
  );
}

function HoldingsTable({
  holdings,
  onEdit,
  onReset,
}: {
  holdings: ValuedHolding[];
  onEdit: (h: ValuedHolding) => void;
  onReset: (h: ValuedHolding) => void;
}) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-neutral-500">
          <tr>
            <th className={th}>証券会社・口座</th>
            <th className={th}>銘柄</th>
            <th className={`${th} num`}>数量</th>
            <th className={`${th} num`}>平均取得単価</th>
            <th className={`${th} num`}>現在値</th>
            <th className={`${th} num`}>前日比</th>
            <th className={`${th} num`}>評価額</th>
            <th className={`${th} num`}>評価損益</th>
            <th className={th}></th>
          </tr>
        </thead>
        <tbody>
          {holdings.map((h) => {
            const units = h.assetClass === "fund" ? h.quantity / 10000 : h.quantity;
            const avg = h.costLocal / units;
            const money = (n: number) => (h.currency === "USD" ? `$${fmt(n, 2)}` : fmt(n, h.assetClass === "fund" ? 0 : 1));
            return (
              <tr key={h.key} className={row}>
                <td className={`${td} whitespace-nowrap`}>
                  {BROKER_LABEL[h.broker]}・{ACCOUNT_LABEL[h.accountType]}
                </td>
                <td className={td}>
                  {h.code && <span className="text-neutral-500">{h.code} </span>}
                  {h.name}
                  <span className="ml-2 text-xs text-neutral-400">{ASSET_LABEL[h.assetClass]}</span>
                  {h.incomplete && <span className="ml-2 text-xs text-amber-600">履歴不足</span>}
                  {h.overridden && <span className="ml-2 text-xs text-sky-600">補正済み</span>}
                </td>
                <td className={`${td} num`}>{fmt(h.quantity)}</td>
                <td className={`${td} num`}>{money(avg)}</td>
                <td className={`${td} num`}>
                  {h.price !== null ? money(h.price) : "—"}
                  {h.priceSource === "manual" && <span className="text-xs text-neutral-400"> 手入力</span>}
                </td>
                <td className={`${td} num ${pnlClass(h.dayChangePct)}`}>
                  {h.dayChangePct !== null ? `${h.dayChangePct > 0 ? "+" : ""}${fmt(h.dayChangePct, 2)}%` : "—"}
                </td>
                <td className={`${td} num`}>{h.marketValueJpy !== null ? fmt(h.marketValueJpy) : "—"}</td>
                <td className={`${td} num ${pnlClass(h.unrealizedPnlJpy)}`}>
                  {h.unrealizedPnlJpy !== null
                    ? `${signed(h.unrealizedPnlJpy)}（${fmt(h.unrealizedPnlPct ?? 0, 1)}%）`
                    : "—"}
                </td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  <button onClick={() => onEdit(h)} className="text-xs text-sky-700 hover:underline dark:text-sky-400">
                    補正
                  </button>
                  {h.overridden && (
                    <button onClick={() => onReset(h)} className="ml-2 text-xs text-neutral-500 hover:underline">
                      戻す
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
