// 親の図と子の図（ブロックの中身）で、同じ名前の文字パラメータの値を揃える。
// 子の図の変数と記号は、親の図の同じ名前のものと同じものとして扱う（subsystem.ts と同じ約束）。

import { symbolVariable, variablesOf } from "./expr/blocks";
import { parseExpr } from "./expr/parse";
import { LAPLACE } from "./freq/model";
import { parameterOf } from "./model/edit";
import type { Diagram } from "./model/types";

export type ParameterValues = Record<string, number>;

// 図の中の式と、式のないブロックの記号に出てくるパラメータの名前。読めない式は飛ばす
export function usedParameters(diagram: Diagram): Set<string> {
  const names = new Set<string>();
  for (const node of diagram.nodes) {
    if (node.kind !== "block") continue;
    const text = node.expr?.trim();
    if (!text) {
      names.add(symbolVariable(node.symbol).name);
      continue;
    }
    try {
      for (const name of variablesOf(parseExpr(text)).keys()) names.add(name);
    } catch {
      // 入力途中などで読めない式
    }
  }
  names.delete(LAPLACE);
  return names;
}

// 親と子の両方で使うパラメータの、揃えるべき値。親の値を優先し、親で未設定なら子の値にする
export function sharedParameters(parent: Diagram, child: Diagram): ParameterValues {
  const inParent = usedParameters(parent);
  const values: ParameterValues = {};
  for (const name of usedParameters(child)) {
    const value = parent.parameters?.[name] ?? child.parameters?.[name];
    if (inParent.has(name) && value !== undefined) values[name] = value;
  }
  return values;
}

// before から after で変わった値（未設定は初期値とみなす）
export function changedParameters(before: Diagram, after: Diagram): ParameterValues {
  const names = new Set([...Object.keys(before.parameters ?? {}), ...Object.keys(after.parameters ?? {})]);
  return Object.fromEntries(
    [...names].filter((name) => parameterOf(before, name) !== parameterOf(after, name)).map((name) => [name, parameterOf(after, name)]),
  );
}

// values のうち、この図に関わるもの（使っているか、値を持っているもの）
export function relevantParameters(diagram: Diagram, values: ParameterValues): ParameterValues {
  const used = usedParameters(diagram);
  return Object.fromEntries(
    Object.entries(values).filter(([name]) => used.has(name) || diagram.parameters?.[name] !== undefined),
  );
}

// key の図と、ブロックの結び付き（ref）でつながっている図の key（key 自身を含む）
export function linkedDiagrams(tabs: readonly { key: string; name: string; diagram: Diagram }[], key: string): Set<string> {
  const refers = (a: Diagram, name: string) => a.nodes.some((node) => node.kind === "block" && node.ref === name);
  const found = new Set([key]);
  // Set は、たどっている間に足した要素も続けてたどる
  for (const current of found) {
    const tab = tabs.find((t) => t.key === current);
    if (!tab) continue;
    for (const other of tabs) {
      if (refers(tab.diagram, other.name) || refers(other.diagram, tab.name)) found.add(other.key);
    }
  }
  return found;
}
