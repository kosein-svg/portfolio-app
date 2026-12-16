import iconv from "iconv-lite";
import { describe, expect, it } from "vitest";
import { buildPortfolio } from "../portfolio/positions";
import { parseBrokerCsv } from "./index";

/** テスト用: UTF-8 の文字列を証券会社と同じ Shift-JIS（CP932）にする */
const sjis = (lines: string[]) => new Uint8Array(iconv.encode(lines.join("\r\n") + "\r\n", "cp932"));

// 数値はすべて架空。列の並びは各社の実際のCSVに合わせている
const SBI_TRADES = sjis([
  "",
  "約定履歴照会 ",
  "",
  "商品指定,約定開始年月日,約定終了年月日,明細数,明細指定開始,明細指定終了",
  '"すべての商品","2024年01月17日","2026年12月16日","4","1","4"',
  "",
  "（注）明細数はご指定された期間の合計です。",
  "約定日,銘柄,銘柄コード,市場,取引,期限,預り,課税,約定数量,約定単価,手数料/諸経費等,税額,受渡日,受渡金額/決済損益",
  '"2025/01/06","テスト工業","1111","東証",株式現物買,"--"," 特定 ","--",200,500,--,--,"2025/01/08",100000',
  '"2025/02/03","テスト工業","1111","東証",株式現物売,"--"," 特定 ","申告",100,600,--,--,"2025/02/05",60000',
  '"2025/03/03","サンプル商事","2222","東証",信用新規買,"6ヶ月"," 特定 ","--",300,1000,--,--,"2025/03/05",--',
  '"2025/03/10","サンプル商事","2222","東証",信用返済売,"6ヶ月"," 特定 ","申告",100,1100,12,--,"2025/03/12",9988',
  '"2025/03/21","サンプル商事","2222","--",現引,"6ヶ月"," 特定 ","--",100,1000,50,--,"2025/03/25",-100050',
]);

const SBI_DIVIDENDS = sjis([
  '"検索件数","2"',
  '"受渡日","2026/1/1-2026/12/16"',
  "",
  '"商品","金額(税引後・円)","金額(税引後・USD)"',
  '"国内株式(現物)","1,000",',
  "",
  '"受渡日","口座","商品","銘柄名","数量","金額(税引後・円)"',
  '"2026/12/10","特定/一般","国内株式(現物)","テスト工業 1111","100","797"',
  '"2026/12/9","特定/一般","国内株式(信用)","サンプル商事 2222","200","-1,500"',
]);

const RAKUTEN_JP = sjis([
  "約定日,受渡日,銘柄コード,銘柄名,市場名称,口座区分,取引区分,売買区分,信用区分,弁済期限,数量［株］,単価［円］,手数料［円］,税金等［円］,諸費用［円］,税区分,受渡金額［円］,建約定日,建単価［円］,建手数料［円］,建手数料消費税［円］,金利（支払）〔円〕,金利（受取）〔円〕,逆日歩／特別空売り料（支払）〔円〕,逆日歩（受取）〔円〕,貸株料,事務管理費〔円〕（税抜）,名義書換料〔円〕（税抜）",
  '"2024/6/3","2024/6/5","3333","ＥＸＡＭＰＬＥ","東証","NISA成長投資枠","現物","買付","-","-","100","2,000.0","0","0","0","-","200,000","-","0.0","0","0","0","0","0","0","0","0","0"',
  '"2023/6/28","2023/7/3","3333","ＥＸＡＭＰＬＥ","東証","特定","","入庫","-","-","100","1,500.5","0","0","0","-","-","-","0.0","0","0","0","0","0","0","0","0","0"',
  '"2026/5/15","2026/5/19","4444","キオクシア例","JAX","特定","信用返済","売埋","制度","6ヶ月","100","46,570.0","0","0","355","源徴あり","23,645","2026/5/15","46,330.0","0","0","355","0","0","0","0","0","0"',
]);

const RAKUTEN_US = sjis([
  "約定日,受渡日,ティッカー,銘柄名,口座,取引区分,売買区分,信用区分,弁済期限,決済通貨,数量［株］,単価［USドル］,約定代金［USドル］,為替レート,手数料［USドル］,税金［USドル］,受渡金額［USドル］,受渡金額［円］",
  '"2023/4/25","2023/4/27","AAA","AAA INC","特定","現物","買付","-","-","円","3","60.0000","180.00","130.000","0.80","0.08","-","23,514.00"',
  '"2023/9/19","2023/9/21","AAA","AAA INC","特定","現物","買付","-","-","ＵＳドル","1","90.0000","90.00","150.000","0.40","0.04","90.44","-"',
  '"2024/1/10","2024/1/12","AAA","AAA INC","特定","現物","売付","-","-","円","2","100.0000","200.00","145.000","0.90","0.09","-","28,856.00"',
]);

