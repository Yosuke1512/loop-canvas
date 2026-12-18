// アプリを開いたときの画面: 作業フォルダを選ぶ。
// フォルダを扱えないブラウザ（Firefox など）では、フォルダを使わずに（ファイルを 1 つずつ開いて）始める。

import { canUseFolders, pickFolder } from "../io/folder";
import { IconFolder, LogoMark } from "./icons";

type Props = {
  // 作業フォルダ（フォルダを使わずに始めるなら undefined）
  onStart: (root?: FileSystemDirectoryHandle) => void;
};

export function StartScreen({ onStart }: Props) {
  const supported = canUseFolders();

  const open = async () => {
    try {
      const root = await pickFolder();
      if (root) onStart(root);
    } catch (error) {
      alert(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <main className="lc-start">
      <div className="lc-start-card">
        <div className="lc-start-brand">
          <LogoMark />
          <h1 className="lc-app-name">loop-canvas</h1>
        </div>
        <p className="lc-start-lead">ブロック線図を描いて、伝達関数を求めます。</p>
        {supported ? (
          <>
            <button type="button" className="lc-accent-button" onClick={() => void open()}>
              <IconFolder />
              フォルダを開く
            </button>
            <p className="lc-start-hint">
              図のファイル（.json）を置くフォルダを選んでください。中のファイルを読み書きするため、ブラウザが許可を求めます。
            </p>
          </>
        ) : (
          <>
            <p className="lc-start-hint">
              このブラウザはフォルダを開けません。Chrome や Edge で開くと、フォルダの中の図を一覧から開けます。
            </p>
            <button type="button" onClick={() => onStart()}>
              フォルダを使わずに始める
            </button>
          </>
        )}
      </div>
    </main>
  );
}
