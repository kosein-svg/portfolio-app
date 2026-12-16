import Papa from "papaparse";
import type { AccountType } from "./types";

/** 証券会社のCSV（Shift-JIS / CP932）を文字列にする。UTF-8 BOM 付きならそのまま読む。 */
export function decodeCsv(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder("utf-8").decode(bytes.subarray(3));
  }
  return new TextDecoder("shift_jis").decode(bytes);
}

/** CSV 文字列を行の配列にする。空行は残す（行番号を保つため）。 */
export function parseRows(text: string): string[][] {
  const result = Papa.parse<string[]>(text.replace(/\r\n?/g, "\n"), {
    skipEmptyLines: false,
  });
  return result.data.map((row) => row.map((c) => c.trim()));
}

/** 先頭セルが prefix で始まる見出し行の位置を探す */
export function findHeader(rows: string[][], firstCell: string): number {
  return rows.findIndex((r) => r[0] === firstCell);
}

const EMPTY = new Set(["", "-", "--", "－", "ー"]);

/** "1,523.23" → 1523.23。空・"-"・"--"・"－" は null */
export function num(value: string | undefined): number | null {
  if (value === undefined) return null;
  const v = value.trim();
  if (EMPTY.has(v)) return null;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function numOr0(value: string | undefined): number {
  return num(value) ?? 0;
}

/** "2020/7/16" や "2024年01月17日" → "2020-07-16" */
export function date(value: string | undefined): string | null {
  if (!value) return null;
  const m = value.trim().match(/^(\d{4})[/年-](\d{1,2})[/月-](\d{1,2})日?$/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}

/** 各社の口座区分の表記を統一する */
export function accountType(value: string | undefined): AccountType {
  const v = (value ?? "").replace(/\s/g, "");
  if (v.includes("旧NISA")) return "nisa_old";
  if (/NISA|非税/.test(v)) {
    if (/つみたて|積立/.test(v)) return "nisa_tsumitate";
    return "nisa_growth"; // 成長投資枠・NISA(成)・非税(成長枠)
  }
  if (v.startsWith("特定")) return "tokutei";
  if (v.startsWith("一般")) return "ippan";
  return "unknown";
}

/** 全角英数を半角にする（銘柄コードの比較用） */
export function toHalfWidth(value: string): string {
  return value
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/　/g, " ");
}

/** 行の中身から重複判定用のキーを作る。同じ内容の行が同じファイルに複数あれば occurrence で区別する */
export function makeDedupeKey(parts: (string | number | null)[], occurrence: number): string {
  return [...parts.map((p) => (p === null ? "" : String(p))), occurrence].join("|");
}

/** 同一内容の行に連番を振るためのカウンタ */
export function occurrenceCounter() {
  const seen = new Map<string, number>();
  return (base: string) => {
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return n;
  };
}
