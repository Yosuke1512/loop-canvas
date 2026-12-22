// 画面全体。開いたときは作業フォルダを選ぶ画面を出し、選んだら
// 上端のヘッダ、左の作業フォルダの一覧と変数の表、図を編集するペインを並べる。
// スマホの画面では、作業フォルダの一覧と変数の表はヘッダのボタンで開閉する（図に重ねて出す）。
// ブロックのダブルクリックで、そのブロックの中身を設計する子の図を新しいタブに開く（いくつでも並べて開ける）。
// 子の図のブロックの中身も、同じように開ける（入れ子）。
// 子の図を保存すると、その伝達関数を、開いている図のうち、その図に結び付いたブロックの式に反映する。
// 結び付いた図の間では、同じ名前のパラメータの値を揃える。

import { ReactFlowProvider } from "@xyflow/react";
import { useRef, useState } from "react";
import { setParameters, updateNode } from "./core/model/edit";
import { sampleDiagram } from "./core/model/sample";
import { parseDiagram, serializeDiagram } from "./core/model/serialize";
import type { BlockNode, Diagram } from "./core/model/types";
import { linkedDiagrams, relevantParameters, sharedParameters, type ParameterValues } from "./core/parameters";
import { applySubsystemExpr, subsystemExpr, subsystemTemplate } from "./core/subsystem";
import { DEFAULT_FILE_NAME, saveFile, type DiagramFile } from "./io/file";
import { fileNameInFolder, folderOf, openInFolder, suggestedSubsystemName } from "./io/folder";
import { ARROW_MARKERS } from "./render/svg";
import { Editor, type EditorHandle } from "./ui/Editor";
import { IconFolder } from "./ui/icons";
import { EditorTabs } from "./ui/panels/EditorTabs";
import { FileTree } from "./ui/panels/FileTree";
import { StartScreen } from "./ui/StartScreen";
import { useCompactLayout } from "./ui/state/useMediaQuery";

// 左端のタブ（作業フォルダの一覧や「開く」で開いた図）。2 つ目からは子の図のタブ
const MAIN = "main";

// タブに開いている子の図。同じファイルは 1 つのタブでだけ開く（同じファイルを 2 か所で編集しないように）。
// parent は、この図を中身として開いた図のタブ。saved は、ファイルに保存してある図
type SubTab = { key: string; parent: string; symbol: string; file: { name: string; handle: FileSystemFileHandle }; diagram: Diagram; saved: Diagram };

const showError = (error: unknown) => alert(error instanceof Error ? error.message : String(error));

export function App() {
  // 選んだ作業フォルダ（root がなければ、フォルダを使わずに始めた）
  const [workspace, setWorkspace] = useState<{ root?: FileSystemDirectoryHandle }>();
  if (!workspace) return <StartScreen onStart={(root) => setWorkspace({ root })} />;
  return <Workbench root={workspace.root} />;
}

