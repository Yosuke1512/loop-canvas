import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // 読み込むファイルを相対パスで指す。GitHub Pages のように https://<user>.github.io/loop-canvas/ の下に置いても動く
  base: "./",
  // SymPy の Worker は Pyodide を CDN から動的 import するので、ES モジュールの Worker にする
  worker: { format: "es" },
});
