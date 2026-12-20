import { describe, expect, it } from "vitest";
import { complex } from "./freq/complex";
import { buildFrequencyModel } from "./freq/model";
import { derive } from "./mason/derive";
import { updateNode } from "./model/edit";
import { sampleDiagram } from "./model/sample";
import type { BlockNode, Diagram } from "./model/types";
import { applySubsystemExpr, subsystemExpr, subsystemTemplate } from "./subsystem";

const block = (patch: Partial<BlockNode> = {}): BlockNode => ({
  id: "g",
  kind: "block",
  symbol: "G",
  flipped: false,
  position: { x: 0, y: 0 },
  ...patch,
});

// 入力 → 式 expr のブロック → 出力 の図で、T(s) の値を求める
function evaluateExpr(expr: string, s: { re: number; im: number }, values: Record<string, number>) {
  const diagram = subsystemTemplate(block({ expr }));
  const result = derive(diagram, "u", { kind: "output", nodeId: "y" }).result!;
  const { model } = buildFrequencyModel(diagram, result.numerator, result.denominator);
  return model!.evaluate(s, new Map(Object.entries(values)));
}

describe("subsystemTemplate", () => {
  it("作った直後の伝達関数は、親のブロックの式・記号と同じ", () => {
    expect(subsystemExpr(subsystemTemplate(block({ expr: "K/(s(s+1))" })))).toEqual({ expr: "K/(s(s+1))" });
    expect(subsystemExpr(subsystemTemplate(block({ symbol: "G_1" })))).toEqual({ expr: "G_1" });
  });
});

describe("applySubsystemExpr", () => {
  it("同じファイルに結び付いたブロックすべてに式を入れる", () => {
    const linked = updateNode(updateNode(sampleDiagram, "g", "block", { ref: "sub.json" }), "h", "block", { ref: "sub.json" });
    const block = (d: Diagram, id: string) => d.nodes.find((n) => n.id === id) as BlockNode;
    const applied = applySubsystemExpr(linked, "sub.json", "1/(s+1)");
    expect(block(applied, "g").expr).toBe("1/(s+1)");
    expect(block(applied, "h").expr).toBe("1/(s+1)");
    expect(applySubsystemExpr(applied, "sub.json", "1/(s+1)")).toBe(applied);
  });

  it("ほかのファイルに結び付いたブロックや、結び付いていないブロックは変えない", () => {
    const linked = updateNode(sampleDiagram, "g", "block", { ref: "sub.json" });
    expect(applySubsystemExpr(linked, "other.json", "1/(s+1)")).toBe(linked);
    expect(applySubsystemExpr(sampleDiagram, "sub.json", "1/(s+1)")).toBe(sampleDiagram);
  });
});

describe("subsystemExpr", () => {
  it("フィードバック系: G/(1+GH) を、式のあるブロックは (式)、ないブロックは変数で書く", () => {
    const sub = updateNode(sampleDiagram, "g", "block", { expr: "K/(s(s+1))" });
    const result = subsystemExpr(sub);
    expect(result).toEqual({ expr: "(K/(s(s+1)))/(1 + (K/(s(s+1)))*H)" });

    // 値を入れて、G/(1+GH) と一致することを確かめる
    const s = complex(0.3, 1.2);
    const [K, H] = [2, 3];
    const g = (() => {
      const ss1 = { re: s.re * (s.re + 1) - s.im * s.im, im: s.im * (2 * s.re + 1) }; // s(s+1)
      const d = ss1.re ** 2 + ss1.im ** 2;
      return { re: (K * ss1.re) / d, im: (-K * ss1.im) / d };
    })();
    const den = { re: 1 + H * g.re, im: H * g.im };
    const dd = den.re ** 2 + den.im ** 2;
    const expected = { re: (g.re * den.re + g.im * den.im) / dd, im: (g.im * den.re - g.re * den.im) / dd };
    const actual = evaluateExpr((result as { expr: string }).expr, s, { K, H });
    expect(actual.re).toBeCloseTo(expected.re, 12);
    expect(actual.im).toBeCloseTo(expected.im, 12);
  });

  it("係数と累乗: 直列の 2 つのブロックと、それを並列に足したもの", () => {
    const series: Diagram = {
      version: 1,
      nodes: [
        { id: "u", kind: "input", label: "U", position: { x: 0, y: 0 } },
        { id: "a", kind: "block", symbol: "A", flipped: false, position: { x: 100, y: 0 } },
        { id: "b", kind: "block", symbol: "A", flipped: false, position: { x: 200, y: 0 } },
        { id: "y", kind: "output", label: "Y", position: { x: 300, y: 0 } },
      ],
      wires: [
        { id: "w1", from: { nodeId: "u", port: "out" }, to: { nodeId: "a", port: "in" } },
        { id: "w2", from: { nodeId: "a", port: "out" }, to: { nodeId: "b", port: "in" } },
        { id: "w3", from: { nodeId: "b", port: "out" }, to: { nodeId: "y", port: "in" } },
      ],
    };
    expect(subsystemExpr(series)).toEqual({ expr: "A^2" });
    // 正帰還（符号 +）: A / (1 - A H)
    const positive = updateNode(sampleDiagram, "s", "sum", {
      inputs: [
        { side: "left", sign: "+" },
        { side: "bottom", sign: "+" },
      ],
    });
    expect(subsystemExpr(positive)).toEqual({ expr: "G/(1 - G*H)" });
  });

  it("使えない図は理由を返す", () => {
    const twoInputs: Diagram = {
      ...sampleDiagram,
      nodes: [...sampleDiagram.nodes, { id: "d", kind: "input", label: "D(s)", position: { x: 0, y: 200 } }],
    };
    expect(subsystemExpr(twoInputs)).toEqual({ error: "入力と出力を 1 つずつ置いてください" });
    expect(subsystemExpr({ ...sampleDiagram, wires: sampleDiagram.wires.filter((w) => w.id !== "w4") })).toHaveProperty("error");
    expect(subsystemExpr(updateNode(sampleDiagram, "g", "block", { symbol: "Gc" }))).toEqual({
      error: "記号 Gc は式の中の変数として書けません。式を付けるか、1 文字（添字付き可）の記号にしてください",
    });
    expect(subsystemExpr(updateNode(sampleDiagram, "h", "block", { expr: "1/(s+" }))).toHaveProperty("error");
  });
});
