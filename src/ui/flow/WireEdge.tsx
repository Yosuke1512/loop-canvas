// 信号線。経路は routeDiagram で計算済みのものを描くだけ。

import { BaseEdge, type EdgeProps } from "@xyflow/react";
import type { Point } from "../../core/model/types";
import { labelPosition } from "../../core/routing/layout";
import { labelToTex } from "../../core/tex/label";
import { renderTex } from "../../render/math";
import { ARROW_MARKER_ID, MATH_SIZE, pathData } from "../../render/svg";
import type { WireFlowEdge } from "./toFlow";

function WireLabel({ points, label }: { points: Point[]; label: string }) {
  const math = renderTex(labelToTex(label), MATH_SIZE.label);
  const p = labelPosition(points, math);
  return (
    <g
      className="lc-wire-label"
      transform={`translate(${p.x},${p.y})`}
      dangerouslySetInnerHTML={{ __html: math.svg }}
    />
  );
}

export function WireEdge({ data, interactionWidth }: EdgeProps<WireFlowEdge>) {
  const points = data?.points;
  if (!points || points.length < 2) return null;
  return (
    <>
      <BaseEdge
        path={pathData(points)}
        markerEnd={data.arrow ? `url(#${ARROW_MARKER_ID})` : undefined}
        interactionWidth={interactionWidth}
      />
      {data.label && <WireLabel points={points} label={data.label} />}
    </>
  );
}

export const edgeTypes = { wire: WireEdge };
