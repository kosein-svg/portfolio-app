import type { AccountType, AssetClass, Broker, Currency, Dividend, Trade } from "@/lib/importers/types";

export interface Holding {
  key: string;
  broker: Broker;
  accountType: AccountType;
  assetClass: AssetClass;
  code: string | null;
  name: string;
  currency: Currency;
  quantity: number;
  /** 取得総額（円）。移動平均法 */
  costJpy: number;
  /** 取得総額（原通貨）。米国株はドル建て、それ以外は円 */
  costLocal: number;
  /** この銘柄・口座の実現損益（円）。現物の売却分 */
  realizedPnlJpy: number;
  /** 履歴が足りず、売却数量が保有数量を上回ったことがある */
  incomplete: boolean;
  /** 履歴上の保有数を超えて売った数量の合計（＝履歴より前から持っていた分の目安） */
  shortfall: number;
}

export interface MarginPosition {
  key: string;
  broker: Broker;
  code: string | null;
  name: string;
  direction: "long" | "short";
  quantity: number;
  /** 建玉の総額（円）＝ 建単価 × 株数 の合計 */
  openValueJpy: number;
  incomplete: boolean;
}

export interface PortfolioSummary {
  holdings: Holding[];
  closedHoldings: Holding[];
  /** 履歴が足りない銘柄（保有中・売却済みとも）。期首残高の入力を促すのに使う */
  incompleteHoldings: Holding[];
  marginPositions: MarginPosition[];
  /** 信用取引の実現損益（円）の合計 */
  marginRealizedPnlJpy: number;
  /** 現物の実現損益（円）の合計 */
  cashRealizedPnlJpy: number;
  dividendsNetJpy: number;
  warnings: string[];
}

const EPS = 1e-9;

function securityId(t: { assetClass: AssetClass; code: string | null; name: string }): string {
  return `${t.assetClass}:${t.code ?? t.name}`;
}

function tradeValueJpy(t: Trade): number {
  if (t.amountJpy !== null) return Math.abs(t.amountJpy);
  const price = t.price ?? 0;
  const perUnit = t.assetClass === "fund" ? price / 10000 : price;
  const local = perUnit * t.quantity + (t.side === "buy" ? t.fee : -t.fee);
  return t.currency === "USD" ? local * (t.fxRate ?? 0) : local;
}

function tradeValueLocal(t: Trade): number {
  if (t.currency === "JPY") return tradeValueJpy(t);
  const price = t.price ?? 0;
  return price * t.quantity + (t.side === "buy" ? t.fee : -t.fee);
}

/** 同じ日の取引は 買い・入庫 → 売り・出庫 の順に処理する（同日の買って売るを正しく扱うため） */
const SIDE_ORDER: Record<Trade["side"], number> = {
  transfer_in: 0,
  buy: 1,
  reinvest: 1,
  margin_open_long: 2,
  margin_open_short: 2,
  delivery_take: 3,
  delivery_give: 3,
  margin_close_long: 4,
  margin_close_short: 4,
  sell: 5,
  transfer_out: 6,
};

/**
 * 取引履歴から現在の保有（移動平均法）と信用建玉を計算する。
 * 履歴の始まりより前から持っていた分は分からないため、売却が保有を上回ったら incomplete を立てる。
 */
