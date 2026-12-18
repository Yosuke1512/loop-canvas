// 選んでいる伝達関数のボード線図。文字パラメータの値と、角周波数の範囲を指定して描く。
// パラメータの値は図（Diagram.parameters）に持ち、図と一緒に保存し、元に戻す／やり直すの対象にする。

import { useMemo, useRef, useState } from "react";
import { POINTS_PER_DECADE, bode } from "../../core/freq/bode";
import { complex } from "../../core/freq/complex";
import { buildFrequencyModel } from "../../core/freq/model";
import type { Poly } from "../../core/mason/poly";
import { setParameter } from "../../core/model/edit";
import { DEFAULT_PARAMETER_VALUE, type Diagram } from "../../core/model/types";
import type { DiagramActions } from "../state/useDiagramHistory";
import { LogPlot } from "../charts/LogPlot";
import {
  DB_STEPS,
  DEG_STEPS,
  LOG_SLIDER,
  formatNumber,
  fromSliderPosition,
  toSliderPosition,
} from "../charts/scale";
import { MathLabel } from "../math/MathLabel";
import { Tex } from "../math/Tex";

// 角周波数の範囲（10 のべき乗の指数）の選択肢
const DECADES = Array.from({ length: 12 }, (_, i) => i - 5);
// ゲインの縦軸に出す幅の上限（ゼロ点の近くで -300 dB のように落ち込んでも、全体が潰れないように）
const MAX_DB_SPAN = 160;

const decadeLabel = (k: number) => (k < 0 ? (10 ** k).toFixed(-k) : String(10 ** k));

const isNumber = (text: string) => text.trim() !== "" && Number.isFinite(Number(text));

type Props = {
  diagram: Diagram;
  numerator: Poly;
  denominator: Poly;
  ratio: string; // 例: \frac{Y(s)}{R(s)}
  actions: DiagramActions;
  onClose: () => void;
};

