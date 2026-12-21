// 画面左のサイドバー: 作業フォルダの中のフォルダと図のファイル（.json）の一覧。ファイルを押すと左端のタブに開く。
// 行の右端の「…」から、フォルダには新しい図・新しいフォルダを作る・貼り付ける、ファイルにはコピー・切り取り・名前の変更・削除をする
// （作業フォルダのすぐ下への操作は、一覧の上の「…」から）。コピーしたファイルは貼り付けると複製し、切り取ったファイルは移動する。
// フォルダの中身は、そのフォルダを開いたときと、一覧を読み込み直すとき（version が変わったとき）に読む。

import { useEffect, useState } from "react";
import { serializeDiagram } from "../../core/model/serialize";
import { DEFAULT_FILE_NAME } from "../../io/file";
import {
  copyFileTo,
  createFileIn,
  createFolderIn,
  fileNameInFolder,
  folderNameInFolder,
  freeNameIn,
  listFolder,
  moveFileTo,
  type FolderEntry,
} from "../../io/folder";
import {
  IconChevron,
  IconCopy,
  IconCut,
  IconFile,
  IconFilePlus,
  IconFolder,
  IconFolderPlus,
  IconMore,
  IconPaste,
  IconRefresh,
  IconRename,
  IconTrash,
} from "../icons";
import { Menu, type MenuItem } from "./Menu";

type Props = {
  // 出しているか（スマホの画面では、ヘッダのボタンで開閉する。閉じても開いたフォルダは覚えておく）
  open: boolean;
  root: FileSystemDirectoryHandle;
  // 表示しているタブで開いているファイル（一覧で強調する）
  selected?: FileSystemFileHandle;
  // 変わると、開いているフォルダの中身を読み込み直す（保存してファイルが増えたときなど）
  version: number;
  onOpen: (file: FileSystemFileHandle) => void;
  // file をどれかのタブで開いているか（開いている図は、移動・削除しない）
  isOpen: (file: FileSystemFileHandle) => Promise<boolean>;
};

// 一覧の 1 段ごとの字下げ
const INDENT = 14;

// コピー・切り取りしたファイル（dir はファイルがあるフォルダ、path は作業フォルダからのパス）
type Clip = { mode: "copy" | "cut"; file: FileSystemFileHandle; dir: FileSystemDirectoryHandle; path: string };

type Operations = {
  create: (dir: FileSystemDirectoryHandle) => Promise<void>;
  createFolder: (dir: FileSystemDirectoryHandle) => Promise<void>;
  paste: (dir: FileSystemDirectoryHandle) => Promise<void>;
  clip: (clip: Clip) => void;
  rename: (file: FileSystemFileHandle, dir: FileSystemDirectoryHandle) => Promise<void>;
  remove: (file: FileSystemFileHandle, dir: FileSystemDirectoryHandle) => Promise<void>;
};

type Shared = {
  selectedPath?: string;
  version: number;
  onOpen: (file: FileSystemFileHandle) => void;
  clip?: Clip;
  operations: Operations;
};

const EMPTY_DIAGRAM = serializeDiagram({ version: 1, nodes: [], wires: [] });

export function FileTree({ open, root, selected, version, onOpen, isOpen }: Props) {
  const [reloads, setReloads] = useState(0);
  const [clip, setClip] = useState<Clip>();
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

  // 失敗したら知らせる。終わったら一覧を読み込み直す
  const attempt = async (operation: () => Promise<void>) => {
    try {
      await operation();
    } catch (error) {
      alert(error instanceof Error ? error.message : String(error));
    } finally {
      setReloads((n) => n + 1);
    }
  };

  const operations: Operations = {
    // 空の図を作り、左端のタブに開く
    create: (dir) =>
      attempt(async () => {
        const text = window.prompt(`新しい図のファイル名（${dir.name} に作ります）`, await freeNameIn(dir, DEFAULT_FILE_NAME));
        if (text === null) return;
        const name = fileNameInFolder(text);
        if (!name) throw new Error("ファイル名には / や \\ を使わず、. で始めないでください");
        onOpen(await createFileIn(dir, name, EMPTY_DIAGRAM));
      }),
    createFolder: (dir) =>
      attempt(async () => {
        const text = window.prompt(`新しいフォルダの名前（${dir.name} に作ります）`);
        if (text === null) return;
        const name = folderNameInFolder(text);
        if (!name) throw new Error("フォルダの名前には / や \\ を使わず、. で始めないでください");
        await createFolderIn(dir, name);
      }),
    paste: (dir) =>
      attempt(async () => {
        if (!clip) return;
        if (clip.mode === "copy") {
          await copyFileTo(clip.file, dir);
          return;
        }
        if (await isOpen(clip.file)) {
          throw new Error(`${clip.file.name} はタブで開いているため、移動できません。別の図を開くか、タブを閉じてから移動してください`);
        }
        await moveFileTo(clip.file, clip.dir, dir);
        setClip(undefined);
      }),
    clip: setClip,
    rename: (file, dir) =>
      attempt(async () => {
        if (await isOpen(file)) {
          throw new Error(`${file.name} はタブで開いているため、名前を変えられません。別の図を開くか、タブを閉じてから変えてください`);
        }
        const text = window.prompt(`${file.name} の新しい名前`, file.name);
        if (text === null) return;
        const name = fileNameInFolder(text);
        if (!name) throw new Error("ファイル名には / や \\ を使わず、. で始めないでください");
        const cut = clip && (await clip.file.isSameEntry(file));
        await moveFileTo(file, dir, dir, name);
        if (cut) setClip(undefined);
      }),
    remove: (file, dir) =>
      attempt(async () => {
        if (await isOpen(file)) {
          throw new Error(`${file.name} はタブで開いているため、削除できません。別の図を開くか、タブを閉じてから削除してください`);
        }
        if (!window.confirm(`${file.name} を削除しますか？（元に戻せません）`)) return;
        if (clip && (await clip.file.isSameEntry(file))) setClip(undefined);
        await dir.removeEntry(file.name);
      }),
  };
  const shared: Shared = { selectedPath, version: version + reloads, onOpen, clip, operations };

  return (
    <aside className="lc-sidebar" aria-label="作業フォルダ" hidden={!open}>
      <div className="lc-sidebar-header">
        <IconFolder />
        <span className="lc-sidebar-title" title={root.name}>
          {root.name}
        </span>
        <Menu label={`${root.name} の操作`} icon={IconMore} items={folderItems(root, shared)} anchored />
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
        <FolderContents dir={root} path="" depth={0} shared={shared} />
      </div>
    </aside>
  );
}

