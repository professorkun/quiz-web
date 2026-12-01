#!/usr/bin/env node
/**
 * 题斋 NAS 服务：同源托管前端静态文件，并提供 SQLite 键值 API。
 *
 * 只有两个依赖：Node 自带的 http 与 node:sqlite（Node >= 22.5）。
 * 数据落在 `data/qizhai.db`，随服务重启保留；前端不再用浏览器 IndexedDB。
 *
 * 环境变量：
 *   PORT      监听端口，默认 8899
 *   HOST      监听地址，默认 0.0.0.0
 *   WEB_ROOT  前端目录，默认同目录下的 web/
 *   DATA_DIR  数据目录，默认同目录下的 data/
 *   DB_PATH   数据库文件，默认 DATA_DIR/qizhai.db
 *   ACCESS_LOG=1 打印每次请求
 */

import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT ?? 8899);
const HOST = process.env.HOST ?? "0.0.0.0";
const WEB_ROOT = resolve(process.env.WEB_ROOT ?? join(HERE, "web"));
const DATA_DIR = resolve(process.env.DATA_DIR ?? join(HERE, "data"));
const DB_PATH = resolve(process.env.DB_PATH ?? join(DATA_DIR, "qizhai.db"));
const MAX_BODY = Number(process.env.MAX_BODY ?? 64 * 1024 * 1024);
const ACCESS_LOG = process.env.ACCESS_LOG === "1";

mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;`);

const stmtGet = db.prepare("SELECT value FROM kv WHERE key = ?");
const stmtSet = db.prepare(
  "INSERT INTO kv(key, value, updated_at) VALUES(?, ?, ?) " +
    "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
);
const stmtDelete = db.prepare("DELETE FROM kv WHERE key = ?");
const stmtKeysAll = db.prepare("SELECT key FROM kv ORDER BY key");
const stmtKeysPrefix = db.prepare(
  "SELECT key FROM kv WHERE substr(key, 1, ?) = ? ORDER BY key",
);
const stmtListPrefix = db.prepare(
  "SELECT key, value FROM kv WHERE substr(key, 1, ?) = ? ORDER BY key",
);
const stmtClear = db.prepare("DELETE FROM kv");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function usageBytes() {
  let total = 0;
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      total += statSync(DB_PATH + suffix).size;
    } catch {
      /* 文件还没产生 */
    }
  }
  return total;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw httpError(413, "请求体过大");
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw httpError(400, "请求体不是合法 JSON");
  }
}

function keyOf(url) {
  const key = url.searchParams.get("key");
  if (key === null || key.length === 0) throw httpError(400, "缺少 key");
  if (key.length > 512) throw httpError(400, "key 过长");
  return key;
}

async function handleApi(req, res, url) {
  const { pathname } = url;

  if (pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, db: DB_PATH, web: WEB_ROOT, usageBytes: usageBytes() });
  }

  if (pathname === "/api/info" && req.method === "GET") {
    return sendJson(res, 200, { usageBytes: usageBytes() });
  }

  if (pathname === "/api/kv") {
    if (req.method === "GET") {
      const key = keyOf(url);
      const row = stmtGet.get(key);
      return sendJson(res, 200, { value: row?.value ?? null });
    }
    if (req.method === "POST") {
      const body = await readJson(req);
      if (typeof body?.key !== "string" || body.key.length === 0) {
        throw httpError(400, "key 必须是非空字符串");
      }
      if (body.key.length > 512) throw httpError(400, "key 过长");
      if (typeof body.value !== "string") throw httpError(400, "value 必须是字符串");
      stmtSet.run(body.key, body.value, Date.now());
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "DELETE") {
      stmtDelete.run(keyOf(url));
      return sendJson(res, 200, { ok: true });
    }
  }

  // 批量读：一次返回前缀下所有键值。前端切页时靠它把「keys + 逐条 get」
  // 的几十次往返压成一次（2026-11-28）。
  if (pathname === "/api/kv/list" && req.method === "GET") {
    const prefix = url.searchParams.get("prefix");
    if (prefix === null || prefix === "") throw httpError(400, "prefix 不能为空");
    const rows = stmtListPrefix.all(prefix.length, prefix);
    const entries = {};
    for (const row of rows) entries[row.key] = row.value;
    return sendJson(res, 200, { entries });
  }

  if (pathname === "/api/kv/keys" && req.method === "GET") {
    const prefix = url.searchParams.get("prefix");
    const rows = prefix === null || prefix === ""
      ? stmtKeysAll.all()
      : stmtKeysPrefix.all(prefix.length, prefix);
    return sendJson(res, 200, { keys: rows.map((row) => row.key) });
  }

  if (pathname === "/api/kv/clear" && req.method === "POST") {
    stmtClear.run();
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: { kind: "corrupt", message: "未知接口" } });
}

function isInside(child, parent) {
  return child === parent || child.startsWith(parent + sep);
}

function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { allow: "GET, HEAD" });
    res.end();
    return;
  }

  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\//, "");
  const candidate = resolve(WEB_ROOT, rel);
  if (!isInside(candidate, WEB_ROOT)) {
    res.writeHead(403);
    res.end("forbidden");
    return;
  }

  const index = join(WEB_ROOT, "index.html");
  const ext = extname(candidate).toLowerCase();
  let target = candidate;

  if (ext === "") {
    // 无扩展名视为前端路由入口（本项目是 hash 路由，这里只是兜底）
    target = index;
  } else if (!existsSync(candidate)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
    return;
  }

  let stat;
  try {
    stat = statSync(target);
  } catch {
    res.writeHead(404);
    res.end("not found");
    return;
  }
  if (stat.isDirectory()) target = index;

  const isEntry = target === index || ext === ".webmanifest" || target.endsWith("sw.js");
  res.writeHead(200, {
    "content-type": MIME[extname(target).toLowerCase()] ?? "application/octet-stream",
    "content-length": statSync(target).size,
    "cache-control": isEntry ? "no-cache" : "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
  });

  if (req.method === "HEAD") {
    res.end();
    return;
  }
  const stream = createReadStream(target);
  stream.on("error", () => res.destroy());
  stream.pipe(res);
}

const server = createServer((req, res) => {
  const startedAt = Date.now();
  res.on("finish", () => {
    if (ACCESS_LOG) {
      console.log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - startedAt}ms`);
    }
  });

  let url;
  try {
    url = new URL(req.url ?? "/", "http://localhost");
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  if (pathname.startsWith("/api/")) {
    handleApi(req, res, url).catch((cause) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const status = typeof cause?.status === "number" ? cause.status : 500;
      const kind =
        status === 413 || status === 507 || /ENOSPC|SQLITE_FULL|disk.*full/i.test(String(cause?.message))
          ? "quota"
          : status >= 500
            ? "unavailable"
            : "corrupt";
      sendJson(res, status, { error: { kind, message: cause instanceof Error ? cause.message : String(cause) } });
    });
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`[qizhai] listening on http://${HOST}:${PORT}`);
  console.log(`[qizhai] web=${WEB_ROOT}`);
  console.log(`[qizhai] db=${DB_PATH}`);
});

function shutdown(signal) {
  console.log(`[qizhai] ${signal} received, closing`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 3000).unref();
}

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => shutdown(signal));
}