export function BodePanel({ diagram, numerator, denominator, ratio, actions, onClose }: Props) {
  const { model, problems } = useMemo(
    () => buildFrequencyModel(diagram, numerator, denominator),
    [diagram, numerator, denominator],
  );
  // 入力欄で入力中の文字列。確定（フォーカスが外れる・Enter）までは図に書き込まず、グラフだけに反映する
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Esc で取り消したときは、続くフォーカスの外れで確定しない
  const cancelled = useRef<string | undefined>(undefined);
  const [range, setRange] = useState({ min: -2, max: 3 });
  const [hover, setHover] = useState<number>();

  const parameters = model?.parameters ?? [];
  const saved = (name: string) => diagram.parameters?.[name] ?? DEFAULT_PARAMETER_VALUE;
  // 入力中の文字列が数値として読めればそれを、読めなければ保存済みの値を使う
  const values = new Map(
    parameters.map((p) => {
      const draft = drafts[p.name];
      return [p.name, draft !== undefined && isNumber(draft) ? Number(draft) : saved(p.name)];
    }),
  );
  const invalid = parameters.filter((p) => drafts[p.name] !== undefined && !isNumber(drafts[p.name]));
  const valuesKey = JSON.stringify([...values]);

  const data = useMemo(
    () => (model ? bode((w) => model.evaluate(complex(0, w), values), 10 ** range.min, 10 ** range.max) : undefined),
    // values は valuesKey から決まる
    [model, valuesKey, range],
  );

  const setDraft = (name: string, text: string | undefined) =>
    setDrafts((prev) => {
      const next = { ...prev };
      if (text === undefined) delete next[name];
      else next[name] = text;
      return next;
    });

  const commit = (name: string) => {
    const text = drafts[name];
    setDraft(name, undefined);
    if (text !== undefined && isNumber(text)) actions.apply((d) => setParameter(d, name, Number(text)));
  };

  // スライドバーのドラッグ 1 回分を、1 回の編集として履歴に積む
  const batchUntilPointerUp = () => {
    actions.begin();
    const end = () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      actions.end();
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const setRangeMin = (min: number) => setRange((r) => ({ min, max: Math.max(r.max, min + 1) }));
  const setRangeMax = (max: number) => setRange((r) => ({ min: Math.min(r.min, max - 1), max }));

  // 数値の表: 1/4 decade ごと
  const tableRows = data ? data.w.map((_, i) => i).filter((i) => i % (POINTS_PER_DECADE / 4) === 0) : [];

  return (
    <div className="lc-panel lc-bode">
      <div className="lc-bode-header">
        <h2 className="lc-panel-title">
          ボード線図 <Tex tex={ratio} size={14} />
        </h2>
        <button type="button" onClick={onClose} aria-label="ボード線図を閉じる">
          ×
        </button>
      </div>

      {problems.map((problem, i) => (
        <p key={i} className="lc-error">
          ブロック <MathLabel text={problem.symbol} size={14} /> の{problem.message}
        </p>
      ))}

      {model && parameters.length > 0 && (
        <div className="lc-bode-params">
          {parameters.map((p) => (
            <div key={p.name} className="lc-bode-param">
              <label className="lc-bode-param-value">
                <Tex tex={p.tex} size={15} />
                <span>=</span>
                <input
                  inputMode="decimal"
                  value={drafts[p.name] ?? String(saved(p.name))}
                  aria-invalid={invalid.includes(p)}
                  onChange={(event) => setDraft(p.name, event.currentTarget.value)}
                  onBlur={() => {
                    if (cancelled.current === p.name) {
                      cancelled.current = undefined;
                      return;
                    }
                    commit(p.name);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key === "Escape") {
                      cancelled.current = p.name;
                      setDraft(p.name, undefined);
                      event.currentTarget.blur();
                    }
                  }}
                />
              </label>
              <input
                type="range"
                min={LOG_SLIDER.min}
                max={LOG_SLIDER.max}
                step={LOG_SLIDER.step}
                value={toSliderPosition(values.get(p.name) ?? DEFAULT_PARAMETER_VALUE)}
                aria-label={`${p.name} のスライドバー`}
                title="0.001〜1000（対数目盛り）"
                onPointerDown={batchUntilPointerUp}
                onChange={(event) => {
                  const value = Number(fromSliderPosition(Number(event.currentTarget.value)));
                  setDraft(p.name, undefined);
                  actions.apply((d) => setParameter(d, p.name, value));
                }}
              />
            </div>
          ))}
          <p className="lc-hint lc-bode-slider-hint">
            値は図と一緒に保存されます。スライドバーは 0.001〜1000 の対数目盛り。0 や負の値は数値で入力してください
          </p>
        </div>
      )}

      {model && (
        <div className="lc-bode-controls">
          <label className="lc-bode-range">
            <span>ω</span>
            <select value={range.min} onChange={(event) => setRangeMin(Number(event.currentTarget.value))}>
              {DECADES.slice(0, -1).map((k) => (
                <option key={k} value={k}>
                  {decadeLabel(k)}
                </option>
              ))}
            </select>
            <span>〜</span>
            <select value={range.max} onChange={(event) => setRangeMax(Number(event.currentTarget.value))}>
              {DECADES.slice(1).map((k) => (
                <option key={k} value={k}>
                  {decadeLabel(k)}
                </option>
              ))}
            </select>
            <span>rad/s</span>
          </label>
        </div>
      )}
      {invalid.length > 0 && <p className="lc-error">パラメータには数値を入れてください</p>}

      {data && (
        <>
          <p className="lc-bode-readout">
            {hover === undefined
              ? "グラフにマウスを乗せると、その周波数での値を表示します"
              : `ω = ${formatNumber(data.w[hover])} rad/s　ゲイン ${
                  Number.isFinite(data.magnitudeDb[hover]) ? `${data.magnitudeDb[hover].toFixed(2)} dB` : "—"
                }　位相 ${Number.isFinite(data.phaseDeg[hover]) ? `${data.phaseDeg[hover].toFixed(1)}°` : "—"}`}
          </p>
          <LogPlot
            title="ゲイン [dB]"
            w={data.w}
            values={data.magnitudeDb}
            steps={DB_STEPS}
            maxSpan={MAX_DB_SPAN}
            reference={0}
            hover={hover}
            onHover={setHover}
          />
          <LogPlot
            title="位相 [deg]"
            w={data.w}
            values={data.phaseDeg}
            steps={DEG_STEPS}
            reference={-180}
            hover={hover}
            onHover={setHover}
          />
          <p className="lc-hint lc-bode-axis">角周波数 ω [rad/s]（対数目盛り）</p>

          <details className="lc-bode-table">
            <summary>数値の表</summary>
            <table>
              <thead>
                <tr>
                  <th>ω [rad/s]</th>
                  <th>ゲイン [dB]</th>
                  <th>位相 [deg]</th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((i) => (
                  <tr key={i}>
                    <td>{formatNumber(data.w[i])}</td>
                    <td>{Number.isFinite(data.magnitudeDb[i]) ? data.magnitudeDb[i].toFixed(2) : "—"}</td>
                    <td>{Number.isFinite(data.phaseDeg[i]) ? data.phaseDeg[i].toFixed(1) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </div>
  );
}
