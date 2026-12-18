import {
  Background,
  ConnectionLineType,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
} from "@xyflow/react";
import { useMemo, useRef, useState } from "react";
import { addNode, updateWire } from "./core/model/edit";
import { createNode } from "./core/model/factory";
import { sampleDiagram } from "./core/model/sample";
import { parseDiagram, serializeDiagram } from "./core/model/serialize";
import type { Diagram, NodeKind, Point } from "./core/model/types";
import { downloadBlob } from "./io/download";
import { DEFAULT_FILE_NAME, baseName, openFile, saveFile, saveFileAs, type DiagramFile } from "./io/file";
import { svgToPng } from "./io/png";
import { diagramToSvg } from "./io/svg";
import { ARROW_MARKERS, PAPER } from "./render/svg";
import { GRID, snapToGrid } from "./ui/flow/grid";
import { nodeTypes } from "./ui/flow/nodes";
import { useFlowBinding, type Highlight } from "./ui/flow/useFlowBinding";
import { edgeTypes } from "./ui/flow/WireEdge";
import { WireEditingContext, type WireEditing } from "./ui/flow/wireEditing";
import { AnalysisPanel } from "./ui/panels/AnalysisPanel";
import { DerivationPanel } from "./ui/panels/DerivationPanel";
import { PropertyPanel } from "./ui/panels/PropertyPanel";
import { Toolbar } from "./ui/panels/Toolbar";
import { useDerivation } from "./ui/state/useDerivation";
import { useDiagramHistory } from "./ui/state/useDiagramHistory";
import { useSaveShortcuts } from "./ui/state/useSaveShortcuts";
import { useUnsavedChangesWarning } from "./ui/state/useUnsavedChangesWarning";
import { useUndoRedoShortcuts } from "./ui/state/useUndoRedoShortcuts";

