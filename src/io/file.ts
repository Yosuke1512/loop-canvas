// 図のファイルの保存。
// 「名前を付けて保存」は、使えるブラウザ（Chrome / Edge など）では OS の保存ダイアログで名前と場所を選び、
// 選んだファイルを覚えておいて、以後の「保存」ではそこに上書きする。
// 保存ダイアログを使えないブラウザでは、ファイル名を入力してダウンロードする。

import { downloadBlob } from "./download";

// 保存先。handle は保存ダイアログで選んだファイル（あれば「保存」で上書きする）
export type DiagramFile = { name: string; handle?: FileSystemFileHandle };

export const DEFAULT_FILE_NAME = "diagram.json";

// File System Access API の保存ダイアログ（TypeScript の DOM 型にはまだ含まれていない）
type SaveFilePicker = (options: {
  suggestedName?: string;
  types?: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle>;

const savePicker = (): SaveFilePicker | undefined =>
  (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker?.bind(window);

// ".json" で終わるようにする。空なら undefined
export function withJsonExtension(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) return undefined;
  return /\.json$/i.test(trimmed) ? trimmed : `${trimmed}.json`;
}

// 拡張子を除いた名前（書き出す画像のファイル名に使う）
export const baseName = (name: string) => name.replace(/\.[^.]*$/, "") || "diagram";

const jsonBlob = (text: string) => new Blob([text], { type: "application/json" });

async function writeTo(handle: FileSystemFileHandle, text: string) {
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

// 名前を付けて保存。キャンセルされたら undefined を返す
export async function saveFileAs(text: string, current: DiagramFile): Promise<DiagramFile | undefined> {
  const picker = savePicker();
  if (picker) {
    try {
      const handle = await picker({
        suggestedName: current.name,
        types: [{ description: "ブロック線図（JSON）", accept: { "application/json": [".json"] } }],
      });
      await writeTo(handle, text);
      return { name: handle.name, handle };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return undefined;
      throw error;
    }
  }
  const name = withJsonExtension(window.prompt("保存するファイルの名前", current.name) ?? "");
  if (!name) return undefined;
  downloadBlob(jsonBlob(text), name);
  return { name };
}

// 保存。名前を付けて保存したファイルがあれば上書きし、なければ今の名前でダウンロードする
export async function saveFile(text: string, current: DiagramFile): Promise<void> {
  if (current.handle) await writeTo(current.handle, text);
  else downloadBlob(jsonBlob(text), current.name);
}
