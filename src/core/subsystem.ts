// ブロックの中身を別の図（サブシステム）で設計する。
// 親の図のブロックは、子の図のファイル名（ref）と、子の図の伝達関数を書き出した式（expr）を持つ。
// 式を親の図に持たせておくので、親の図だけで導出・展開・ボード線図を計算できる。

import { collectBlockExprs } from "./expr/blocks";
import { asIdentifier } from "./expr/parse";
import { derive } from "./mason/derive";
import { updateNode } from "./model/edit";
import type { Poly } from "./mason/poly";
import type { BlockNode, Diagram } from "./model/types";

// 新しく作る子の図: 入力 → ブロック → 出力。ブロックには親のブロックの記号と式をそのまま入れ、
// 作った直後の伝達関数が親のブロックと同じになるようにする
export function subsystemTemplate(block: BlockNode): Diagram {
  return {
    version: 1,
    nodes: [
      { id: "u", kind: "input", label: "U(s)", position: { x: 0, y: 0 } },
      {
        id: "g",
        kind: "block",
        symbol: block.symbol,
        ...(block.expr ? { expr: block.expr } : {}),
        flipped: false,
        position: { x: 160, y: 0 },
      },
      { id: "y", kind: "output", label: "Y(s)", position: { x: 320, y: 0 } },
    ],
    wires: [
      { id: "w1", from: { nodeId: "u", port: "out" }, to: { nodeId: "g", port: "in" } },
      { id: "w2", from: { nodeId: "g", port: "out" }, to: { nodeId: "y", port: "in" } },
    ],
  };
}

// 子の図の伝達関数の式を、親の図のブロックに反映する。ブロックが消されたか、別の図に結び付け直されていれば何もしない
export function applySubsystemExpr(diagram: Diagram, blockId: string, ref: string, expr: string): Diagram {
  const node = diagram.nodes.find((n) => n.id === blockId);
  if (node?.kind !== "block" || node.ref !== ref) return diagram;
  return updateNode(diagram, blockId, "block", { expr });
}

export type SubsystemExpr = { expr: string } | { error: string };

// 子の図の 入力 → 出力 の伝達関数を、親のブロックの式として書き出す。
// 各ブロックは式があれば (式) に、なければ記号を変数として書く。
// 子の図の変数と記号は、親の図の同じ名前のものと同じものとして扱う
export function subsystemExpr(diagram: Diagram): SubsystemExpr {
  const inputs = diagram.nodes.filter((node) => node.kind === "input");
  const outputs = diagram.nodes.filter((node) => node.kind === "output");
  if (inputs.length !== 1 || outputs.length !== 1) return { error: "入力と出力を 1 つずつ置いてください" };

  const derivation = derive(diagram, inputs[0].id, { kind: "output", nodeId: outputs[0].id });
  if (!derivation.result) return { error: derivation.error ?? "伝達関数を求められません" };
  const { problems } = collectBlockExprs(diagram);
  if (problems.length > 0) return { error: `ブロック ${problems[0].symbol} の${problems[0].message}` };

  const texts = new Map<string, string>();
  for (const node of diagram.nodes) {
    if (node.kind === "block" && node.expr?.trim()) texts.set(node.symbol, node.expr.trim());
  }
  const unnamed = new Set<string>();
  const atom = (symbol: string) => {
    const text = texts.get(symbol);
    if (text) return `(${text})`;
    const name = asIdentifier(symbol);
    if (!name) unnamed.add(symbol);
    return name ?? symbol;
  };

  const term = (coef: number, factors: readonly (readonly [string, number])[]) => {
    const body = factors.map(([symbol, e]) => (e === 1 ? atom(symbol) : `${atom(symbol)}^${e}`)).join("*");
    const c = Math.abs(coef);
    return body === "" ? String(c) : c === 1 ? body : `${c}*${body}`;
  };
  const poly = (p: Poly) =>
    p.length === 0
      ? "0"
      : p.map((t, i) => `${i === 0 ? (t.coef < 0 ? "-" : "") : t.coef < 0 ? " - " : " + "}${term(t.coef, t.factors)}`).join("");

  // 記号 1 つだけの多項式は、括弧で囲まなくても割り算の分子・分母になる
  const isAtom = (p: Poly) => p.length === 1 && p[0].coef === 1 && p[0].factors.length === 1 && p[0].factors[0][1] === 1;
  const operand = (p: Poly) => (isAtom(p) ? poly(p) : `(${poly(p)})`);

  const { numerator, denominator } = derivation.result;
  const isOne = denominator.length === 1 && denominator[0].coef === 1 && denominator[0].factors.length === 0;
  const expr = isOne ? poly(numerator) : `${operand(numerator)}/${operand(denominator)}`;
  if (unnamed.size > 0) {
    return {
      error: `記号 ${[...unnamed].join(", ")} は式の中の変数として書けません。式を付けるか、1 文字（添字付き可）の記号にしてください`,
    };
  }
  // ブロックを 1 つ通るだけの図なら、そのブロックの式を括弧なしでそのまま使う
  if (isOne && isAtom(numerator)) {
    const text = texts.get(numerator[0].factors[0][0]);
    if (text) return { expr: text };
  }
  return { expr };
}
