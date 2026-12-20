// キャンバスの上の、開いている図のタブ（ブロックの中身の図を開いたときに出す）。
// タブを押すとその図を表示し、ヘッダの操作ボタンとショートカットもその図に対して働く。
// 帯に収まらないタブは、帯を左右に送って出す（ホイールでも送れる。選んだタブは見えるところまで送る）。

import { useEffect, useRef } from "react";
import { labelToTex } from "../../core/tex/label";
import { IconClose, IconFile } from "../icons";
import { Tex } from "../math/Tex";

export type EditorTab<Id extends string> = {
  id: Id;
  name: string;
  dirty: boolean;
  // ブロックの中身の図なら、そのブロックの記号
  parentSymbol?: string;
  // 閉じられるタブなら、閉じる操作
  onClose?: () => void;
};

type Props<Id extends string> = {
  tabs: EditorTab<Id>[];
  selected: Id;
  onSelect: (id: Id) => void;
};

export function EditorTabs<Id extends string>({ tabs, selected, onSelect }: Props<Id>) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bar.current?.querySelector(".lc-editor-tab--selected")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected, tabs.length]);

  return (
    <div
      ref={bar}
      className="lc-tabbar"
      role="group"
      aria-label="開いている図"
      onWheel={(event) => {
        if (event.deltaX === 0) event.currentTarget.scrollLeft += event.deltaY;
      }}
    >
      {tabs.map(({ id, name, dirty, parentSymbol, onClose }) => (
        <div key={id} className={id === selected ? "lc-editor-tab lc-editor-tab--selected" : "lc-editor-tab"}>
          <button
            type="button"
            className="lc-editor-tab-select"
            onClick={() => onSelect(id)}
            aria-current={id === selected ? "true" : undefined}
            title={parentSymbol === undefined ? name : `${name}（ブロック ${parentSymbol} の中身）`}
          >
            <IconFile />
            <span className="lc-editor-tab-name">{name}</span>
            {parentSymbol !== undefined && (
              <span className="lc-editor-tab-kind">
                <Tex tex={labelToTex(parentSymbol)} size={12} /> の中身
              </span>
            )}
            {dirty && <span className="lc-file-dirty" role="img" aria-label="未保存の変更あり" />}
          </button>
          {onClose && (
            <button type="button" className="lc-icon-button lc-editor-tab-close" onClick={onClose} aria-label={`${name} を閉じる`} title="閉じる">
              <IconClose />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
