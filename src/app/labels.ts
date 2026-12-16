export const BROKER_LABEL = { sbi: "SBI", rakuten: "楽天", monex: "マネックス" } as const;

export const ACCOUNT_LABEL = {
  tokutei: "特定",
  ippan: "一般",
  nisa_growth: "NISA成長",
  nisa_tsumitate: "NISAつみたて",
  nisa_old: "旧NISA",
  unknown: "—",
} as const;

export const ASSET_LABEL = { jp_stock: "日本株", us_stock: "米国株", fund: "投信" } as const;

export const yen = (n: number) => `${Math.round(n).toLocaleString("ja-JP")} 円`;

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString("ja-JP", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 損益の色。利益は赤、損失は青（赤と緑は色覚の個人差で見分けにくいため） */
export const pnlClass = (n: number | null) =>
  n === null || n === 0 ? "" : n > 0 ? "text-[var(--pnl-up)]" : "text-[var(--pnl-down)]";

export const MARKET_LABEL = ASSET_LABEL;

export const pct = (share: number, digits = 1) => `${(share * 100).toFixed(digits)}%`;

/** 金額を「123.4万円」のように短くする */
export const manYen = (n: number) =>
  Math.abs(n) >= 1e8 ? `${(n / 1e8).toFixed(2)}億円` : Math.abs(n) >= 1e4 ? `${(n / 1e4).toFixed(1)}万円` : `${Math.round(n)}円`;

export const signed = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString("ja-JP")}`;