const RAKUTEN_DIVIDENDS = sjis([
  "配当金・分配金・利金一覧",
  "入金日(受渡日),商品,口座,銘柄コード,銘柄,受取通貨,単価[円/現地通貨],数量[株/口/額面],配当金・分配金・利金合計(税引前)[円/現地通貨],外国税額[円],為替レート,申告レート,国内税額合計[円],受取金額(税引後)[円/現地通貨]",
  '"2023/01/17","米国株式","旧NISA","AAA","AAA INC","USドル","0.5","2","1.00","-","130.00","-","0","0.90"',
  '"2024/06/21","国内株式","特定・一般","3333","ＥＸＡＭＰＬＥ","円","25.00","100","2,500","-","-","-","508","1,992"',
  '"2026/12/15","信用配当落調整金","特定","4444","キオクシア例","円","12.5","100","-","-","-","-","-","-1,250"',
]);

const MONEX = sjis([
  '"銘柄名","銘柄コード","市場名","口座区分","商品区分","取引区分","預り区分","受渡日","約定日","数量","約定価格","為替レート","受渡金額"',
  '"東京例","5555","","－","その他","信用配当金","－","2026/12/16","2026/12/16","－","－","－","4403"',
  '"－","","","－","その他","源泉徴収（所得税）","－","2026/12/16","2026/12/16","－","－","－","-674"',
  '"－","","","－","その他","源泉徴収（地方税）","－","2026/12/16","2026/12/16","－","－","－","-220"',
  '"例工業","6666","東証","非税","株式","株式現物買","普通預り","2026/12/16","2026/12/14","100","2040","－","-204000"',
  '"例工業","6666","","－","その他","国内株式配当","－","2026/12/09","2026/12/09","100","65","－","5180"',
  '"－","","","－","その他","振込入金","－","2026/12/14","2026/12/12","－","－","－","300000"',
  '"ｅＭＡＸＩＳ　Ｓｌｉｍ　例","","","非税(積立枠)","投信","カード積立","普通預り","2026/12/08","2026/12/02","4015","37363","－","-15000"',
  '"例工業","6666","東証","特定","株式","新規（半年）買","－","2026/01/06","2025/12/30","100","2000","－","－"',
  '"例工業","6666","東証","特定","株式","返済（半年）売","－","2026/01/08","2026/01/06","100","2100","－","9800"',
]);

