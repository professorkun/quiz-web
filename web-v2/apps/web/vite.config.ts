import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { personalBanksPlugin } from "./vite-plugins/personal-banks";

// base 刻意用相对路径：产物不依赖 CDN，放到任意静态目录都能跑。
export default defineConfig({
  plugins: [react(), personalBanksPlugin(fileURLToPath(new URL(".", import.meta.url)))],
  base: "./",
  build: {
    outDir: process.env.VITE_BUILD_OUT_DIR || "dist",
    emptyOutDir: true,
  },
});
