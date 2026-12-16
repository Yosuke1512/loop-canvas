// 信号線。経路は routeDiagram で計算済みのものを描くだけ。

import { BaseEdge, type EdgeProps } from "@xyflow/react";
import type { Point } from "../../core/model/types";
import { labelPosition } from "../../core/routing/layout";
import { labelToTex } from "../../core/tex/label";
import { renderTex } from "../../render/math";
import { MATH_SIZE, TONE_COLOR, arrowMarkerId, pathData, type Tone } from "../../render/svg";
import type { WireFlowEdge } from "./toFlow";

function WireLabel({ points, label, tone }: { points: Point[]; label: string; tone?: Tone }) {
  const math = renderTex(labelToTex(label), MATH_SIZE.label);
  const p = labelPosition(points, math);
  return (
    <g
      className="lc-wire-label"
      style={tone ? { color: TONE_COLOR[tone] } : undefined}
      transform={`translate(${p.x},${p.y})`}
      dangerouslySetInnerHTML={{ __html: math.svg }}
    />
  );
}

export function WireEdge({ data, interactionWidth }: EdgeProps<WireFlowEdge>) {
  const points = data?.points;
  if (!points || points.length < 2) return null;
  const { tone } = data;
  return (
    <>
      <BaseEdge
        path={pathData(points)}
        markerEnd={data.arrow ? `url(#${arrowMarkerId(tone)})` : undefined}
        style={tone ? { stroke: TONE_COLOR[tone], strokeWidth: 2.5 } : undefined}
        interactionWidth={interactionWidth}
      />
      {data.label && <WireLabel points={points} label={data.label} tone={tone} />}
    </>
  );
}

export const edgeTypes = { wire: WireEdge };
