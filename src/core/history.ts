// 元に戻す／やり直すの履歴。状態は不変オブジェクトとして扱い、同一参照なら「変化なし」とみなす。

export type History<T> = {
  past: T[];
  present: T;
  future: T[];
  // begin〜end の間だけ設定される。この間の編集は、ここからの 1 回の編集として履歴に積む
  batchBase?: T;
};

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] });

export function apply<T>(history: History<T>, next: T): History<T> {
  if (next === history.present) return history;
  if (history.batchBase !== undefined) return { ...history, present: next };
  return { past: [...history.past, history.present], present: next, future: [] };
}

// ドラッグなど、連続した編集を 1 回分にまとめたいときに begin と end で囲む
export function begin<T>(history: History<T>): History<T> {
  if (history.batchBase !== undefined) return history;
  return { ...history, batchBase: history.present };
}

export function end<T>(history: History<T>): History<T> {
  const { batchBase, ...rest } = history;
  if (batchBase === undefined) return history;
  if (batchBase === history.present) return rest;
  return { past: [...history.past, batchBase], present: history.present, future: [] };
}

export function undo<T>(history: History<T>): History<T> {
  if (history.batchBase !== undefined || history.past.length === 0) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: History<T>): History<T> {
  if (history.batchBase !== undefined || history.future.length === 0) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  };
}