// フォルダの「…」の操作。done は、操作の後にそのフォルダを開くのに使う
function folderItems(dir: FileSystemDirectoryHandle, { clip, operations }: Shared, done?: () => void): MenuItem[] {
  return [
    { label: "新しい図", icon: IconFilePlus, onSelect: () => void operations.create(dir).then(done) },
    { label: "新しいフォルダ", icon: IconFolderPlus, onSelect: () => void operations.createFolder(dir).then(done) },
    {
      label: clip ? `${clip.file.name} を貼り付け` : "貼り付け",
      icon: IconPaste,
      disabled: !clip,
      title: !clip
        ? "ファイルの「…」で「コピー」か「切り取り」を選ぶと、ここに貼り付けられます"
        : clip.mode === "copy"
          ? "ここに複製します"
          : "ここに移動します",
      onSelect: () => void operations.paste(dir).then(done),
    },
  ];
}

function fileItems(file: FileSystemFileHandle, dir: FileSystemDirectoryHandle, path: string, { operations }: Shared): MenuItem[] {
  return [
    { label: "コピー", icon: IconCopy, title: "貼り付けたフォルダに複製します", onSelect: () => operations.clip({ mode: "copy", file, dir, path }) },
    { label: "切り取り", icon: IconCut, title: "貼り付けたフォルダに移動します", onSelect: () => operations.clip({ mode: "cut", file, dir, path }) },
    { label: "名前を変更", icon: IconRename, onSelect: () => void operations.rename(file, dir) },
    { label: "削除", icon: IconTrash, onSelect: () => void operations.remove(file, dir) },
  ];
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
      <p className="lc-tree-note">
        図のファイル（.json）がありません。上の「…」の「新しい図」で作るか、「名前を付けて保存」でこのフォルダに保存すると、ここに出ます
      </p>
    ) : null;
  }
  return (
    <ul className="lc-tree-list">
      {entries.map((entry) => {
        const entryPath = path ? `${path}/${entry.name}` : entry.name;
        const cut = shared.clip?.mode === "cut" && shared.clip.path === entryPath;
        return entry.kind === "directory" ? (
          <FolderItem key={`d:${entry.name}`} entry={entry} path={entryPath} depth={depth} shared={shared} />
        ) : (
          <li key={`f:${entry.name}`}>
            <div className="lc-tree-row">
              <button
                type="button"
                className={cut ? "lc-tree-item lc-tree-item--cut" : "lc-tree-item"}
                style={{ paddingLeft: 8 + depth * INDENT }}
                aria-current={shared.selectedPath === entryPath ? "true" : undefined}
                onClick={() => shared.onOpen(entry.handle)}
                title={cut ? `${entryPath}（切り取り中）` : entryPath}
              >
                <span className="lc-tree-twisty" />
                <IconFile />
                <span className="lc-tree-name">{entry.name}</span>
              </button>
              <Menu
                label={`${entry.name} の操作`}
                icon={IconMore}
                items={fileItems(entry.handle, dir, entryPath, shared)}
                anchored
                buttonClassName="lc-tree-more"
              />
            </div>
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
      <div className="lc-tree-row">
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
        <Menu
          label={`${entry.name} の操作`}
          icon={IconMore}
          items={folderItems(entry.handle, shared, () => setOpen(true))}
          anchored
          buttonClassName="lc-tree-more"
        />
      </div>
      {open && <FolderContents dir={entry.handle} path={path} depth={depth + 1} shared={shared} />}
    </li>
  );
}
