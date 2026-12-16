// 図の状態（唯一の正）と、元に戻す／やり直すの履歴を持つ。

import { useMemo, useReducer } from "react";
import { apply, begin, createHistory, end, redo, undo, type History } from "../../core/history";
import type { Diagram } from "../../core/model/types";

export type DiagramEdit = (diagram: Diagram) => Diagram;

type Action =
  | { type: "apply"; edit: DiagramEdit }
  | { type: "begin" }
  | { type: "end" }
  | { type: "undo" }
  | { type: "redo" };

function reducer(history: History<Diagram>, action: Action): History<Diagram> {
  switch (action.type) {
    case "apply":
      return apply(history, action.edit(history.present));
    case "begin":
      return begin(history);
    case "end":
      return end(history);
    case "undo":
      return undo(history);
    case "redo":
      return redo(history);
  }
}

export type DiagramActions = {
  apply: (edit: DiagramEdit) => void;
  begin: () => void;
  end: () => void;
  undo: () => void;
  redo: () => void;
};

export function useDiagramHistory(initial: Diagram) {
  const [history, dispatch] = useReducer(reducer, initial, createHistory);
  const actions = useMemo<DiagramActions>(
    () => ({
      apply: (edit) => dispatch({ type: "apply", edit }),
      begin: () => dispatch({ type: "begin" }),
      end: () => dispatch({ type: "end" }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
    }),
    [],
  );

  return {
    diagram: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    actions,
  };
}
