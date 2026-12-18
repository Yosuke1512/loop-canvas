// 記号の形の伝達関数を、s と文字パラメータの値から数値で求められるようにする（ボード線図用）。
// SymPy は使わず、各ブロックの式を複素数として直接計算する。

import { collectBlockExprs, symbolVariable, variablesOf, type ExprProblem } from "../expr/blocks";
import type { Expr } from "../expr/parse";
import type { Poly } from "../mason/poly";
import type { Diagram } from "../model/types";
import * as C from "./complex";

export type Parameter = { name: string; tex: string };

export type FrequencyModel = {
  // 値を決める必要のある文字パラメータ（s 以外の変数と、式のないブロックの記号）
  parameters: Parameter[];
  // T(s)。values にないパラメータは 1 とみなす
  evaluate: (s: C.Complex, values: ReadonlyMap<string, number>) => C.Complex;
};

const LAPLACE = "s";

function evalExpr(expr: Expr, lookup: (name: string) => C.Complex): C.Complex {
  switch (expr.type) {
    case "num":
      return C.complex(Number(expr.value));
    case "sym":
      return lookup(expr.name);
    case "add":
      return expr.args.map((arg) => evalExpr(arg, lookup)).reduce(C.add);
    case "mul":
      return expr.args.map((arg) => evalExpr(arg, lookup)).reduce(C.mul);
    case "div":
      return C.div(evalExpr(expr.num, lookup), evalExpr(expr.den, lookup));
    case "pow":
      return C.pow(evalExpr(expr.base, lookup), evalExpr(expr.exp, lookup));
    case "neg":
      return C.neg(evalExpr(expr.arg, lookup));
  }
}

const compareNames = (a: Parameter, b: Parameter) => a.name.localeCompare(b.name, "en", { numeric: true });

export function buildFrequencyModel(
  diagram: Diagram,
  numerator: Poly,
  denominator: Poly,
): { model?: FrequencyModel; problems: ExprProblem[] } {
  const { exprs, problems } = collectBlockExprs(diagram);
  if (problems.length > 0) return { problems };

  // 各ブロックの記号の値の求め方。式があれば式を計算し、なければ記号そのものをパラメータにする
  const parameters = new Map<string, string>();
  const blockValues = new Map<string, (lookup: (name: string) => C.Complex) => C.Complex>();
  for (const term of [...numerator, ...denominator]) {
    for (const [symbol] of term.factors) {
      if (blockValues.has(symbol)) continue;
      const expr = exprs.get(symbol);
      if (expr) {
        variablesOf(expr, parameters);
        blockValues.set(symbol, (lookup) => evalExpr(expr, lookup));
      } else {
        const { name, tex } = symbolVariable(symbol);
        parameters.set(name, tex);
        blockValues.set(symbol, (lookup) => lookup(name));
      }
    }
  }
  parameters.delete(LAPLACE);

  const evalPoly = (poly: Poly, lookup: (name: string) => C.Complex) =>
    poly.reduce(
      (sum, term) =>
        C.add(
          sum,
          term.factors.reduce(
            (acc, [symbol, exponent]) => C.mul(acc, C.pow(blockValues.get(symbol)!(lookup), C.complex(exponent))),
            C.complex(term.coef),
          ),
        ),
      C.complex(0),
    );

  return {
    problems,
    model: {
      parameters: [...parameters].map(([name, tex]) => ({ name, tex })).sort(compareNames),
      evaluate: (s, values) => {
        const lookup = (name: string) => (name === LAPLACE ? s : C.complex(values.get(name) ?? 1));
        return C.div(evalPoly(numerator, lookup), evalPoly(denominator, lookup));
      },
    },
  };
}