export function buildPortfolio(trades: Trade[], dividends: Dividend[]): PortfolioSummary {
  const holdings = new Map<string, Holding>();
  const margins = new Map<string, MarginPosition>();
  const warnings: string[] = [];
  let marginRealizedPnlJpy = 0;

  const sorted = [...trades].sort(
    (a, b) => a.tradeDate.localeCompare(b.tradeDate) || SIDE_ORDER[a.side] - SIDE_ORDER[b.side],
  );

  const holdingFor = (t: Trade): Holding => {
    const key = `${t.broker}|${t.accountType}|${securityId(t)}`;
    let h = holdings.get(key);
    if (!h) {
      h = {
        key,
        broker: t.broker,
        accountType: t.accountType,
        assetClass: t.assetClass,
        code: t.code,
        name: t.name,
        currency: t.currency,
        quantity: 0,
        costJpy: 0,
        costLocal: 0,
        realizedPnlJpy: 0,
        incomplete: false,
        shortfall: 0,
      };
      holdings.set(key, h);
    }
    return h;
  };

  const marginFor = (t: Trade, direction: "long" | "short"): MarginPosition => {
    const key = `${t.broker}|${securityId(t)}|${direction}`;
    let m = margins.get(key);
    if (!m) {
      m = { key, broker: t.broker, code: t.code, name: t.name, direction, quantity: 0, openValueJpy: 0, incomplete: false };
      margins.set(key, m);
    }
    return m;
  };

  const reduceHolding = (h: Holding, qty: number): { costJpy: number; costLocal: number } => {
    if (qty > h.quantity + EPS) {
      h.incomplete = true;
      h.shortfall += qty - h.quantity;
      qty = h.quantity;
    }
    if (h.quantity <= EPS) return { costJpy: 0, costLocal: 0 };
    const ratio = qty / h.quantity;
    const out = { costJpy: h.costJpy * ratio, costLocal: h.costLocal * ratio };
    h.quantity -= qty;
    h.costJpy -= out.costJpy;
    h.costLocal -= out.costLocal;
    if (h.quantity <= EPS) {
      h.quantity = 0;
      h.costJpy = 0;
      h.costLocal = 0;
    }
    return out;
  };

  const reduceMargin = (m: MarginPosition, qty: number) => {
    if (qty > m.quantity + EPS) {
      m.incomplete = true;
      qty = m.quantity;
    }
    if (m.quantity <= EPS) return;
    m.openValueJpy -= (m.openValueJpy * qty) / m.quantity;
    m.quantity -= qty;
    if (m.quantity <= EPS) {
      m.quantity = 0;
      m.openValueJpy = 0;
    }
  };

  for (const t of sorted) {
    switch (t.side) {
      case "buy":
      case "reinvest":
      case "transfer_in": {
        const h = holdingFor(t);
        h.quantity += t.quantity;
        h.costJpy += tradeValueJpy(t);
        h.costLocal += tradeValueLocal(t);
        h.name = t.name;
        break;
      }
      case "sell": {
        const h = holdingFor(t);
        const removed = reduceHolding(h, t.quantity);
        if (!h.incomplete) h.realizedPnlJpy += tradeValueJpy(t) - removed.costJpy;
        break;
      }
      case "transfer_out": {
        reduceHolding(holdingFor(t), t.quantity);
        break;
      }
      case "margin_open_long":
      case "margin_open_short": {
        const m = marginFor(t, t.side === "margin_open_long" ? "long" : "short");
        m.quantity += t.quantity;
        m.openValueJpy += (t.price ?? 0) * t.quantity;
        m.name = t.name;
        break;
      }
      case "margin_close_long":
      case "margin_close_short": {
        reduceMargin(marginFor(t, t.side === "margin_close_long" ? "long" : "short"), t.quantity);
        marginRealizedPnlJpy += t.realizedPnlJpy ?? 0;
        break;
      }
      case "delivery_take": {
        reduceMargin(marginFor(t, "long"), t.quantity);
        const h = holdingFor(t);
        h.quantity += t.quantity;
        h.costJpy += tradeValueJpy(t);
        h.costLocal += tradeValueJpy(t);
        break;
      }
      case "delivery_give": {
        reduceMargin(marginFor(t, "short"), t.quantity);
        reduceHolding(holdingFor(t), t.quantity);
        break;
      }
    }
  }

  const all = [...holdings.values()];
  const open = all.filter((h) => h.quantity > EPS).sort((a, b) => b.costJpy - a.costJpy);
  const closed = all.filter((h) => h.quantity <= EPS);
  const incompleteCount = all.filter((h) => h.incomplete).length;
  if (incompleteCount > 0) {
    warnings.push(
      `${incompleteCount}件の銘柄で、売却数が履歴上の保有数を上回りました。履歴の開始日より前から持っていた分がある可能性があります。`,
    );
  }

  return {
    holdings: open,
    closedHoldings: closed,
    incompleteHoldings: all.filter((h) => h.incomplete),
    marginPositions: [...margins.values()].filter((m) => m.quantity > EPS),
    marginRealizedPnlJpy,
    cashRealizedPnlJpy: all.reduce((s, h) => s + h.realizedPnlJpy, 0),
    dividendsNetJpy: dividends.reduce((s, d) => s + (d.netJpy ?? 0), 0),
    warnings,
  };
}

/** 複数ファイルを取り込んだときに、同じ取引・配当を1件にまとめる */
export function dedupe<T extends { dedupeKey: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((x) => (seen.has(x.dedupeKey) ? false : (seen.add(x.dedupeKey), true)));
}
