#!/usr/bin/env node
/**
 * 个人题库注入生成器。
 *
 * 个人题库源码只存在本机个人层目录（默认 <仓库父目录>/<仓库名>-personal），不进公开仓库。
 * 构建前把个人层 banks/*.ts（含自检测试）复制到 apps/web/src/data/personalBanks.generated/，
 * 并生成汇总入口 index.ts；前端通过虚拟模块 virtual:personal-banks 引入。
 *
 * 云版构建（VITE_PERSONAL_BANKS=0）生成空数组，并清掉 public/banks 下的个人插图。
 *
 * 题库标识保持原样（computerorg / sqlserver）：NAS 上已有的学习记录键
 * （attempt:<bankId>:* 等）继续可用，不需要迁移。
 *
 * 用法：
 *   node scripts/generate-personal-banks.mjs              # 按 VITE_PERSONAL_BANKS 决定
 *   node scripts/generate-personal-banks.mjs --personal   # 强制生成个人题库
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const APP = join(REPO, "apps", "web");
const SRC_DATA = join(APP, "src", "data");
const GEN_DIR = join(SRC_DATA, "personalBanks.generated");
const PUBLIC_BANKS = join(APP, "public", "banks");
const REPO_ROOT = resolve(REPO, "..");
const REPO_NAME = basename(REPO_ROOT);

function findLayer() {
  const candidates = [];
  if (process.env.PERSONAL_LAYER_DIR) candidates.push(resolve(process.env.PERSONAL_LAYER_DIR));
  candidates.push(resolve(dirname(REPO_ROOT), `${REPO_NAME}-personal`));
  for (const dir of candidates) {
    if (existsSync(join(dir, "banks"))) return dir;
  }
  return null;
}

function listBankFiles(layer) {
  const dir = join(layer, "banks");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".ts"))
    .sort();
}

function bankIdOf(source) {
  const match = /const BANK_ID = "([^"]+)"/.exec(source);
  return match ? match[1] : null;
}

function exportNameOf(source) {
  const match = /export const (\w+)\s*[:=]/.exec(source);
  return match ? match[1] : null;
}

function rmPublicBanks() {
  if (!existsSync(PUBLIC_BANKS)) return;
  const ids = new Set();
  const layer = findLayer();
  if (layer) {
    for (const file of listBankFiles(layer)) {
      const id = bankIdOf(readFileSync(join(layer, "banks", file), "utf8"));
      if (id) ids.add(id);
    }
  }
  for (const id of ids) {
    rmSync(join(PUBLIC_BANKS, id), { recursive: true, force: true });
  }
}

function writeEmptyIndex() {
  rmSync(GEN_DIR, { recursive: true, force: true });
  mkdirSync(GEN_DIR, { recursive: true });
  writeFileSync(
    join(GEN_DIR, "index.ts"),
    [
      "// 本文件由 web-v2/scripts/generate-personal-banks.mjs 生成，请勿手改。",
      "// 云版构建不注入个人题库。",
      'import type { BankContent } from "@quiz/core";',
      "",
      "export const PERSONAL_BANKS: readonly BankContent[] = [];",
      "",
    ].join("\n"),
    "utf8",
  );
}

const forcePersonal = process.argv.includes("--personal");
const enabled = forcePersonal || process.env.VITE_PERSONAL_BANKS === "1";

if (!enabled) {
  writeEmptyIndex();
  rmPublicBanks();
  console.log("[generate-personal-banks] 云版：个人题库为空，个人插图目录已清理");
  process.exit(0);
}

const layer = findLayer();
if (!layer) {
  console.error(
    "[generate-personal-banks] 找不到个人层目录（试过 PERSONAL_LAYER_DIR、<仓库名>-personal）",
  );
  process.exit(1);
}

const files = listBankFiles(layer).filter((name) => !name.endsWith(".test.ts"));
if (files.length === 0) {
  console.error(`[generate-personal-banks] 个人层 ${layer} 里没有题库源码`);
  process.exit(1);
}

rmSync(GEN_DIR, { recursive: true, force: true });
mkdirSync(GEN_DIR, { recursive: true });

const importLines = [];
const bankNames = [];
const bankIds = [];

for (const file of files) {
  const source = readFileSync(join(layer, "banks", file), "utf8");
  const id = bankIdOf(source);
  const exportName = exportNameOf(source);
  if (!id || !exportName) {
    console.error(`[generate-personal-banks] ${file} 里找不到 BANK_ID 或 export const`);
    process.exit(1);
  }
  copyFileSync(join(layer, "banks", file), join(GEN_DIR, file));
  importLines.push(`import { ${exportName} } from "./${file.replace(/\.ts$/, "")}";`);
  bankNames.push(exportName);
  bankIds.push(id);
}

// 自检测试一并复制：测试里的相对路径要按新目录层级上调一级
for (const file of listBankFiles(layer)) {
  if (!file.endsWith(".test.ts")) continue;
  const source = readFileSync(join(layer, "banks", file), "utf8");
  const fixed = source.replace(/(["'])(\.\.\/components\/)/g, '$1../../components/');
  writeFileSync(join(GEN_DIR, file), fixed, "utf8");
}

writeFileSync(
  join(GEN_DIR, "index.ts"),
  [
    "// 本文件由 web-v2/scripts/generate-personal-banks.mjs 生成，请勿手改。",
    "// 个人题库：源码在本机个人层目录，构建期注入；题库标识保持原样，学习记录键不变。",
    'import type { BankContent } from "@quiz/core";',
    ...importLines,
    "",
    `export const PERSONAL_BANKS: readonly BankContent[] = [${bankNames.join(", ")}];`,
    "",
  ].join("\n"),
  "utf8",
);

for (const id of bankIds) {
  const src = join(layer, "assets", "banks", id);
  if (!existsSync(src)) continue;
  const dst = join(PUBLIC_BANKS, id);
  rmSync(dst, { recursive: true, force: true });
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    if (!/\.(png|jpe?g|svg|webp)$/i.test(name)) continue;
    copyFileSync(join(src, name), join(dst, name));
  }
}

console.log(
  `[generate-personal-banks] 已注入 ${files.length} 个个人题库（${bankIds.join(", ")}），来源 ${layer}`,
);
