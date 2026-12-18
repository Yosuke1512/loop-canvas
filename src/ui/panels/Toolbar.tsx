// 画面上端のヘッダに並べる操作（ファイル、編集、要素の追加、画像の書き出し）。

import { useRef, type ComponentType } from "react";
import type { NodeKind } from "../../core/model/types";
import {
  IconBlock,
  IconBranch,
  IconImage,
  IconInput,
  IconOpen,
  IconOutput,
  IconRedo,
  IconSave,
  IconSaveAs,
  IconSum,
  IconUndo,
  LogoMark,
} from "../icons";

const PALETTE: { kind: NodeKind; label: string; icon: ComponentType }[] = [
  { kind: "input", label: "入力", icon: IconInput },
  { kind: "output", label: "出力", icon: IconOutput },
  { kind: "block", label: "ブロック", icon: IconBlock },
  { kind: "sum", label: "加え合わせ点", icon: IconSum },
  { kind: "branch", label: "引き出し点", icon: IconBranch },
];

type Props = {
  canUndo: boolean;
  canRedo: boolean;
  // 「保存」の保存先のファイル名
  fileName: string;
  onUndo: () => void;
  onRedo: () => void;
  onAdd: (kind: NodeKind) => void;
  onOpen: (file: File) => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExport: (format: "svg" | "png") => void;
};

export function Toolbar({
  canUndo,
  canRedo,
  fileName,
  onUndo,
  onRedo,
  onAdd,
  onOpen,
  onSave,
  onSaveAs,
  onExport,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <div className="lc-toolbar">
      <div className="lc-toolbar-title">
        <LogoMark />
        <span className="lc-app-name">loop-canvas</span>
        <span className="lc-file-name" title="「保存」の保存先">
          {fileName}
        </span>
      </div>

      <div className="lc-toolbar-group" role="group" aria-label="ファイル">
        <button type="button" onClick={() => fileInput.current?.click()}>
          <IconOpen />
          開く
        </button>
        <button type="button" onClick={onSave} title={`${fileName} に保存`}>
          <IconSave />
          保存
        </button>
        <button type="button" onClick={onSaveAs}>
          <IconSaveAs />
          名前を付けて保存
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

      <div className="lc-toolbar-group" role="group" aria-label="編集">
        <button
          type="button"
          className="lc-icon-button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="元に戻す"
          title="元に戻す (Ctrl+Z)"
        >
          <IconUndo />
        </button>
        <button
          type="button"
          className="lc-icon-button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="やり直す"
          title="やり直す (Ctrl+Shift+Z)"
        >
          <IconRedo />
        </button>
      </div>

      <div className="lc-toolbar-group" role="group" aria-label="要素の追加">
        <span className="lc-toolbar-label">追加</span>
        {PALETTE.map(({ kind, label, icon: KindIcon }) => (
          <button key={kind} type="button" onClick={() => onAdd(kind)} title={`${label}を追加`}>
            <KindIcon />
            {label}
          </button>
        ))}
      </div>

      <div className="lc-toolbar-group" role="group" aria-label="画像の書き出し">
        <span className="lc-toolbar-label">書き出し</span>
        <button type="button" onClick={() => onExport("svg")} title="SVG で書き出す">
          <IconImage />
          SVG
        </button>
        <button type="button" onClick={() => onExport("png")} title="PNG で書き出す">
          <IconImage />
          PNG
        </button>
      </div>
    </div>
  );
}
