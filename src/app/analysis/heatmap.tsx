"use client";

import { hierarchy, treemap, treemapSquarify } from "d3-hierarchy";
import { useMemo, useState } from "react";
import type { HeatmapCell } from "@/lib/portfolio/analytics";
import { fmt, manYen } from "../labels";
import { TipRow, useTooltip } from "./tooltip";

const W = 1000;
const H = 560;
const GAP = 2;

type Metric = "day" | "unrealized";
const METRICS: { key: Metric; label: string; limit: number }[] = [
  { key: "day", label: "前日比", limit: 3 },
  { key: "unrealized", label: "含み損益率", limit: 30 },
];

/** 7段の分かれる色（青＝下落、灰＝ほぼ変わらず、赤＝上昇）。境目は上限の 1/6・1/2 */
function bin(v: number | null, limit: number): { fill: string; ink: string } {
  if (v === null) return { fill: "var(--viz-mid)", ink: "var(--viz-on-weak)" };
  const a = Math.abs(v);
  const step = a < limit / 6 ? 0 : a < limit / 2 ? 1 : a < limit ? 2 : 3;
  if (step === 0) return { fill: "var(--viz-mid)", ink: "var(--viz-on-weak)" };
  const side = v > 0 ? "up" : "down";
  const ink = step === 1 ? "var(--viz-on-weak)" : step === 2 ? "var(--viz-on-mid)" : "var(--viz-on-strong)";
  return { fill: `var(--viz-${side}-${step})`, ink };
}

const sign = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;

/** 保有銘柄のヒートマップ。マスの面積＝評価額、色＝前日比か含み損益率 */
export function Heatmap({ cells }: { cells: HeatmapCell[] }) {
  const [metric, setMetric] = useState<Metric>("day");
  const tip = useTooltip();
  const { limit } = METRICS.find((m) => m.key === metric)!;
  const valueOf = (c: HeatmapCell) => (metric === "day" ? c.dayChangePct : c.unrealizedPct);

  const leaves = useMemo(() => {
    const root = hierarchy<{ children?: HeatmapCell[] } | HeatmapCell>({ children: cells })
      .sum((d) => ("valueJpy" in d ? d.valueJpy : 0))
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    treemap<{ children?: HeatmapCell[] } | HeatmapCell>().tile(treemapSquarify).size([W, H]).paddingInner(GAP)(root);
    return root.leaves() as unknown as { data: HeatmapCell; x0: number; x1: number; y0: number; y1: number }[];
  }, [cells]);

  const total = cells.reduce((s, c) => s + c.valueJpy, 0);

  if (cells.length === 0) {
    return (
      <section>
        <h2 className="text-lg font-semibold">ヒートマップ</h2>
        <p className="mt-2 text-sm text-neutral-500">「価格を更新」で現在値を取ると表示されます。</p>
      </section>
    );
  }

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">ヒートマップ</h2>
        <div role="tablist" className="flex gap-1 rounded-md bg-neutral-100 p-1 text-sm dark:bg-neutral-800">
          {METRICS.map((m) => (
            <button
              key={m.key}
              role="tab"
              aria-selected={metric === m.key}
              onClick={() => setMetric(m.key)}
              className={`rounded px-3 py-1 ${metric === m.key ? "bg-white shadow-sm dark:bg-neutral-950" : "text-neutral-500"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-neutral-500">マスの大きさは評価額、色は{metric === "day" ? "前日比" : "含み損益率"}。</p>
      <Legend limit={limit} />
      <div className="relative mt-3" data-tip-root>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`保有銘柄のヒートマップ（${METRICS.find((m) => m.key === metric)!.label}）`}>
          {leaves.map((l) => {
            const c = l.data;
            const v = valueOf(c);
            const { fill, ink } = bin(v, limit);
            const w = l.x1 - l.x0;
            const h = l.y1 - l.y0;
            const big = w > 90 && h > 46;
            const small = !big && w > 44 && h > 22;
            const cx = l.x0 + w / 2;
            const cy = l.y0 + h / 2;
            return (
              <g
                key={c.key}
                onMouseMove={(e) =>
                  tip.show(e, (
                    <>
                      <div className="mb-1 font-medium">{c.code} {c.name}</div>
                      <TipRow label="評価額" value={`${fmt(c.valueJpy)} 円`} />
                      <TipRow label="割合" value={`${((c.valueJpy / total) * 100).toFixed(1)}%`} />
                      <TipRow label="前日比" value={c.dayChangePct === null ? "—" : sign(c.dayChangePct)} />
                      <TipRow label="含み損益率" value={c.unrealizedPct === null ? "—" : sign(c.unrealizedPct)} />
                    </>
                  ))
                }
                onMouseLeave={tip.hide}
              >
                <rect x={l.x0} y={l.y0} width={w} height={h} rx={4} fill={fill} />
                {big && (
                  <>
                    <text x={cx} y={cy - 6} textAnchor="middle" fontSize={Math.min(20, w / 8)} fontWeight={600} fill={ink}>
                      {truncate(c.name, Math.floor(w / 15))}
                    </text>
                    <text x={cx} y={cy + 16} textAnchor="middle" fontSize={14} fill={ink} className="tabular-nums">
                      {v === null ? "—" : sign(v)}
                    </text>
                  </>
                )}
                {small && (
                  <text x={cx} y={cy + 4} textAnchor="middle" fontSize={12} fill={ink}>
                    {c.code ?? truncate(c.name, 4)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {tip.node}
      </div>
      <p className="mt-2 text-xs text-neutral-500">合計 {manYen(total)}・{cells.length}銘柄</p>
    </section>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s;
}

function Legend({ limit }: { limit: number }) {
  const steps: { label: string; fill: string }[] = [
    { label: `−${limit}%以下`, fill: "var(--viz-down-3)" },
    { label: "", fill: "var(--viz-down-2)" },
    { label: "", fill: "var(--viz-down-1)" },
    { label: "0", fill: "var(--viz-mid)" },
    { label: "", fill: "var(--viz-up-1)" },
    { label: "", fill: "var(--viz-up-2)" },
    { label: `+${limit}%以上`, fill: "var(--viz-up-3)" },
  ];
  return (
    <div className="mt-2 flex items-center gap-2 text-xs text-neutral-500" aria-hidden>
      <span>{steps[0].label}</span>
      <div className="flex gap-0.5">
        {steps.map((s, i) => (
          <span key={i} className="h-3 w-6 rounded-sm" style={{ background: s.fill }} />
        ))}
      </div>
      <span>{steps[6].label}</span>
    </div>
  );
}
