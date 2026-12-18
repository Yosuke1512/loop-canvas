// 横軸が対数（角周波数）の折れ線グラフ。ボード線図のゲインと位相に使う。
// マウスを乗せた点の位置（hover）は、上下のグラフで共有する。

import type { PointerEvent } from "react";
import { decadeExponents, formatDecade, niceTicks } from "./scale";

export const PLOT_WIDTH = 600;
const HEIGHT = 150;
const MARGIN = { left: 48, right: 14, top: 10, bottom: 22 };
const INNER_WIDTH = PLOT_WIDTH - MARGIN.left - MARGIN.right;
const INNER_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom;

type Props = {
  title: string;
  w: number[];
  values: number[]; // 求められない点は NaN
  steps: readonly number[]; // 縦軸の目盛りの間隔の候補
  // 縦軸の範囲の上限・下限の幅（これより広いと、上側を優先して切る）
  maxSpan?: number;
  // 基準線（0 dB や -180° など）
  reference?: number;
  hover?: number;
  onHover: (index: number | undefined) => void;
};

export function LogPlot({ title, w, values, steps, maxSpan = Infinity, reference, hover, onHover }: Props) {
  const finite = values.filter(Number.isFinite);
  const dataMax = finite.length ? Math.max(...finite) : 0;
  const dataMin = finite.length ? Math.max(Math.min(...finite), dataMax - maxSpan) : 0;
  const y = niceTicks(dataMin, dataMax, steps);

  const logMin = Math.log10(w[0]);
  const logMax = Math.log10(w[w.length - 1]);
  const xOf = (v: number) => MARGIN.left + ((Math.log10(v) - logMin) / (logMax - logMin)) * INNER_WIDTH;
  const yOf = (v: number) => MARGIN.top + ((y.max - v) / (y.max - y.min)) * INNER_HEIGHT;

  // NaN の点で線を切る
  const path = values
    .map((v, i) => (Number.isFinite(v) ? `${i > 0 && Number.isFinite(values[i - 1]) ? "L" : "M"}${xOf(w[i]).toFixed(1)},${yOf(v).toFixed(1)}` : ""))
    .join("");

  const decades = decadeExponents(w[0], w[w.length - 1]);
  // 2〜9 × 10^k の補助目盛り
  const minor = [decades[0] - 1, ...decades].flatMap((k) =>
    [2, 3, 4, 5, 6, 7, 8, 9].map((m) => m * 10 ** k).filter((v) => v > w[0] && v < w[w.length - 1]),
  );

  const onPointerMove = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    onHover(Math.min(w.length - 1, Math.max(0, Math.round(ratio * (w.length - 1)))));
  };

  const hoverValue = hover !== undefined ? values[hover] : undefined;
  const clipId = `lc-plot-clip-${title}`;

  return (
    <figure className="lc-plot">
      <figcaption>{title}</figcaption>
      <svg width={PLOT_WIDTH} height={HEIGHT} role="img" aria-label={title}>
        <defs>
          <clipPath id={clipId}>
            <rect x={MARGIN.left} y={MARGIN.top} width={INNER_WIDTH} height={INNER_HEIGHT} />
          </clipPath>
        </defs>

        {minor.map((v) => (
          <line key={`m${v}`} className="lc-plot-grid-minor" x1={xOf(v)} x2={xOf(v)} y1={MARGIN.top} y2={MARGIN.top + INNER_HEIGHT} />
        ))}
        {decades.map((k) => (
          <g key={`d${k}`}>
            <line className="lc-plot-grid" x1={xOf(10 ** k)} x2={xOf(10 ** k)} y1={MARGIN.top} y2={MARGIN.top + INNER_HEIGHT} />
            <text className="lc-plot-tick" x={xOf(10 ** k)} y={HEIGHT - 6} textAnchor="middle">
              {formatDecade(k)}
            </text>
          </g>
        ))}
        {y.ticks.map((v) => (
          <g key={`y${v}`}>
            <line className="lc-plot-grid" x1={MARGIN.left} x2={MARGIN.left + INNER_WIDTH} y1={yOf(v)} y2={yOf(v)} />
            <text className="lc-plot-tick" x={MARGIN.left - 6} y={yOf(v) + 4} textAnchor="end">
              {v}
            </text>
          </g>
        ))}
        {reference !== undefined && reference >= y.min && reference <= y.max && (
          <line className="lc-plot-reference" x1={MARGIN.left} x2={MARGIN.left + INNER_WIDTH} y1={yOf(reference)} y2={yOf(reference)} />
        )}

        <path className="lc-plot-line" d={path} clipPath={`url(#${clipId})`} />

        {hover !== undefined && (
          <g className="lc-plot-hover">
            <line x1={xOf(w[hover])} x2={xOf(w[hover])} y1={MARGIN.top} y2={MARGIN.top + INNER_HEIGHT} />
            {hoverValue !== undefined && Number.isFinite(hoverValue) && hoverValue >= y.min && hoverValue <= y.max && (
              <circle cx={xOf(w[hover])} cy={yOf(hoverValue)} r={4} />
            )}
          </g>
        )}

        <rect
          className="lc-plot-hit"
          x={MARGIN.left}
          y={MARGIN.top}
          width={INNER_WIDTH}
          height={INNER_HEIGHT}
          onPointerMove={onPointerMove}
          onPointerLeave={() => onHover(undefined)}
        />
      </svg>
    </figure>
  );
}
