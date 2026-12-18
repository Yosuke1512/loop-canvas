// ブロックの中身を設計した子の図のファイル（親の図と同じフォルダにある）を開く。
// ブラウザは、開いたファイルの場所から隣のファイルを開けないので、親の図があるフォルダへのアクセスを
// 一度だけ許可してもらう（フォルダを選ぶダイアログは、親の図があるフォルダで開く）。

import { withJsonExtension } from "./file";

// File System Access API のフォルダを選ぶダイアログ（TypeScript の DOM 型にはまだ含まれていない）
type DirectoryPicker = (options: {
  id?: string;
  mode?: "read" | "readwrite";
  startIn?: FileSystemHandle;
}) => Promise<FileSystemDirectoryHandle>;

const directoryPicker = (): DirectoryPicker | undefined =>
  (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker?.bind(window);

export const canUseFolders = () => directoryPicker() !== undefined;

// file がフォルダ dir の直下にあるか
export async function isFolderOf(dir: FileSystemDirectoryHandle, file: FileSystemFileHandle): Promise<boolean> {
  return (await dir.resolve(file))?.length === 1;
}

// file があるフォルダを選んでもらう。キャンセルされたら undefined、違うフォルダなら例外
export async function pickFolderOf(file: FileSystemFileHandle): Promise<FileSystemDirectoryHandle | undefined> {
  const picker = directoryPicker();
  if (!picker) throw new Error("このブラウザではフォルダを扱えません");
  let dir: FileSystemDirectoryHandle;
  try {
    dir = await picker({ id: "loop-canvas", mode: "readwrite", startIn: file });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return undefined;
    throw error;
  }
  if (!(await isFolderOf(dir, file))) throw new Error(`${file.name} があるフォルダを選んでください`);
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
