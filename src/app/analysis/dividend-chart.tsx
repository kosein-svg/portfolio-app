"use client";

import { useState } from "react";
import { dividendsByMonth, dividendsByYear } from "@/lib/portfolio/analytics";
import type { Dividend } from "@/lib/importers/types";
import { fmt, manYen } from "../labels";
import { TipRow, useTooltip } from "./tooltip";

const W = 1000;
const H = 240;
const PAD = { left: 64, right: 16, top: 16, bottom: 28 };

/** 配当の推移。年ごとの合計の棒と、選んだ年の月別の棒（同じ1色・1つの軸） */
export function DividendChart({ dividends }: { dividends: Dividend[] }) {
  const months = dividendsByMonth(dividends);
  const years = dividendsByYear(months);
  const [selected, setSelected] = useState<number | null>(null);
  const year = selected ?? years.at(-1)?.year ?? null;

  if (years.length === 0) {
    return (
      <section>
        <h2 className="text-lg font-semibold">配当の推移</h2>
        <p className="mt-2 text-sm text-neutral-500">配当金のCSVを取り込むと表示されます。</p>
      </section>
    );
  }

  const monthly = Array.from({ length: 12 }, (_, i) => ({
    label: `${i + 1}月`,
    value: months.find((m) => m.year === year && m.month === i + 1)?.netJpy ?? 0,
  }));
  const yearTotal = monthly.reduce((s, m) => s + m.value, 0);

  return (
    <section className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold">配当の推移</h2>
        <p className="mt-1 text-sm text-neutral-500">受取額（税引後・円）。信用の配当落調整金は含みません。棒を押すとその年の月別を表示します。</p>
        <Bars
          title="年別"
          data={years.map((y) => ({ label: `${y.year}`, value: y.netJpy, active: y.year === year, onClick: () => setSelected(y.year) }))}
        />
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <h3 className="font-semibold">{year}年の月別</h3>
          <span className="text-sm tabular-nums text-neutral-500">年間 {fmt(yearTotal)} 円</span>
        </div>
        <Bars title={`${year}年の月別`} data={monthly.map((m) => ({ ...m, active: true }))} />
      </div>
    </section>
  );
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function Bars({
  title,
  data,
}: {
  title: string;
  data: { label: string; value: number; active: boolean; onClick?: () => void }[];
}) {
  const tip = useTooltip();
  const max = niceMax(Math.max(...data.map((d) => d.value)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / data.length;
  const barW = Math.min(48, slot * 0.6);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const ticks = [0, max / 2, max];

  return (
    <div className="relative mt-3" data-tip-root>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`配当の推移（${title}）`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fill="var(--viz-text-2)" className="tabular-nums">
              {manYen(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = PAD.left + slot * i + (slot - barW) / 2;
          const h = Math.max(0, y(0) - y(d.value));
          return (
            <g
              key={d.label}
              onClick={d.onClick}
              className={d.onClick ? "cursor-pointer" : undefined}
              onMouseMove={(e) => tip.show(e, <TipRow label={d.label} value={`${fmt(d.value)} 円`} />)}
              onMouseLeave={tip.hide}
            >
              {/* 当たり判定は棒より広く取る */}
              <rect x={PAD.left + slot * i} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${y(0)} V${y(d.value) + Math.min(4, h)} q0,-4 4,-4 H${x + barW - 4} q4,0 4,4 V${y(0)} Z`}
                  fill="var(--viz-series-1)"
                  opacity={d.active ? 1 : 0.35}
                />
              )}
              <text x={x + barW / 2} y={H - 8} textAnchor="middle" fontSize={12} fill="var(--viz-text-2)">
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
}
