// 1 つの図を編集するペイン（キャンバスと各パネル）。
// ペインを左右に分割したときは、操作対象のペイン（active）だけがヘッダに操作ボタンを出し、ショートカットを受け付ける。
// スマホの画面では、パネルをキャンバスの下に切り替えて出し、応答パネルはペイン全体に重ねる。

import {
  Background,
  ConnectionLineType,
  ControlButton,
  Controls,
  Panel,
  ReactFlow,
  SelectionMode,
  useReactFlow,
} from "@xyflow/react";
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { addNode, updateWire } from "../core/model/edit";
import { createNode } from "../core/model/factory";
import { parseDiagram, serializeDiagram } from "../core/model/serialize";
import type { BlockNode, Diagram, NodeKind, Point } from "../core/model/types";
import { labelToTex } from "../core/tex/label";
import { downloadBlob } from "../io/download";
import { baseName, openFile, readFile, saveFile, saveFileAs, type DiagramFile } from "../io/file";
import { svgToPng } from "../io/png";
import { diagramToSvg } from "../io/svg";
import { PAPER } from "../render/svg";
import { GRID, snapToGrid } from "./flow/grid";
import { nodeTypes } from "./flow/nodes";
import { useFlowBinding, type Highlight } from "./flow/useFlowBinding";
import { edgeTypes } from "./flow/WireEdge";
import { WireEditingContext, type WireEditing } from "./flow/wireEditing";
import { IconClose, IconSelect } from "./icons";
import { Tex } from "./math/Tex";
import { AnalysisPanel } from "./panels/AnalysisPanel";
import { DerivationPanel } from "./panels/DerivationPanel";
import { PropertyPanel } from "./panels/PropertyPanel";
import { Toolbar } from "./panels/Toolbar";
import { useDerivation } from "./state/useDerivation";
import { useDiagramHistory } from "./state/useDiagramHistory";
import { useCompactLayout, useTouch } from "./state/useMediaQuery";
import { useSaveShortcuts } from "./state/useSaveShortcuts";
import { useUndoRedoShortcuts } from "./state/useUndoRedoShortcuts";
import { useUnsavedChangesWarning } from "./state/useUnsavedChangesWarning";

// 外から、このペインを操作するための窓口。
// apply: 図を編集する（子の図を保存したときに、親の図のブロックの式を更新する）。open: 作業フォルダの一覧で選んだファイルを開く
export type EditorHandle = {
  apply: (edit: (diagram: Diagram) => Diagram) => void;
  open: (file: FileSystemFileHandle) => void;
};

type Props = {
  ref?: Ref<EditorHandle>;
  initialDiagram: Diagram;
  initialFile: DiagramFile;
  // 作業フォルダ。あればファイルは一覧から開くので「開く」は出さず、名前を付けて保存のダイアログはここで開く
  folder?: FileSystemDirectoryHandle;
  active: boolean;
  // ヘッダの中の、操作ボタンを置く場所
  toolbarSlot: HTMLElement | null;
  // ペインを分割しているか（していれば、ペインの上にファイル名の帯を出す）
  split: boolean;
  // 子の図のペインなら、親のブロックの記号
  parentSymbol?: string;
  onActivate: () => void;
  // 親の図のペイン: ブロックの中身の図を開く
  onOpenSubsystem?: (block: BlockNode, file: DiagramFile) => void;
  // 親の図のペイン: 別のファイルを開く前の確認（false なら開かない）と、開いた後の知らせ
  confirmReplace?: () => boolean;
  onReplaced?: () => void;
  // 開いている・保存先のファイルが変わったときの知らせ
  onFileChange?: (file: DiagramFile) => void;
  // 子の図のペイン: 保存した図と、未保存の変更の有無の知らせ、ペインを閉じる
  onSaved?: (diagram: Diagram) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onClose?: () => void;
};

const showError = (error: unknown) => alert(error instanceof Error ? error.message : String(error));

// 図全体を表示するときの余白。右上のパネル（幅 312px）に図が隠れないように、右を広く空ける
const FIT_VIEW_OPTIONS = { padding: { top: "40px", bottom: "40px", left: "40px", right: "360px" } } as const;
// スマホの画面では、パネルはキャンバスの下に出すので、四方とも同じ余白にする
const FIT_VIEW_COMPACT = { padding: "24px" } as const;

// スマホの画面で、キャンバスの下に切り替えて出すパネル
type Sheet = "properties" | "derivation";
const SHEETS: { sheet: Sheet; label: string }[] = [
  { sheet: "properties", label: "編集" },
  { sheet: "derivation", label: "伝達関数" },
];

