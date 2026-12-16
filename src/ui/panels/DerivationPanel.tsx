// 伝達関数の導出結果と途中経過。項目にマウスを乗せると、図の対応する部分を強調表示する。

import { useMemo, useState } from "react";
import { derive, type SignalRef } from "../../core/mason/derive";
import type { Diagram, InputNode } from "../../core/model/types";
import type { Elements } from "../../core/sfg/build";
import { labelToTex } from "../../core/tex/label";
import { fractionTex, polyToTex } from "../../core/tex/poly";
import type { Tone } from "../../render/svg";
import type { Highlight } from "../flow/useFlowBinding";
import { MathLabel } from "../math/MathLabel";
import { Tex } from "../math/Tex";

const RESULT_SIZE = 17;
const DETAIL_SIZE = 14;

type Target = { key: string; name: string; caption: string; ref: SignalRef };

// 出力に選べる信号: 出力端子と、ラベル付きの信号線
function targetsOf(diagram: Diagram): Target[] {
  return [
    ...diagram.nodes.flatMap((node) =>
      node.kind === "output"
        ? [{ key: `output:${node.id}`, name: node.label, caption: node.label, ref: { kind: "output", nodeId: node.id } as const }]
        : [],
    ),
    ...diagram.wires.flatMap((wire) =>
      wire.label
        ? [{ key: `wire:${wire.id}`, name: wire.label, caption: `${wire.label}（信号線）`, ref: { kind: "wire", wireId: wire.id } as const }]
        : [],
    ),
  ];
}

export function DerivationPanel({
  diagram,
  onHighlight,
}: {
  diagram: Diagram;
  onHighlight: (highlight: Highlight | null) => void;
}) {
  const inputs = diagram.nodes.filter((node): node is InputNode => node.kind === "input");
  const targets = targetsOf(diagram);
  const [inputId, setInputId] = useState<string>();
  const [targetKey, setTargetKey] = useState<string>();
  const input = inputs.find((node) => node.id === inputId) ?? inputs[0];
  const target = targets.find((t) => t.key === targetKey) ?? targets[0];

  const derivation = useMemo(
    () => (input && target ? derive(diagram, input.id, target.ref) : undefined),
    // target は diagram と key から決まるので、key だけを見る
    [diagram, input?.id, target?.key],
  );

  const hover = (elements: Elements, tone: Tone) => ({
    onMouseEnter: () => onHighlight({ elements, tone }),
    onMouseLeave: () => onHighlight(null),
  });

  if (!input || !target || !derivation) {
    return (
      <div className="lc-panel">
        <h2 className="lc-panel-title">伝達関数</h2>
        <p className="lc-hint">入力端子と出力端子を置くと、ここに伝達関数を表示します</p>
      </div>
    );
  }

  const { result, error, issues } = derivation;
  const ratio = `\\frac{${labelToTex(target.name)}}{${labelToTex(input.label)}}`;

  return (
    <div className="lc-panel">
      <h2 className="lc-panel-title">伝達関数</h2>
      <div className="lc-derive-select">
        <label className="lc-field">
          <span>入力</span>
          <select value={input.id} onChange={(event) => setInputId(event.currentTarget.value)}>
            {inputs.map((node) => (
              <option key={node.id} value={node.id}>
                {node.label}
              </option>
            ))}
          </select>
        </label>
        <label className="lc-field">
          <span>出力</span>
          <select value={target.key} onChange={(event) => setTargetKey(event.currentTarget.value)}>
            {targets.map((t) => (
              <option key={t.key} value={t.key}>
                {t.caption}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="lc-error">{error}</p>}

      {result && (
        <>
          <div className="lc-derive-result">
            <Tex tex={`\\displaystyle ${ratio} = ${fractionTex(result.numerator, result.denominator)}`} size={RESULT_SIZE} />
          </div>
          {result.paths.length === 0 && <p className="lc-hint">入力から出力への経路がありません</p>}

          <details className="lc-derive-details" open>
            <summary>途中経過</summary>

            <div className="lc-field-label">前向き経路</div>
            {result.paths.length === 0 && <p className="lc-hint">なし</p>}
            {result.paths.map((path, i) => (
              <div key={i} className="lc-derive-item" {...hover(path.elements, "path")}>
                <Tex
                  tex={`P_{${i + 1}} = ${polyToTex(path.gain)},\\quad \\Delta_{${i + 1}} = ${polyToTex(path.cofactor)}`}
                  size={DETAIL_SIZE}
                />
              </div>
            ))}

            <div className="lc-field-label">ループ</div>
            {result.loops.length === 0 && <p className="lc-hint">なし</p>}
            {result.loops.map((loop, i) => (
              <div key={i} className="lc-derive-item" {...hover(loop.elements, "path")}>
                <Tex tex={`L_{${i + 1}} = ${polyToTex(loop.gain)}`} size={DETAIL_SIZE} />
              </div>
            ))}

            {result.nonTouching.length > 0 && (
              <>
                <div className="lc-field-label">互いに接しないループの組</div>
                {result.nonTouching.map((combo, i) => (
                  <div key={i} className="lc-derive-item" {...hover(combo.elements, "path")}>
                    <Tex tex={combo.loops.map((l) => `L_{${l + 1}}`).join(" ")} size={DETAIL_SIZE} />
                  </div>
                ))}
              </>
            )}

            <div className="lc-field-label">グラフ行列式</div>
            <div className="lc-derive-item">
              <Tex tex={`\\Delta = ${polyToTex(result.denominator)}`} size={DETAIL_SIZE} />
            </div>
          </details>
        </>
      )}

      {issues.length > 0 && (
        <div className="lc-derive-issues">
          <div className="lc-field-label">図の注意点</div>
          {issues.map((issue, i) => (
            <div key={i} className="lc-derive-item lc-issue" {...hover(issue.elements, "error")}>
              {issue.subject}
              {issue.label && (
                <>
                  {" "}
                  <MathLabel text={issue.label} size={DETAIL_SIZE} />{" "}
                </>
              )}
              {issue.message}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
