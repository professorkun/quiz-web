#!/usr/bin/env node
/**
 * 构建一个发布变体（nas / cloud）。
 *
 *   node scripts/build-variant.mjs nas
 *   node scripts/build-variant.mjs cloud
 *
 * 流程：读 variants/<variant>.config → 叠加个人层 env/<variant>.local（本机覆盖，可选）
 *      → 注入 VITE_BUILD_SHA / VITE_BUILD_TIME → 生成个人题库注入文件
 *      → pnpm --filter @quiz/web build → 在产物根写 build-info.json
 *
 * 两个变体的产物目录互不重叠：nas → apps/web/dist-nas，cloud → apps/web/dist-cloud。
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const APP = join(REPO, "apps", "web");

const variant = process.argv[2];
if (variant !== "nas" && variant !== "cloud") {
  console.error("用法：node scripts/build-variant.mjs nas|cloud");
  process.exit(1);
}

function parseEnvFile(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/** 个人层目录：环境变量优先，其次 <仓库同级目录>-personal，最后兜底路径 */
function findLayer() {
  const repoRoot = resolve(REPO, "..");
  const repoName = basename(repoRoot);
  const candidates = [];
  if (process.env.PERSONAL_LAYER_DIR) candidates.push(resolve(process.env.PERSONAL_LAYER_DIR));
  candidates.push(resolve(dirname(repoRoot), `${repoName}-personal`));
  for (const dir of candidates) {
    if (existsSync(join(dir, "banks"))) return dir;
  }
  return null;
}

function run(command, args, env) {
  const result = spawnSync(command, args, {
    cwd: REPO,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    console.error(`[${command} ${args.join(" ")}] 退出码 ${result.status}`);
    process.exit(result.status === null ? 1 : result.status);
  }
}

const envFile = join(REPO, "variants", `${variant}.config`);
const config = parseEnvFile(envFile);
if (Object.keys(config).length === 0) {
  console.error(`[build-variant] 缺少配置文件 ${envFile}`);
  process.exit(1);
}

const layer = findLayer();
if (layer) {
  const local = parseEnvFile(join(layer, "env", `${variant}.local`));
  Object.assign(config, local);
  console.log(`[build-variant] 个人层：${layer}`);
} else {
  console.warn(`[build-variant] 没找到个人层目录，个人题库将按空处理`);
}

const sha = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
  cwd: REPO,
  encoding: "utf8",
}).stdout?.trim();
const builtAt = new Date().toISOString();

config.VITE_BUILD_SHA = sha || "";
config.VITE_BUILD_TIME = builtAt;
const env = { ...process.env, ...config };

console.log(`[build-variant] ${variant}：${sha || "无 sha"} @ ${builtAt}`);
run("node", [join(HERE, "generate-personal-banks.mjs")], env);
run("pnpm", ["--filter", "@quiz/web", "build"], env);

const outDir = config.VITE_BUILD_OUT_DIR || "dist";
const outPath = join(APP, outDir);
if (!existsSync(join(outPath, "index.html"))) {
  console.error(`[build-variant] 产物缺少 index.html：${outPath}`);
  process.exit(1);
}
mkdirSync(outPath, { recursive: true });
writeFileSync(
  join(outPath, "build-info.json"),
  `${JSON.stringify(
    {
      variant,
      channel: config.VITE_APP_CHANNEL || variant,
      version: config.VITE_APP_VERSION || "0.0.0",
      sha: config.VITE_BUILD_SHA || "",
      builtAt,
    },
    null,
    2,
  )}\n`,
  "utf8",
);
console.log(`[build-variant] 完成：${outPath}`);
