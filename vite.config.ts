import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // SymPy の Worker は Pyodide を CDN から動的 import するので、ES モジュールの Worker にする
  worker: { format: "es" },
});
