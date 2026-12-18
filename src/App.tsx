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
import type { NodeKind, Point } from "./core/model/types";
import { downloadBlob } from "./io/download";
import { DEFAULT_FILE_NAME, baseName, saveFile, saveFileAs, type DiagramFile } from "./io/file";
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
import { useUndoRedoShortcuts } from "./ui/state/useUndoRedoShortcuts";

function Editor() {
  const { diagram, canUndo, canRedo, actions } = useDiagramHistory(sampleDiagram);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const derivationState = useDerivation(diagram);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const { flowProps, selection, select, measured, routes } = useFlowBinding(diagram, actions, highlight);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [connecting, setConnecting] = useState(false);
  // 「保存」の保存先（開いたファイルの名前や、名前を付けて保存で選んだファイル）
  const [file, setFile] = useState<DiagramFile>({ name: DEFAULT_FILE_NAME });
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

  const open = async (source: File) => {
    try {
      const loaded = parseDiagram(await source.text());
      actions.apply(() => loaded);
      setFile({ name: source.name });
      select([]);
      requestAnimationFrame(() => void fitView({ padding: 0.2 }));
    } catch (error) {
      showError(error);
    }
  };

  const save = () => saveFile(serializeDiagram(diagram), file).catch(showError);

  const saveAs = async () => {
    try {
      const saved = await saveFileAs(serializeDiagram(diagram), file);
      if (saved) setFile(saved);
    } catch (error) {
      showError(error);
    }
  };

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
          onOpen={(source) => void open(source)}
          onSave={() => void save()}
          onSaveAs={() => void saveAs()}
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
