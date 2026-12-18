// 作業フォルダ（アプリを開いたときに選ぶフォルダ）の中のファイルを扱う。
// 左のファイルの一覧と、ブロックの中身を設計した子の図のファイル（親の図と同じフォルダにある）を開くのに使う。
// フォルダを選ぶときに読み書きの許可をもらうので、中のファイルは確認なしに読み書きできる。

import { withJsonExtension } from "./file";

// File System Access API のフォルダを選ぶダイアログ（TypeScript の DOM 型にはまだ含まれていない）
type DirectoryPicker = (options: { id?: string; mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;

const directoryPicker = (): DirectoryPicker | undefined =>
  (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker?.bind(window);

export const canUseFolders = () => directoryPicker() !== undefined;

// 作業フォルダを選んでもらう。キャンセルされたら undefined
export async function pickFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  const picker = directoryPicker();
  if (!picker) throw new Error("このブラウザではフォルダを扱えません");
  try {
    return await picker({ id: "loop-canvas", mode: "readwrite" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return undefined;
    throw error;
  }
}

export type FolderEntry =
  | { kind: "directory"; name: string; handle: FileSystemDirectoryHandle }
  | { kind: "file"; name: string; handle: FileSystemFileHandle };

const collator = new Intl.Collator("ja", { numeric: true });

// フォルダの中身のうち、一覧に出すもの（フォルダと図のファイル .json）。フォルダを先に、名前の順に並べる。
// . で始まるもの（.git など）は出さない
export async function listFolder(dir: FileSystemDirectoryHandle): Promise<FolderEntry[]> {
  const entries: FolderEntry[] = [];
  for await (const handle of dir.values()) {
    if (handle.name.startsWith(".")) continue;
    if (handle.kind === "directory") {
      entries.push({ kind: "directory", name: handle.name, handle: handle as FileSystemDirectoryHandle });
    } else if (/\.json$/i.test(handle.name)) {
      entries.push({ kind: "file", name: handle.name, handle: handle as FileSystemFileHandle });
    }
  }
  return entries.sort((a, b) => (a.kind === b.kind ? collator.compare(a.name, b.name) : a.kind === "directory" ? -1 : 1));
}

// file があるフォルダ。作業フォルダ root の外にあれば undefined
export async function folderOf(root: FileSystemDirectoryHandle, file: FileSystemFileHandle): Promise<FileSystemDirectoryHandle | undefined> {
  const path = await root.resolve(file);
  if (!path) return undefined;
  let dir = root;
  for (const name of path.slice(0, -1)) dir = await dir.getDirectoryHandle(name);
  return dir;
}

// 子の図のファイル名として使える形にする（同じフォルダのファイルだけを扱う）。使えなければ undefined
export function subsystemFileName(text: string): string | undefined {
  const name = withJsonExtension(text);
  if (!name || /[\\/]/.test(name) || name.startsWith(".")) return undefined;
  return name;
}

// ブロックの記号から、子の図のファイル名の候補を作る（例: G_{1} → G_1.json）
export const suggestedSubsystemName = (symbol: string) => `${symbol.replace(/[^A-Za-z0-9_-]/g, "") || "subsystem"}.json`;

// フォルダの中のファイルを開く。なければ空のファイルを作る（created: true）
export async function openInFolder(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<{ handle: FileSystemFileHandle; text: string; created: boolean }> {
  try {
    const handle = await dir.getFileHandle(name);
    const text = await (await handle.getFile()).text();
    return { handle, text, created: text.trim() === "" };
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "NotFoundError")) throw error;
    return { handle: await dir.getFileHandle(name, { create: true }), text: "", created: true };
  }
}