function Editor() {
  const { diagram, canUndo, canRedo, actions } = useDiagramHistory(sampleDiagram);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const derivationState = useDerivation(diagram);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const { flowProps, selection, select, measured, routes } = useFlowBinding(diagram, actions, highlight);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [connecting, setConnecting] = useState(false);
  // 「上書き保存」の保存先（開いたファイルや、名前を付けて保存で選んだファイル）
  const [file, setFile] = useState<DiagramFile>({ name: DEFAULT_FILE_NAME });
  // 最後に開いた・保存した時点の図。編集は新しい図を作るので、同じ図かどうかで未保存の変更があるかがわかる
  // （元に戻すで保存した時点に戻れば、変更なしに戻る）
  const [savedDiagram, setSavedDiagram] = useState<Diagram>(diagram);
  const dirty = diagram !== savedDiagram;
  useUnsavedChangesWarning(dirty);
  const canvasRef = useRef<HTMLDivElement>(null);
  useUndoRedoShortcuts(actions.undo, actions.redo);

  const wireEditing = useMemo<WireEditing>(
    () => ({
      begin: actions.begin,
      end: actions.end,
      setWaypoints: (wireId, waypoints) => actions.apply((d) => updateWire(d, wireId, { waypoints })),
    }),
    [actions],
  );

  // 表示中の範囲の中央に置く。同じ位置にノードがあれば斜めにずらす
  const add = (kind: NodeKind) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const center = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    let position: Point = snapToGrid(center);
    while (diagram.nodes.some((node) => node.position.x === position.x && node.position.y === position.y)) {
      position = { x: position.x + 2 * GRID, y: position.y + 2 * GRID };
    }
    const node = createNode(diagram, kind, position);
    actions.apply((d) => addNode(d, node));
    select([node.id]);
  };

  const showError = (error: unknown) => alert(error instanceof Error ? error.message : String(error));

  const open = async () => {
    try {
      const opened = await openFile();
      if (!opened) return;
      const loaded = parseDiagram(opened.text);
      actions.apply(() => loaded);
      setFile(opened.file);
      setSavedDiagram(loaded);
      select([]);
      requestAnimationFrame(() => void fitView({ padding: 0.2 }));
    } catch (error) {
      showError(error);
    }
  };

  // 上書き保存・名前を付けて保存。保存ダイアログを開いている間に編集されても、押した時点の図を保存する
  const saveWith = async (write: typeof saveFile) => {
    const snapshot = diagram;
    try {
      const saved = await write(serializeDiagram(snapshot), file);
      if (!saved) return;
      setFile(saved);
      setSavedDiagram(snapshot);
    } catch (error) {
      showError(error);
    }
  };
  const save = () => void saveWith(saveFile);
  const saveAs = () => void saveWith(saveFileAs);
  useSaveShortcuts(save, saveAs);

  // 書き出す画像は、図のファイルと同じ名前にする
  const exportImage = async (format: "svg" | "png") => {
    const name = `${baseName(file.name)}.${format}`;
    if (format === "svg") {
      const image = diagramToSvg(diagram, measured, routes);
      downloadBlob(new Blob([image.svg], { type: "image/svg+xml" }), name);
    } else {
      const image = diagramToSvg(diagram, measured, routes, { background: PAPER });
      downloadBlob(await svgToPng(image), name);
    }
  };

  return (
    <div className="lc-app">
      <header className="lc-header">
        <Toolbar
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={actions.undo}
          onRedo={actions.redo}
          onAdd={add}
          fileName={file.name}
          dirty={dirty}
          onOpen={() => void open()}
          onSave={save}
          onSaveAs={saveAs}
          onExport={(format) => void exportImage(format)}
        />
      </header>
      <div ref={canvasRef} className={connecting ? "lc-canvas lc-connecting" : "lc-canvas"}>
        <svg className="lc-defs" aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${ARROW_MARKERS}</defs>` }} />
        <WireEditingContext value={wireEditing}>
          <ReactFlow
            {...flowProps}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            nodeOrigin={[0.5, 0.5]}
            // 中心のグリッド合わせは useFlowBinding で行う。ここでは矢印キーでの移動幅を GRID にするために有効にしておく
            snapToGrid
            snapGrid={[GRID, GRID]}
            connectionLineType={ConnectionLineType.Step}
            connectionRadius={24}
            deleteKeyCode={["Backspace", "Delete"]}
            // 空いている所の左ドラッグで範囲選択（枠に一部でもかかった要素を選ぶ）。
            // 画面の移動は、スペースキーを押しながらの左ドラッグか、中・右ボタンのドラッグで行う
            selectionOnDrag
            selectionMode={SelectionMode.Partial}
            panOnDrag={[1, 2]}
            onPaneContextMenu={(event) => event.preventDefault()}
            onConnectStart={() => setConnecting(true)}
            onConnectEnd={() => setConnecting(false)}
            fitView
            fitViewOptions={{ padding: 0.2 }}
          >
            <Panel position="top-right" className="lc-side">
              <PropertyPanel diagram={diagram} selection={selection} actions={actions} />
              <DerivationPanel
                diagram={diagram}
                state={derivationState}
                onHighlight={setHighlight}
                analysisOpen={analysisOpen}
                onToggleAnalysis={() => setAnalysisOpen((open) => !open)}
              />
            </Panel>
            {analysisOpen &&
              derivationState.derivation?.result &&
              derivationState.ratio &&
              derivationState.input &&
              derivationState.target && (
                <Panel position="bottom-center">
                  <AnalysisPanel
                    diagram={diagram}
                    numerator={derivationState.derivation.result.numerator}
                    denominator={derivationState.derivation.result.denominator}
                    ratio={derivationState.ratio}
                    inputLabel={derivationState.input.label}
                    outputLabel={derivationState.target.name}
                    actions={actions}
                    onClose={() => setAnalysisOpen(false)}
                  />
                </Panel>
              )}
            <Background gap={2 * GRID} />
            <Controls />
          </ReactFlow>
        </WireEditingContext>
      </div>
    </div>
  );
}

export function App() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  );
}
