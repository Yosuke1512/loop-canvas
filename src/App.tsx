// 画面全体: 上端のヘッダと、図を編集するペイン。
// ブロックのダブルクリックで、そのブロックの中身を設計する子の図を右のペインに開く。
// 子の図を保存すると、その伝達関数を親の図のブロックの式に反映する。

import { ReactFlowProvider } from "@xyflow/react";
import { useRef, useState } from "react";
import { updateNode } from "./core/model/edit";
import { sampleDiagram } from "./core/model/sample";
import { parseDiagram, serializeDiagram } from "./core/model/serialize";
import type { BlockNode, Diagram } from "./core/model/types";
import { applySubsystemExpr, subsystemExpr, subsystemTemplate } from "./core/subsystem";
import { DEFAULT_FILE_NAME, saveFile, type DiagramFile } from "./io/file";
import { canUseFolders, isFolderOf, openInFolder, pickFolderOf, subsystemFileName, suggestedSubsystemName } from "./io/folder";
import { ARROW_MARKERS } from "./render/svg";
import { Editor, type EditorHandle } from "./ui/Editor";

type Pane = "main" | "sub";

// 右のペインに開いている子の図
type SubPane = { key: number; blockId: string; symbol: string; file: DiagramFile; diagram: Diagram };

const showError = (error: unknown) => alert(error instanceof Error ? error.message : String(error));

export function App() {
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState<Pane>("main");
  const [sub, setSub] = useState<SubPane>();
  const [subDirty, setSubDirty] = useState(false);
  // 親の図があるフォルダ（子の図のファイルを開くのに使う。一度選んでもらえば、以後は聞かない）
  const folder = useRef<FileSystemDirectoryHandle>(undefined);
  const main = useRef<EditorHandle>(null);

  const confirmCloseSub = () =>
    !sub || !subDirty || window.confirm(`${sub.file.name} に保存していない変更があります。保存せずに閉じますか？`);

  const closeSub = () => {
    setSub(undefined);
    setSubDirty(false);
    setActive("main");
  };

  const openSubsystem = async (block: BlockNode, mainFile: DiagramFile) => {
    try {
      if (sub?.blockId === block.id) {
        setActive("sub");
        return;
      }
      if (!canUseFolders()) {
        throw new Error("ブロックの中身を別の図で設計する機能は、Chrome や Edge など、ファイルを直接扱えるブラウザでのみ使えます");
      }
      if (!mainFile.handle) {
        throw new Error("先にこの図を「名前を付けて保存」してください（中身の図は、この図と同じフォルダに保存します）");
      }
      if (!confirmCloseSub()) return;

      let dir = folder.current;
      if (!dir || !(await isFolderOf(dir, mainFile.handle))) {
        dir = await pickFolderOf(mainFile.handle);
        if (!dir) return;
        folder.current = dir;
      }

      let name = block.ref;
      if (!name) {
        const text = window.prompt(
          `ブロック ${block.symbol} の中身を設計する図のファイル名\n（${mainFile.name} と同じフォルダに作ります。同じ名前のファイルがあれば、それを開きます）`,
          suggestedSubsystemName(block.symbol),
        );
        if (text === null) return;
        name = subsystemFileName(text);
        if (!name) throw new Error("ファイル名には / や \\ を使わず、. で始めないでください（同じフォルダのファイルだけを扱います）");
        if (name === mainFile.name) throw new Error("この図自身は中身に使えません");
      }

      const opened = await openInFolder(dir, name);
      let diagram: Diagram;
      if (opened.created) {
        // 新しい子の図は、このブロックと同じ伝達関数から始める
        diagram = subsystemTemplate(block);
        await saveFile(serializeDiagram(diagram), { name, handle: opened.handle });
      } else {
        diagram = parseDiagram(opened.text);
      }

      // ブロックを子の図に結び付け、既にあった子の図なら、その伝達関数を式に反映する
      const result = opened.created ? undefined : subsystemExpr(diagram);
      const ref = name;
      main.current?.apply((d) => {
        const linked = updateNode(d, block.id, "block", { ref });
        return result && "expr" in result ? applySubsystemExpr(linked, block.id, ref, result.expr) : linked;
      });
      setSub({ key: Date.now(), blockId: block.id, symbol: block.symbol, file: { name, handle: opened.handle }, diagram });
      setSubDirty(false);
      setActive("sub");
      if (result && "error" in result) alert(`${name} の伝達関数を、ブロック ${block.symbol} の式にできません: ${result.error}`);
    } catch (error) {
      showError(error);
    }
  };

  // 子の図を保存したら、その伝達関数を親の図のブロックの式にする
  const onSubSaved = (diagram: Diagram) => {
    if (!sub) return;
    const result = subsystemExpr(diagram);
    if ("error" in result) {
      alert(`${sub.file.name} は保存しましたが、ブロック ${sub.symbol} の式には反映していません: ${result.error}`);
      return;
    }
    main.current?.apply((d) => applySubsystemExpr(d, sub.blockId, sub.file.name, result.expr));
  };

  return (
    <div className="lc-app">
      <header className="lc-header" ref={setToolbarSlot} />
      {/* 矢印の定義だけを置く、見えない SVG（両方のペインの信号線が参照する） */}
      <svg className="lc-defs" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${ARROW_MARKERS}</defs>` }} />
      <div className="lc-workspace">
        <ReactFlowProvider>
          <Editor
            ref={main}
            initialDiagram={sampleDiagram}
            initialFile={{ name: DEFAULT_FILE_NAME }}
            active={active === "main"}
            toolbarSlot={toolbarSlot}
            split={sub !== undefined}
            onActivate={() => setActive("main")}
            onOpenSubsystem={(block, file) => void openSubsystem(block, file)}
            confirmReplace={confirmCloseSub}
            onReplaced={closeSub}
          />
        </ReactFlowProvider>
        {sub && (
          <ReactFlowProvider key={sub.key}>
            <Editor
              initialDiagram={sub.diagram}
              initialFile={sub.file}
              active={active === "sub"}
              toolbarSlot={toolbarSlot}
              split
              parentSymbol={sub.symbol}
              onActivate={() => setActive("sub")}
              onSaved={onSubSaved}
              onDirtyChange={setSubDirty}
              onClose={() => {
                if (confirmCloseSub()) closeSub();
              }}
            />
          </ReactFlowProvider>
        )}
      </div>
    </div>
  );
}
