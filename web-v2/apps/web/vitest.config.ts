import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

import { personalBanksPlugin } from "./vite-plugins/personal-banks";

export default defineConfig({
  plugins: [personalBanksPlugin(fileURLToPath(new URL(".", import.meta.url)))],
  test: {
    setupFiles: ["./src/test-setup.ts"],
    // 路由懒加载 + 全量并行时，个别用例的首次 chunk 加载可能超过默认 5s
    testTimeout: 15_000,
  },
});