export function Editor({
  ref,
  initialDiagram,
  initialFile,
  folder,
  active,
  toolbarSlot,
  split,
  parentSymbol,
  onActivate,
  onOpenSubsystem,
  confirmReplace,
  onReplaced,
  onFileChange,
  onSaved,
  onDirtyChange,
  onClose,
}: Props) {
  const { diagram, canUndo, canRedo, actions } = useDiagramHistory(initialDiagram);
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const derivationState = useDerivation(diagram);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const { flowProps, selection, select, measured, routes } = useFlowBinding(diagram, actions, highlight);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [connecting, setConnecting] = useState(false);
  const compact = useCompactLayout();
  const touch = useTouch();
  const fitViewOptions = compact ? FIT_VIEW_COMPACT : FIT_VIEW_OPTIONS;
  // スマホの画面で開いているパネル（undefined なら閉じている）
  const [sheet, setSheet] = useState<Sheet>();
  // 指で操作する端末で、1 本指のドラッグを範囲選択に使うか（使わなければ画面を動かす）
  const [selectMode, setSelectMode] = useState(false);
  // 「上書き保存」の保存先（開いたファイルや、名前を付けて保存で選んだファイル）
  const [file, setFile] = useState<DiagramFile>(initialFile);
  useEffect(() => onFileChange?.(file), [file, onFileChange]);
  // 最後に開いた・保存した時点の図。編集は新しい図を作るので、同じ図かどうかで未保存の変更があるかがわかる
  // （元に戻すで保存した時点に戻れば、変更なしに戻る）
  const [savedDiagram, setSavedDiagram] = useState<Diagram>(diagram);
  const dirty = diagram !== savedDiagram;
  useUnsavedChangesWarning(dirty);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const canvasRef = useRef<HTMLDivElement>(null);
  useUndoRedoShortcuts(actions.undo, actions.redo, active);
  // open は今の図・保存先を見るので、描画のたびに作り直す
  useImperativeHandle(ref, () => ({ apply: actions.apply, open: (handle) => void open(handle) }));

  // ペインを分割した・閉じたときや、画面の作りが変わったときは、図全体を表示し直す
  const layout = `${split}:${compact}`;
  const lastLayout = useRef(layout);
  useEffect(() => {
    if (lastLayout.current === layout) return;
    lastLayout.current = layout;
    requestAnimationFrame(() => void fitView(fitViewOptions));
  }, [layout, fitView, fitViewOptions]);

  const linked = parentSymbol !== undefined;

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

  // source がなければ、開くダイアログで選んでもらう
  const open = async (source?: FileSystemFileHandle) => {
    if (linked || (confirmReplace && !confirmReplace())) return;
    if (dirty && !window.confirm(`${file.name} に保存していない変更があります。保存せずに別の図を開きますか？`)) return;
    try {
      const opened = source ? await readFile(source) : await openFile();
      if (!opened) return;
      const loaded = parseDiagram(opened.text);
      actions.apply(() => loaded);
      setFile(opened.file);
      setSavedDiagram(loaded);
      select([]);
      onReplaced?.();
      requestAnimationFrame(() => void fitView(fitViewOptions));
    } catch (error) {
      showError(error);
    }
  };

  // 上書き保存・名前を付けて保存。保存ダイアログを開いている間に編集されても、押した時点の図を保存する
  const saveWith = async (write: typeof saveFile) => {
    const snapshot = diagram;
    try {
      const saved = await write(serializeDiagram(snapshot), file, folder);
      if (!saved) return;
      setFile(saved);
      setSavedDiagram(snapshot);
      onSaved?.(snapshot);
    } catch (error) {
      showError(error);
    }
  };
  const save = () => void saveWith(saveFile);
  const saveAs = () => {
    if (!linked) void saveWith(saveFileAs);
  };
  useSaveShortcuts(save, saveAs, active);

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

  const openSubsystem = (block: BlockNode) => {
    if (onOpenSubsystem) onOpenSubsystem(block, file);
    else if (block.ref) alert(`中身の図のペインからは、さらに中身を開けません。${file.name} を左のペインで開いてから開いてください`);
  };

  const propertyPanel = (
    <PropertyPanel diagram={diagram} selection={selection} actions={actions} onOpenSubsystem={onOpenSubsystem && openSubsystem} />
  );
  const derivationPanel = (
    <DerivationPanel
      diagram={diagram}
      state={derivationState}
      onHighlight={setHighlight}
      analysisOpen={analysisOpen}
      onToggleAnalysis={() => setAnalysisOpen((open) => !open)}
    />
  );
  const analysisPanel = analysisOpen &&
    derivationState.derivation?.result &&
    derivationState.ratio &&
    derivationState.input &&
    derivationState.target && (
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
    );

  return (
    <section className={active ? "lc-pane lc-pane--active" : "lc-pane"} onPointerDownCapture={onActivate}>
      {active &&
        toolbarSlot &&
        createPortal(
          <Toolbar
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={actions.undo}
            onRedo={actions.redo}
            onAdd={add}
            fileName={file.name}
            dirty={dirty}
            linked={linked}
            compact={compact}
            onOpen={folder || linked ? undefined : () => void open()}
            onSave={save}
            onSaveAs={saveAs}
            onExport={(format) => void exportImage(format)}
          />,
          toolbarSlot,
        )}
      {split && (
        <div className="lc-pane-bar">
          {parentSymbol !== undefined && (
            <span className="lc-pane-kind">
              <Tex tex={labelToTex(parentSymbol)} size={13} /> の中身
            </span>
          )}
          <span className="lc-pane-name">{file.name}</span>
          {dirty && <span className="lc-file-dirty" role="img" aria-label="未保存の変更あり" title="保存していない変更があります" />}
          {onClose && (
            <button type="button" className="lc-icon-button lc-pane-close" onClick={onClose} aria-label="中身の図を閉じる" title="閉じる">
              <IconClose />
            </button>
          )}
        </div>
      )}
      <div ref={canvasRef} className={connecting ? "lc-canvas lc-connecting" : "lc-canvas"}>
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
            // 削除のキーは、操作対象のペインだけで受け付ける（両方のペインで選んでいる要素が消えないように）
            deleteKeyCode={active ? ["Backspace", "Delete"] : null}
            // 空いている所の左ドラッグで範囲選択（枠に一部でもかかった要素を選ぶ）。
            // 画面の移動は、スペースキーを押しながらの左ドラッグか、中・右ボタンのドラッグで行う。
            // 指で操作する端末では、1 本指のドラッグで画面を動かし、範囲選択は左下のボタンで切り替える
            // （範囲選択の間は、指のドラッグを画面の移動に取られないよう、移動を止める）
            selectionOnDrag={!touch || selectMode}
            selectionMode={SelectionMode.Partial}
            panOnDrag={touch ? !selectMode : [1, 2]}
            // ダブルクリックはブロックの中身を開くのに使うので、拡大には使わない
            zoomOnDoubleClick={false}
            onNodeDoubleClick={(_, flowNode) => {
              const node = diagram.nodes.find((n) => n.id === flowNode.id);
              if (node?.kind === "block") openSubsystem(node);
            }}
            onPaneContextMenu={(event) => event.preventDefault()}
            onConnectStart={() => setConnecting(true)}
            onConnectEnd={() => setConnecting(false)}
            // つなぐ口を押してから、つなぎたい先の口を押してもつなげる（指で操作する端末向け）
            onClickConnectStart={() => setConnecting(true)}
            onClickConnectEnd={() => setConnecting(false)}
            fitView
            fitViewOptions={fitViewOptions}
          >
            {!compact && (
              <Panel position="top-right" className="lc-side">
                {propertyPanel}
                {derivationPanel}
              </Panel>
            )}
            {!compact && analysisPanel && <Panel position="bottom-center">{analysisPanel}</Panel>}
            <Background gap={2 * GRID} />
            <Controls>
              {touch && (
                <ControlButton
                  className={selectMode ? "lc-control-on" : undefined}
                  onClick={() => setSelectMode((on) => !on)}
                  aria-pressed={selectMode}
                  aria-label="範囲選択"
                  title={selectMode ? "範囲選択をやめる（ドラッグで画面を動かす）" : "範囲選択（ドラッグで囲んで選ぶ）"}
                >
                  <IconSelect />
                </ControlButton>
              )}
            </Controls>
          </ReactFlow>
        </WireEditingContext>
      </div>
      {compact && (
        <div className="lc-sheet">
          {sheet && <div className="lc-sheet-body">{sheet === "properties" ? propertyPanel : derivationPanel}</div>}
          <div className="lc-sheet-tabs" role="group" aria-label="パネル">
            {SHEETS.map(({ sheet: key, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={sheet === key}
                onClick={() => setSheet((open) => (open === key ? undefined : key))}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {compact && analysisPanel && <div className="lc-analysis-overlay">{analysisPanel}</div>}
    </section>
  );
}
