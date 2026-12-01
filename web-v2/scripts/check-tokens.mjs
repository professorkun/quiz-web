#!/usr/bin/env node
/**
 * 颜色令牌检查：组件规则里不得直接写颜色字面量。
 *
 * 允许出现字面量的地方只有两处：:root 令牌块与深色模式的令牌覆盖块。
 * 其余选择器一律用 var(--c-*) / var(--sh-*)，换主题才只需改一处。
 *
 * 用法：node scripts/check-tokens.mjs
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");
const webSrc = join(repo, "apps", "web", "src");

const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)/;
const TOKEN_DECL = /^\s*--[a-z0-9-]+\s*:/i;

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

const files = walk(webSrc);
const hits = [];

for (const file of files) {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  let depth = 0;
  let tokenBlock = 0; // 处于「只放令牌」的块内（:root 或深色覆盖）
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (tokenBlock > 0) {
      if (line.includes("}")) {
        depth -= 1;
        tokenBlock -= 1;
      }
      continue;
    }
    if (/^\s*:root\s*\{/.test(line) || /^\s*@media\s*\(prefers-color-scheme:\s*dark\)/.test(line)) {
      tokenBlock = 1;
      continue;
    }
    const opened = (line.match(/\{/g) ?? []).length;
    const closed = (line.match(/\}/g) ?? []).length;
    depth += opened - closed;
    if (!COLOR.test(line) || TOKEN_DECL.test(line)) continue;
    hits.push(`${relative(repo, file)}:${i + 1} → ${line.trim()}`);
  }
}

if (hits.length === 0) {
  console.log(`PASS 颜色字面量只出现在令牌块（扫描 ${files.length} 个 CSS 文件）`);
} else {
  console.log(`FAIL 组件规则里直接写了颜色字面量（${hits.length} 处）：`);
  for (const h of hits) console.log("      " + h);
  process.exitCode = 1;
}