describe("証券会社CSVの判定と読み取り", () => {
  it("SBI 約定履歴: 現物・信用・現引を読み、買付の受渡金額を支払い（負）にする", () => {
    const r = parseBrokerCsv(SBI_TRADES);
    expect(r.kind).toBe("sbi_trades");
    expect(r.trades.map((t) => t.side)).toEqual(["buy", "sell", "margin_open_long", "margin_close_long", "delivery_take"]);
    expect(r.trades[0]).toMatchObject({ code: "1111", accountType: "tokutei", tradeDate: "2025-01-06", amountJpy: -100000 });
    expect(r.trades[3].realizedPnlJpy).toBe(9988);
    expect(r.trades[4]).toMatchObject({ amountJpy: -100050, market: null });
  });

  it("SBI 配当金: 銘柄名とコードを分け、信用分は配当落調整金として扱う", () => {
    const r = parseBrokerCsv(SBI_DIVIDENDS);
    expect(r.kind).toBe("sbi_dividends");
    expect(r.dividends).toHaveLength(2);
    expect(r.dividends[0]).toMatchObject({ code: "1111", name: "テスト工業", net: 797, kind: "dividend", payDate: "2026-12-10" });
    expect(r.dividends[1]).toMatchObject({ code: "2222", net: -1500, kind: "margin_adjustment" });
  });

  it("楽天 国内株式: 入庫と信用返済を読み、決済損益を建単価から計算する", () => {
    const r = parseBrokerCsv(RAKUTEN_JP);
    expect(r.kind).toBe("rakuten_jp_trades");
    expect(r.trades.map((t) => t.side)).toEqual(["buy", "transfer_in", "margin_close_long"]);
    expect(r.trades[0]).toMatchObject({ accountType: "nisa_growth", name: "EXAMPLE", amountJpy: -200000 });
    expect(r.trades[1]).toMatchObject({ price: 1500.5, quantity: 100 });
    // (46,570 − 46,330) × 100 − 諸費用 355 = 23,645（CSVの受渡金額と一致）
    expect(r.trades[2].realizedPnlJpy).toBe(23645);
  });

  it("楽天 米国株式: 円貨決済と外貨決済の両方で円の受渡金額を出す", () => {
    const r = parseBrokerCsv(RAKUTEN_US);
    expect(r.kind).toBe("rakuten_us_trades");
    expect(r.trades[0]).toMatchObject({ currency: "USD", fxRate: 130, fee: 0.88, amountJpy: -23514 });
    expect(r.trades[1].amountJpy).toBe(-Math.round(90.44 * 150));
    expect(r.trades[2]).toMatchObject({ side: "sell", amountJpy: 28856 });
  });

  it("楽天 配当金: ドル建ての受取額を円に換算し、信用配当落調整金を区別する", () => {
    const r = parseBrokerCsv(RAKUTEN_DIVIDENDS);
    expect(r.kind).toBe("rakuten_dividends");
    expect(r.dividends[0]).toMatchObject({ currency: "USD", net: 0.9, netJpy: 117, accountType: "nisa_old", assetClass: "us_stock" });
    expect(r.dividends[1]).toMatchObject({ gross: 2500, net: 1992, taxJpy: 508, accountType: "tokutei" });
    expect(r.dividends[2]).toMatchObject({ kind: "margin_adjustment", net: -1250 });
  });

  it("マネックス 取引履歴: 信用配当金に直後の源泉徴収を付け、入出金は読み飛ばす", () => {
    const r = parseBrokerCsv(MONEX);
    expect(r.kind).toBe("monex_history");
    expect(r.skipped).toEqual([]);
    expect(r.dividends[0]).toMatchObject({ kind: "margin_adjustment", gross: 4403, taxJpy: 894, net: 3509 });
    expect(r.dividends[1]).toMatchObject({ kind: "dividend", gross: 6500, net: 5180, taxJpy: 1320 });
    expect(r.trades.map((t) => t.side)).toEqual(["buy", "buy", "margin_open_long", "margin_close_long"]);
    expect(r.trades[0].accountType).toBe("nisa_growth");
    expect(r.trades[1]).toMatchObject({ assetClass: "fund", code: null, name: "eMAXIS Slim 例", accountType: "nisa_tsumitate" });
    expect(r.trades[3].realizedPnlJpy).toBe(9800);
  });

  it("対応していないCSVはエラーにする", () => {
    expect(() => parseBrokerCsv(sjis(["a,b,c", "1,2,3"]))).toThrow(/対応していない/);
  });

  it("同じファイルを2回読んでも重複キーは同じになる", () => {
    const a = parseBrokerCsv(SBI_TRADES).trades.map((t) => t.dedupeKey);
    const b = parseBrokerCsv(SBI_TRADES).trades.map((t) => t.dedupeKey);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });
});

describe("保有の計算（移動平均法）", () => {
  it("買い→一部売り→現引きで、保有数・取得額・実現損益・信用建玉が合う", () => {
    const { trades } = parseBrokerCsv(SBI_TRADES);
    const p = buildPortfolio(trades, []);
    const test1 = p.holdings.find((h) => h.code === "1111")!;
    expect(test1.quantity).toBe(100);
    expect(test1.costJpy).toBe(50000);
    expect(test1.realizedPnlJpy).toBe(10000);
    const test2 = p.holdings.find((h) => h.code === "2222")!;
    expect(test2).toMatchObject({ quantity: 100, costJpy: 100050 });
    expect(p.marginPositions).toEqual([
      expect.objectContaining({ code: "2222", direction: "long", quantity: 100, openValueJpy: 100000 }),
    ]);
    expect(p.marginRealizedPnlJpy).toBe(9988);
  });

  it("米国株は円とドルの両方で取得額を持つ", () => {
    const { trades } = parseBrokerCsv(RAKUTEN_US);
    const [h] = buildPortfolio(trades, []).holdings;
    expect(h.quantity).toBe(2);
    expect(h.costLocal).toBeCloseTo(((180.88 + 90.44) * 2) / 4, 2);
  });

  it("履歴より前から持っていた分を売ると incomplete になり、警告を出す", () => {
    const { trades } = parseBrokerCsv(SBI_TRADES);
    const onlySell = trades.filter((t) => t.side === "sell");
    const p = buildPortfolio(onlySell, []);
    expect(p.closedHoldings[0].incomplete).toBe(true);
    expect(p.warnings).toHaveLength(1);
  });
});
