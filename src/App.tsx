// 画面全体。開いたときは作業フォルダを選ぶ画面を出し、選んだら
// 上端のヘッダ、左の作業フォルダの一覧、図を編集するペインを並べる。
// スマホの画面では、作業フォルダの一覧はヘッダのボタンで開閉する（図に重ねて出す）。
// ブロックのダブルクリックで、そのブロックの中身を設計する子の図を新しいタブに開く。
// 子の図を保存すると、その伝達関数を親の図のブロックの式に反映する。

import { ReactFlowProvider } from "@xyflow/react";
import { useRef, useState } from "react";
import { updateNode } from "./core/model/edit";
import { sampleDiagram } from "./core/model/sample";
import { parseDiagram, serializeDiagram } from "./core/model/serialize";
import type { BlockNode, Diagram } from "./core/model/types";
import { applySubsystemExpr, subsystemExpr, subsystemTemplate } from "./core/subsystem";
import { DEFAULT_FILE_NAME, saveFile, type DiagramFile } from "./io/file";
import { folderOf, openInFolder, subsystemFileName, suggestedSubsystemName } from "./io/folder";
import { ARROW_MARKERS } from "./render/svg";
import { Editor, type EditorHandle } from "./ui/Editor";
import { IconFolder } from "./ui/icons";
import { EditorTabs } from "./ui/panels/EditorTabs";
import { FileTree } from "./ui/panels/FileTree";
import { StartScreen } from "./ui/StartScreen";
import { useCompactLayout } from "./ui/state/useMediaQuery";

type Pane = "main" | "sub";

// 2 つ目のタブに開いている子の図
type SubPane = { key: number; blockId: string; symbol: string; file: DiagramFile; diagram: Diagram };

const showError = (error: unknown) => alert(error instanceof Error ? error.message : String(error));

export function App() {
  // 選んだ作業フォルダ（root がなければ、フォルダを使わずに始めた）
  const [workspace, setWorkspace] = useState<{ root?: FileSystemDirectoryHandle }>();
  if (!workspace) return <StartScreen onStart={(root) => setWorkspace({ root })} />;
  return <Workbench root={workspace.root} />;
}

function Workbench({ root }: { root?: FileSystemDirectoryHandle }) {
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  const [active, setActive] = useState<Pane>("main");
  const [mainFile, setMainFile] = useState<DiagramFile>({ name: DEFAULT_FILE_NAME });
  const [mainDirty, setMainDirty] = useState(false);
  const [sub, setSub] = useState<SubPane>();
  const [subDirty, setSubDirty] = useState(false);
  // 作業フォルダの一覧を読み込み直す合図（保存してファイルが増えたとき）
  const [treeVersion, setTreeVersion] = useState(0);
  const refreshTree = () => setTreeVersion((v) => v + 1);
  const main = useRef<EditorHandle>(null);
  const compact = useCompactLayout();
  // スマホの画面で、作業フォルダの一覧を開いているか
  const [filesOpen, setFilesOpen] = useState(false);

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
      if (!root) {
        throw new Error("ブロックの中身を別の図で設計する機能は、Chrome や Edge などでフォルダを開いたときだけ使えます");
      }
      if (!mainFile.handle) {
        throw new Error("先にこの図を「名前を付けて保存」してください（中身の図は、この図と同じフォルダに保存します）");
      }
      const dir = await folderOf(root, mainFile.handle);
      if (!dir) throw new Error(`${mainFile.name} は作業フォルダ ${root.name} の外にあるため、中身の図を開けません`);
      if (!confirmCloseSub()) return;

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
        refreshTree();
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

  // 一覧で選んだファイルを左端のタブに開く（既にどちらかのタブで開いていれば、そのタブを選ぶだけ）
  const openFromTree = async (handle: FileSystemFileHandle) => {
    setFilesOpen(false);
    if (mainFile.handle && (await mainFile.handle.isSameEntry(handle))) setActive("main");
    else if (sub?.file.handle && (await sub.file.handle.isSameEntry(handle))) setActive("sub");
    else main.current?.open(handle);
  };

  return (
    <div className={compact ? "lc-app lc-app--compact" : "lc-app"}>
      <header className="lc-header">
        {compact && root && (
          <button
            type="button"
            className="lc-icon-button"
            onClick={() => setFilesOpen((open) => !open)}
            aria-expanded={filesOpen}
            aria-label="作業フォルダの一覧"
            title="作業フォルダの一覧"
          >
            <IconFolder />
          </button>
        )}
        <div className="lc-header-slot" ref={setToolbarSlot} />
      </header>
      {/* 矢印の定義だけを置く、見えない SVG（どのタブの信号線も参照する） */}
      <svg className="lc-defs" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${ARROW_MARKERS}</defs>` }} />
      <div className="lc-workspace">
        {compact && filesOpen && <div className="lc-backdrop" onClick={() => setFilesOpen(false)} />}
        {root && (
          <FileTree
            open={!compact || filesOpen}
            root={root}
            selected={active === "sub" ? sub?.file.handle : mainFile.handle}
            version={treeVersion}
            onOpen={(handle) => void openFromTree(handle)}
          />
        )}
        <div className="lc-editor-area">
          {sub && (
            <EditorTabs
              tabs={[
                { id: "main", name: mainFile.name, dirty: mainDirty },
                {
                  id: "sub",
                  name: sub.file.name,
                  dirty: subDirty,
                  parentSymbol: sub.symbol,
                  onClose: () => {
                    if (confirmCloseSub()) closeSub();
                  },
                },
              ]}
              selected={active}
              onSelect={setActive}
            />
          )}
          <div className="lc-panes">
            <ReactFlowProvider>
              <Editor
                ref={main}
                initialDiagram={sampleDiagram}
                initialFile={{ name: DEFAULT_FILE_NAME }}
                folder={root}
                active={active === "main"}
                toolbarSlot={toolbarSlot}
                onOpenSubsystem={(block, file) => void openSubsystem(block, file)}
                confirmReplace={confirmCloseSub}
                onReplaced={closeSub}
                onFileChange={setMainFile}
                onSaved={refreshTree}
                onDirtyChange={setMainDirty}
              />
            </ReactFlowProvider>
            {sub && (
              <ReactFlowProvider key={sub.key}>
                <Editor
                  initialDiagram={sub.diagram}
                  initialFile={sub.file}
                  folder={root}
                  active={active === "sub"}
                  toolbarSlot={toolbarSlot}
                  linked
                  onSaved={onSubSaved}
                  onDirtyChange={setSubDirty}
                />
              </ReactFlowProvider>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
