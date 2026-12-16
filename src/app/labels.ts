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

/** 損益の色。日本の慣習に合わせて利益を赤、損失を緑にする */
export const pnlClass = (n: number | null) =>
  n === null || n === 0 ? "" : n > 0 ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400";

export const signed = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n).toLocaleString("ja-JP")}`;
