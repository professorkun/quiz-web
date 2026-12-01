import { existsSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

const VIRTUAL_ID = "virtual:personal-banks";

/**
 * 虚拟模块 virtual:personal-banks：把本机个人层的题库注入前端。
 *
 * 个人题库不进公开仓库，构建期由 scripts/generate-personal-banks.mjs 生成到
 * src/data/personalBanks.generated/；没生成时解析到空题库桩。
 *
 * 只有 VITE_PERSONAL_BANKS=1 时才注入个人题库：普通 pnpm build 与云版构建都拿不到它，
 * 保证个人题库只出现在 NAS 版产物里。
 */
export function personalBanksPlugin(appRoot: string): Plugin {
  const generated = resolve(appRoot, "src", "data", "personalBanks.generated", "index.ts");
  const stub = resolve(appRoot, "src", "data", "personalBanks.stub.ts");
  return {
    name: "quiz:personal-banks",
    resolveId(source) {
      if (source !== VIRTUAL_ID) return null;
      if (process.env.VITE_PERSONAL_BANKS !== "1") return stub;
      return existsSync(generated) ? generated : stub;
    },
  };
}
