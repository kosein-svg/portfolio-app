import type { Dividend, Trade } from "@/lib/importers/types";
import { overrideKey, type HoldingOverride } from "@/lib/portfolio/overrides";

// データベースの行（snake_case）とアプリの型（camelCase）の変換。numeric 列は文字列で返ることがあるので数値に直す

type Row = Record<string, unknown>;
const n = (v: unknown): number => (typeof v === "number" ? v : Number(v));
const nOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : n(v));
const sOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export function tradeToRow(t: Trade, importBatchId: number | null): Row {
  return {
    import_batch_id: importBatchId,
    broker: t.broker,
    account_type: t.accountType,
    asset_class: t.assetClass,
    code: t.code,
    name: t.name,
    trade_date: t.tradeDate,
    settle_date: t.settleDate,
    side: t.side,
    quantity: t.quantity,
    price: t.price,
    currency: t.currency,
    fx_rate: t.fxRate,
    fee: t.fee,
    amount_jpy: t.amountJpy,
    realized_pnl_jpy: t.realizedPnlJpy,
    market: t.market,
    dedupe_key: t.dedupeKey,
  };
}

export function rowToTrade(r: Row): Trade {
  return {
    broker: r.broker as Trade["broker"],
    accountType: r.account_type as Trade["accountType"],
    assetClass: r.asset_class as Trade["assetClass"],
    code: sOrNull(r.code),
    name: String(r.name),
    tradeDate: String(r.trade_date),
    settleDate: sOrNull(r.settle_date),
    side: r.side as Trade["side"],
    quantity: n(r.quantity),
    price: nOrNull(r.price),
    currency: r.currency as Trade["currency"],
    fxRate: nOrNull(r.fx_rate),
    fee: n(r.fee),
    amountJpy: nOrNull(r.amount_jpy),
    realizedPnlJpy: nOrNull(r.realized_pnl_jpy),
    market: sOrNull(r.market),
    dedupeKey: String(r.dedupe_key),
  };
}

export function dividendToRow(d: Dividend, importBatchId: number | null): Row {
  return {
    import_batch_id: importBatchId,
    broker: d.broker,
    account_type: d.accountType,
    asset_class: d.assetClass,
    code: d.code,
    name: d.name,
    pay_date: d.payDate,
    kind: d.kind,
    quantity: d.quantity,
    gross: d.gross,
    net: d.net,
    currency: d.currency,
    net_jpy: d.netJpy,
    tax_jpy: d.taxJpy,
    fx_rate: d.fxRate,
    dedupe_key: d.dedupeKey,
  };
}

export function rowToDividend(r: Row): Dividend {
  return {
    broker: r.broker as Dividend["broker"],
    accountType: r.account_type as Dividend["accountType"],
    assetClass: r.asset_class as Dividend["assetClass"],
    code: sOrNull(r.code),
    name: String(r.name),
    payDate: String(r.pay_date),
    kind: r.kind as Dividend["kind"],
    quantity: nOrNull(r.quantity),
    gross: nOrNull(r.gross),
    net: n(r.net),
    currency: r.currency as Dividend["currency"],
    netJpy: nOrNull(r.net_jpy),
    taxJpy: nOrNull(r.tax_jpy),
    fxRate: nOrNull(r.fx_rate),
    dedupeKey: String(r.dedupe_key),
  };
}

export function overrideToRow(o: HoldingOverride): Row {
  return {
    holding_key: overrideKey(o),
    broker: o.broker,
    account_type: o.accountType,
    asset_class: o.assetClass,
    code: o.code,
    name: o.name,
    quantity: o.quantity,
    avg_cost: o.avgCost,
    currency: o.currency,
    fx_rate: o.fxRate ?? null,
    price_symbol: o.priceSymbol ?? null,
    manual_price: o.manualPrice ?? null,
    updated_at: new Date().toISOString(),
  };
}

export function rowToOverride(r: Row): HoldingOverride {
  return {
    broker: r.broker as HoldingOverride["broker"],
    accountType: r.account_type as HoldingOverride["accountType"],
    assetClass: r.asset_class as HoldingOverride["assetClass"],
    code: sOrNull(r.code),
    name: String(r.name),
    quantity: n(r.quantity),
    avgCost: n(r.avg_cost),
    currency: r.currency as HoldingOverride["currency"],
    fxRate: nOrNull(r.fx_rate),
    priceSymbol: sOrNull(r.price_symbol),
    manualPrice: nOrNull(r.manual_price),
  };
}
