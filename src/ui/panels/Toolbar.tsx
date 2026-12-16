import { useRef } from "react";
import type { NodeKind } from "../../core/model/types";

const PALETTE: { kind: NodeKind; label: string }[] = [
  { kind: "input", label: "入力" },
  { kind: "output", label: "出力" },
  { kind: "block", label: "ブロック" },
  { kind: "sum", label: "加え合わせ点" },
  { kind: "branch", label: "引き出し点" },
];

type Props = {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAdd: (kind: NodeKind) => void;
  onOpen: (file: File) => void;
  onSave: () => void;
  onExport: (format: "svg" | "png") => void;
};

export function Toolbar({ canUndo, canRedo, onUndo, onRedo, onAdd, onOpen, onSave, onExport }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <div className="lc-toolbar">
      <div className="lc-toolbar-row">
        <button type="button" onClick={onUndo} disabled={!canUndo} title="元に戻す (Ctrl+Z)">
          元に戻す
        </button>
        <button type="button" onClick={onRedo} disabled={!canRedo} title="やり直す (Ctrl+Shift+Z)">
          やり直す
        </button>
        <span className="lc-toolbar-separator" />
        <button type="button" onClick={() => fileInput.current?.click()}>
          開く
        </button>
        <button type="button" onClick={onSave}>
          保存
        </button>
        <span className="lc-toolbar-separator" />
        <button type="button" onClick={() => onExport("svg")} title="SVG で書き出す">
          SVG
        </button>
        <button type="button" onClick={() => onExport("png")} title="PNG で書き出す">
          PNG
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) onOpen(file);
          }}
        />
      </div>
      <div className="lc-toolbar-row">
        {PALETTE.map(({ kind, label }) => (
          <button key={kind} type="button" onClick={() => onAdd(kind)} title={`${label}を追加`}>
            ＋{label}
          </button>
        ))}
      </div>
    </div>
  );
}
