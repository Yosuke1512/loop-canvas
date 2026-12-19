// 画面左のサイドバー: 作業フォルダの中のフォルダと図のファイル（.json）の一覧。ファイルを押すと左のペインに開く。
// フォルダの中身は、そのフォルダを開いたときと、一覧を読み込み直すとき（version が変わったとき）に読む。

import { useEffect, useState } from "react";
import { listFolder, type FolderEntry } from "../../io/folder";
import { IconChevron, IconFile, IconFolder, IconRefresh } from "../icons";

type Props = {
  // 出しているか（スマホの画面では、ヘッダのボタンで開閉する。閉じても開いたフォルダは覚えておく）
  open: boolean;
  root: FileSystemDirectoryHandle;
  // 操作対象のペインで開いているファイル（一覧で強調する）
  selected?: FileSystemFileHandle;
  // 変わると、開いているフォルダの中身を読み込み直す（保存してファイルが増えたときなど）
  version: number;
  onOpen: (file: FileSystemFileHandle) => void;
};

// 一覧の 1 段ごとの字下げ
const INDENT = 14;

type Shared = { selectedPath?: string; version: number; onOpen: (file: FileSystemFileHandle) => void };

export function FileTree({ open, root, selected, version, onOpen }: Props) {
  const [reloads, setReloads] = useState(0);
  // 作業フォルダからの、強調するファイルのパス（例: models/motor.json）
  const [selectedPath, setSelectedPath] = useState<string>();
  useEffect(() => {
    let current = true;
    if (!selected) setSelectedPath(undefined);
    else void root.resolve(selected).then((path) => current && setSelectedPath(path?.join("/")));
    return () => {
      current = false;
    };
  }, [root, selected]);

  return (
    <aside className="lc-sidebar" aria-label="作業フォルダ" hidden={!open}>
      <div className="lc-sidebar-header">
        <IconFolder />
        <span className="lc-sidebar-title" title={root.name}>
          {root.name}
        </span>
        <button
          type="button"
          className="lc-icon-button"
          onClick={() => setReloads((n) => n + 1)}
          aria-label="一覧を読み込み直す"
          title="一覧を読み込み直す"
        >
          <IconRefresh />
        </button>
      </div>
      <div className="lc-tree">
        <FolderContents
          dir={root}
          path=""
          depth={0}
          shared={{ selectedPath, version: version + reloads, onOpen }}
        />
      </div>
    </aside>
  );
}

function FolderContents({ dir, path, depth, shared }: { dir: FileSystemDirectoryHandle; path: string; depth: number; shared: Shared }) {
  const [entries, setEntries] = useState<FolderEntry[] | { error: string }>();
  useEffect(() => {
    let current = true;
    listFolder(dir).then(
      (list) => current && setEntries(list),
      (error: unknown) => current && setEntries({ error: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      current = false;
    };
  }, [dir, shared.version]);

  if (!entries) return null;
  if ("error" in entries) return depth === 0 ? <p className="lc-tree-note">フォルダを読めません: {entries.error}</p> : null;
  if (entries.length === 0) {
    return depth === 0 ? (
      <p className="lc-tree-note">図のファイル（.json）がありません。「名前を付けて保存」でこのフォルダに保存すると、ここに出ます</p>
    ) : null;
  }
  return (
    <ul className="lc-tree-list">
      {entries.map((entry) => {
        const entryPath = path ? `${path}/${entry.name}` : entry.name;
        return entry.kind === "directory" ? (
          <FolderItem key={`d:${entry.name}`} entry={entry} path={entryPath} depth={depth} shared={shared} />
        ) : (
          <li key={`f:${entry.name}`}>
            <button
              type="button"
              className="lc-tree-item"
              style={{ paddingLeft: 8 + depth * INDENT }}
              aria-current={shared.selectedPath === entryPath ? "true" : undefined}
              onClick={() => shared.onOpen(entry.handle)}
              title={entryPath}
            >
              <span className="lc-tree-twisty" />
              <IconFile />
              <span className="lc-tree-name">{entry.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function FolderItem({
  entry,
  path,
  depth,
  shared,
}: {
  entry: Extract<FolderEntry, { kind: "directory" }>;
  path: string;
  depth: number;
  shared: Shared;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        className="lc-tree-item"
        style={{ paddingLeft: 8 + depth * INDENT }}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={path}
      >
        <span className="lc-tree-twisty">
          <IconChevron />
        </span>
        <IconFolder />
        <span className="lc-tree-name">{entry.name}</span>
      </button>
      {open && <FolderContents dir={entry.handle} path={path} depth={depth + 1} shared={shared} />}
    </li>
  );
}
