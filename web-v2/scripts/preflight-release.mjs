#!/usr/bin/env node
/**
 * 发布前检查。
 *
 *   node scripts/preflight-release.mjs nas
 *   node scripts/preflight-release.mjs cloud
 *
 * 检查项：
 *   1. 当前分支正确（nas → personal/nas，cloud → public/cloud，EXPECTED_BRANCH 可覆盖）；
 *   2. 工作区干净；
 *   3. 产物目录存在且含 index.html；
 *   4. 入口指纹（index.html 引用的 assets/index-*.js）；
 *   5. 个人数据扫描：NAS 版不得出现内网地址 / NAS 路径 / 个人层路径；
 *      云版不得出现个人题库内容与题库标识；
 *   6. 云端 publishableKey 只允许出现白名单里的那一个公开值。
 *
 * 任何一项不过即退出码 1，阻塞发布。
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..");
const APP = join(REPO, "apps", "web");

const PUBLIC_KEY_ALLOW =
  "wbpk_g64vX7uZdYwdm0BJTVINDk_v5mWNfJXxHCaMjhaajDTlkCHUj6HHScF";

const CHANNELS = {
  nas: {
    branch: "personal/nas",
    outDir: "dist-nas",
    needles: [
      "/mnt/disk/qizhai",
      "192.168.",
      "100.102.",
      "Tailscale",
      "-personal",
    ],
  },
  cloud: {
    branch: "public/cloud",
    outDir: "dist-cloud",
    needles: [
      "计算机组成原理",
      "SQL Server",
      "变式",
      "computerorg:",
      "sqlserver:",
      "banks/computerorg",
      "personalBanks.generated",
      "/mnt/disk/qizhai",
      "192.168.",
      "-personal",
    ],
  },
};

const TEXT_EXT = /\.(js|mjs|css|html|json|map|webmanifest|txt|svg)$/i;

const channel = process.argv[2];
const spec = CHANNELS[channel];
if (!spec) {
  console.error("用法：node scripts/preflight-release.mjs nas|cloud");
  process.exit(1);
}

const failures = [];
const expectedBranch = process.env.EXPECTED_BRANCH || spec.branch;

function git(args) {
  return (spawnSync("git", args, { cwd: REPO, encoding: "utf8" }).stdout || "").trim();
}

const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
if (branch !== expectedBranch) {
  failures.push(`分支不对：当前 ${branch}，${channel} 版必须在 ${expectedBranch}`);
}

const dirty = git(["status", "--porcelain", "--", "."]);
if (dirty) {
  failures.push(`工作区不干净：\n${dirty}`);
}

const outPath = join(APP, spec.outDir);
if (!existsSync(join(outPath, "index.html"))) {
  failures.push(`产物缺失或没有 index.html：${outPath}（先跑 pnpm build:${channel}）`);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

let fingerprint = "";
if (existsSync(join(outPath, "index.html"))) {
  const html = readFileSync(join(outPath, "index.html"), "utf8");
  const match = /assets\/index-[A-Za-z0-9_-]+\.js/.exec(html);
  fingerprint = match ? match[0] : "";
  if (!fingerprint) failures.push("index.html 里找不到 assets/index-*.js 入口指纹");
}

if (existsSync(outPath)) {
  for (const file of walk(outPath)) {
    if (!TEXT_EXT.test(file)) continue;
    const content = readFileSync(file, "utf8");
    for (const needle of spec.needles) {
      if (content.includes(needle)) {
        failures.push(
          `个人数据泄漏：${relative(REPO, file)} 里出现 "${needle}"`,
        );
      }
    }
    const keys = content.match(/wbpk_[A-Za-z0-9_-]{20,}/g) || [];
    for (const key of new Set(keys)) {
      if (key !== PUBLIC_KEY_ALLOW) {
        failures.push(`产物里出现未登记的 publishableKey：${key}`);
      }
    }
  }
}

console.log(`[preflight] 通道 ${channel}`);
console.log(`[preflight] 分支 ${branch}（要求 ${expectedBranch}）`);
console.log(`[preflight] 产物 ${outPath}`);
console.log(`[preflight] 入口指纹 ${fingerprint || "未取到"}`);

if (failures.length > 0) {
  console.error("[preflight] 未通过：");
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("[preflight] 通过");
