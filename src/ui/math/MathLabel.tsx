import { useMemo } from "react";
import { labelToTex } from "../../core/tex/label";
import { renderTex } from "../../render/math";

// 記号やラベルの文字列を、数式として表示する
export function MathLabel({ text, size }: { text: string; size: number }) {
  const math = useMemo(() => renderTex(labelToTex(text), size), [text, size]);
  return (
    <span
      className="lc-math"
      style={{ width: math.width, height: math.height }}
      dangerouslySetInnerHTML={{ __html: math.svg }}
    />
  );
}