function Workbench({ root }: { root?: FileSystemDirectoryHandle }) {
  const [toolbarSlot, setToolbarSlot] = useState<HTMLElement | null>(null);
  const [variablesSlot, setVariablesSlot] = useState<HTMLElement | null>(null);
  // 表示しているタブ（MAIN か、子の図のタブの key）
  const [active, setActive] = useState(MAIN);
  const [mainFile, setMainFile] = useState<DiagramFile>({ name: DEFAULT_FILE_NAME });
  const [mainDirty, setMainDirty] = useState(false);
  const [subs, setSubs] = useState<SubTab[]>([]);
  // 未保存の変更がある子の図のタブの key
  const [dirtySubs, setDirtySubs] = useState<ReadonlySet<string>>(new Set());
  const nextKey = useRef(0);
  // 作業フォルダの一覧を読み込み直す合図（保存してファイルが増えたとき）
  const [treeVersion, setTreeVersion] = useState(0);
  const refreshTree = () => setTreeVersion((v) => v + 1);
  // 開いているタブの図を編集するための窓口（タブの key ごと）
  const editors = useRef(new Map<string, EditorHandle>());
  const editorRef = (key: string) => (handle: EditorHandle | null) => {
    if (handle) editors.current.set(key, handle);
    else editors.current.delete(key);
  };
  const compact = useCompactLayout();
  // スマホの画面で、作業フォルダの一覧と変数の表を開いているか
  const [filesOpen, setFilesOpen] = useState(false);

  const setSubDirty = (key: string, dirty: boolean) =>
    setDirtySubs((prev) => {
      if (prev.has(key) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(key);
      else next.delete(key);
      return next;
    });

  const confirmDiscard = (names: string[]) =>
    names.length === 0 || window.confirm(`${names.join("、")} に保存していない変更があります。保存せずに閉じますか？`);

  // 左端のタブに別の図を開く前に、子の図のタブをすべて閉じてよいか確かめる
  const confirmCloseSubs = () => confirmDiscard(subs.filter((sub) => dirtySubs.has(sub.key)).map((sub) => sub.file.name));

  const closeSubs = () => {
    setSubs([]);
    setDirtySubs(new Set());
    setActive(MAIN);
  };

  // 子の図のタブを 1 つ閉じる。表示していたタブなら、その左のタブを表示する
  const closeSub = (sub: SubTab) => {
    if (!confirmDiscard(dirtySubs.has(sub.key) ? [sub.file.name] : [])) return;
    const index = subs.indexOf(sub);
    setSubs(subs.filter((s) => s !== sub));
    setSubDirty(sub.key, false);
    if (active === sub.key) setActive(index > 0 ? subs[index - 1].key : MAIN);
  };

  // key のタブの図と、それを中身として開いた図をたどったファイル名（左端のタブの図まで）。
  // これらを中身にすると、中身が自分自身を含むことになる
  const lineage = (key: string) => {
    const names = [mainFile.name];
    let current: string | undefined = key;
    while (current !== MAIN) {
      const sub = subs.find((s) => s.key === current);
      if (!sub) break;
      names.push(sub.file.name);
      current = sub.parent;
    }
    return names;
  };

  // パラメータの値を、key のタブの図と、それに結び付いた図（親・子、その先も）に入れる。
  // 値を変えた図自身（except）には入れない（入れると、その図の履歴の値まで書き換わり、元に戻せなくなる）
  const shareParameters = (key: string, values: ParameterValues, except?: string) => {
    const names = new Map([[MAIN, mainFile.name], ...subs.map((sub) => [sub.key, sub.file.name] as const)]);
    const tabs = [...editors.current].map(([k, editor]) => ({ key: k, name: names.get(k) ?? "", diagram: editor.diagram }));
    for (const k of linkedDiagrams(tabs, key)) {
      if (k === except) continue;
      const editor = editors.current.get(k);
      editor?.syncParameters(relevantParameters(editor.diagram, values));
    }
  };

  // opener のタブの図の、ブロックの中身の図を開く
  const openSubsystem = async (block: BlockNode, file: DiagramFile, opener: string) => {
    try {
      // 結び付いた図を既にタブで開いていれば、そのタブを表示するだけ
      const tab = block.ref && subs.find((sub) => sub.file.name === block.ref);
      if (tab) {
        setActive(tab.key);
        return;
      }
      if (!root) {
        throw new Error("ブロックの中身を別の図で設計する機能は、Chrome や Edge などでフォルダを開いたときだけ使えます");
      }
      if (!file.handle) {
        throw new Error("先にこの図を「名前を付けて保存」してください（中身の図は、この図と同じフォルダに保存します）");
      }
      const dir = await folderOf(root, file.handle);
      if (!dir) throw new Error(`${file.name} は作業フォルダ ${root.name} の外にあるため、中身の図を開けません`);

      let name = block.ref;
      if (!name) {
        const text = window.prompt(
          `ブロック ${block.symbol} の中身を設計する図のファイル名\n（${file.name} と同じフォルダに作ります。同じ名前のファイルがあれば、それを開きます）`,
          suggestedSubsystemName(block.symbol),
        );
        if (text === null) return;
        name = fileNameInFolder(text);
        if (!name) throw new Error("ファイル名には / や \\ を使わず、. で始めないでください（同じフォルダのファイルだけを扱います）");
      }
      if (name === file.name) throw new Error("この図自身は中身に使えません");
      if (lineage(opener).includes(name)) {
        throw new Error(`${name} はこの図を中身に含む図なので、この図の中身には使えません（中身が自分自身を含むことになります）`);
      }

      const opened = await openInFolder(dir, name);
      const openerEditor = editors.current.get(opener);
      if (!openerEditor) return;
      let diagram: Diagram;
      if (opened.created) {
        // 新しい子の図は、このブロックと同じ伝達関数から始める
        diagram = subsystemTemplate(block);
        diagram = setParameters(diagram, sharedParameters(openerEditor.diagram, diagram));
        await saveFile(serializeDiagram(diagram), { name, handle: opened.handle });
        refreshTree();
      } else {
        diagram = parseDiagram(opened.text);
      }

      // ブロックを子の図に結び付け、既にあった子の図なら、その伝達関数を式に反映する
      const result = opened.created ? undefined : subsystemExpr(diagram);
      const ref = name;
      const link = (d: Diagram) => {
        const linked = updateNode(d, block.id, "block", { ref });
        return result && "expr" in result ? applySubsystemExpr(linked, ref, result.expr) : linked;
      };
      // 同じファイルを別のブロックの中身として開いていれば、そのタブを使う
      const existing = subs.find((sub) => sub.file.name === ref);
      const child = (existing && editors.current.get(existing.key)?.diagram) ?? diagram;
      // パラメータの値を揃える（親の値を優先し、親で未設定なら子の値）
      const values = sharedParameters(link(openerEditor.diagram), child);
      openerEditor.apply(link);
      openerEditor.syncParameters(values);
      shareParameters(opener, values);
      if (existing) {
        shareParameters(existing.key, values);
        setActive(existing.key);
      } else {
        const key = `sub${nextKey.current++}`;
        const file = { name: ref, handle: opened.handle };
        setSubs((list) => [
          ...list,
          { key, parent: opener, symbol: block.symbol, file, diagram: setParameters(diagram, values), saved: diagram },
        ]);
        setActive(key);
      }
      if (result && "error" in result) alert(`${name} の伝達関数を、ブロック ${block.symbol} の式にできません: ${result.error}`);
    } catch (error) {
      showError(error);
    }
  };

  // 子の図を保存したら、その伝達関数を、開いている図のうち、その図に結び付いたブロックの式にする
  // （反映した図は未保存になる。保存すると、さらにその親の図に反映する）
  const onSubSaved = (sub: SubTab, diagram: Diagram) => {
    const result = subsystemExpr(diagram);
    if ("error" in result) {
      alert(`${sub.file.name} は保存しましたが、結び付いたブロックの式には反映していません: ${result.error}`);
      return;
    }
    for (const [key, editor] of editors.current) {
      if (key === sub.key || !editor.diagram.nodes.some((n) => n.kind === "block" && n.ref === sub.file.name)) continue;
      const apply = (d: Diagram) => applySubsystemExpr(d, sub.file.name, result.expr);
      // 式に新しく出てきたパラメータの値も揃える
      const values = sharedParameters(apply(editor.diagram), diagram);
      editor.apply(apply);
      editor.syncParameters(values);
      shareParameters(sub.key, values);
    }
  };

  // handle のファイルを開いているタブの key（どのタブでも開いていなければ undefined）
  const tabOf = async (handle: FileSystemFileHandle) => {
    if (mainFile.handle && (await mainFile.handle.isSameEntry(handle))) return MAIN;
    for (const sub of subs) {
      if (await sub.file.handle.isSameEntry(handle)) return sub.key;
    }
    return undefined;
  };

  // 一覧で選んだファイルを左端のタブに開く（既にどれかのタブで開いていれば、そのタブを選ぶだけ）
  const openFromTree = async (handle: FileSystemFileHandle) => {
    setFilesOpen(false);
    const key = await tabOf(handle);
    if (key) setActive(key);
    else editors.current.get(MAIN)?.open(handle);
  };

  const activeSub = subs.find((sub) => sub.key === active);

  return (
    <div className={compact ? "lc-app lc-app--compact" : "lc-app"}>
      <header className="lc-header">
        {compact && (
          <button
            type="button"
            className="lc-icon-button"
            onClick={() => setFilesOpen((open) => !open)}
            aria-expanded={filesOpen}
            aria-label={root ? "作業フォルダの一覧と変数" : "変数"}
            title={root ? "作業フォルダの一覧と変数" : "変数"}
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
        <aside className="lc-sidebar" aria-label="作業フォルダと変数" hidden={compact && !filesOpen}>
          {root && (
            <FileTree
              root={root}
              selected={activeSub ? activeSub.file.handle : mainFile.handle}
              version={treeVersion}
              onOpen={(handle) => void openFromTree(handle)}
              isOpen={async (handle) => (await tabOf(handle)) !== undefined}
            />
          )}
          <div className="lc-variables-slot" ref={setVariablesSlot} />
        </aside>
        <div className="lc-editor-area">
          {subs.length > 0 && (
            <EditorTabs
              tabs={[
                { id: MAIN, name: mainFile.name, dirty: mainDirty },
                ...subs.map((sub) => ({
                  id: sub.key,
                  name: sub.file.name,
                  dirty: dirtySubs.has(sub.key),
                  parentSymbol: sub.symbol,
                  onClose: () => closeSub(sub),
                })),
              ]}
              selected={active}
              onSelect={setActive}
            />
          )}
          <div className="lc-panes">
            <ReactFlowProvider>
              <Editor
                ref={editorRef(MAIN)}
                initialDiagram={sampleDiagram}
                initialFile={{ name: DEFAULT_FILE_NAME }}
                folder={root}
                active={active === MAIN}
                toolbarSlot={toolbarSlot}
                variablesSlot={variablesSlot}
                onOpenSubsystem={(block, file) => void openSubsystem(block, file, MAIN)}
                confirmReplace={confirmCloseSubs}
                onReplaced={closeSubs}
                onFileChange={setMainFile}
                onSaved={refreshTree}
                onDirtyChange={setMainDirty}
                onParametersChange={(values) => shareParameters(MAIN, values, MAIN)}
              />
            </ReactFlowProvider>
            {subs.map((sub) => (
              <ReactFlowProvider key={sub.key}>
                <Editor
                  ref={editorRef(sub.key)}
                  initialDiagram={sub.diagram}
                  initialSaved={sub.saved}
                  initialFile={sub.file}
                  folder={root}
                  active={active === sub.key}
                  toolbarSlot={toolbarSlot}
                  variablesSlot={variablesSlot}
                  linked
                  onOpenSubsystem={(block, file) => void openSubsystem(block, file, sub.key)}
                  onSaved={(diagram) => onSubSaved(sub, diagram)}
                  onDirtyChange={(dirty) => setSubDirty(sub.key, dirty)}
                  onParametersChange={(values) => shareParameters(sub.key, values, sub.key)}
                />
              </ReactFlowProvider>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
