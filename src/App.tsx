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
import { svgToPng } from "./io/png";
import { diagramToSvg } from "./io/svg";
import { ARROW_MARKERS, PAPER } from "./render/svg";
import { GRID, snapToGrid } from "./ui/flow/grid";
import { nodeTypes } from "./ui/flow/nodes";
import { useFlowBinding, type Highlight } from "./ui/flow/useFlowBinding";
import { edgeTypes } from "./ui/flow/WireEdge";
import { WireEditingContext, type WireEditing } from "./ui/flow/wireEditing";
import { DerivationPanel } from "./ui/panels/DerivationPanel";
import { PropertyPanel } from "./ui/panels/PropertyPanel";
import { Toolbar } from "./ui/panels/Toolbar";
import { useDiagramHistory } from "./ui/state/useDiagramHistory";
import { useUndoRedoShortcuts } from "./ui/state/useUndoRedoShortcuts";

function Editor() {
  const { diagram, canUndo, canRedo, actions } = useDiagramHistory(sampleDiagram);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const { flowProps, selection, select, measured, routes } = useFlowBinding(diagram, actions, highlight);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [connecting, setConnecting] = useState(false);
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

  const open = async (file: File) => {
    try {
      const loaded = parseDiagram(await file.text());
      actions.apply(() => loaded);
      select([]);
      requestAnimationFrame(() => void fitView({ padding: 0.2 }));
    } catch (error) {
      alert(error instanceof Error ? error.message : String(error));
    }
  };

  const save = () => downloadBlob(new Blob([serializeDiagram(diagram)], { type: "application/json" }), "diagram.json");

  const exportImage = async (format: "svg" | "png") => {
    if (format === "svg") {
      const image = diagramToSvg(diagram, measured, routes);
      downloadBlob(new Blob([image.svg], { type: "image/svg+xml" }), "diagram.svg");
    } else {
      const image = diagramToSvg(diagram, measured, routes, { background: PAPER });
      downloadBlob(await svgToPng(image), "diagram.png");
    }
  };

  return (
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
          <Panel position="top-left">
            <Toolbar
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={actions.undo}
              onRedo={actions.redo}
              onAdd={add}
              onOpen={(file) => void open(file)}
              onSave={save}
              onExport={(format) => void exportImage(format)}
            />
          </Panel>
          <Panel position="top-right" className="lc-side">
            <PropertyPanel diagram={diagram} selection={selection} actions={actions} />
            <DerivationPanel diagram={diagram} onHighlight={setHighlight} />
          </Panel>
          <Background gap={2 * GRID} />
          <Controls />
        </ReactFlow>
      </WireEditingContext>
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
