/**
 * NAS 键值存储：把 `KeyValueStore` 的六个方法映射到同源 /api/kv。
 *
 * 服务端是 NAS 上的 SQLite（见 web-v2/nas/server.mjs）。前端仍然走同一套仓储，
 * 所以业务页面、判分、进度重算一行都不用改。
 *
 * 失败一律翻译成 StorageError，且**不降级到内存**：网络断了就是断了，
 * 假装保存成功会让用户以为记录还在。
 */

import { StorageError } from "@quiz/platform";
import type { KeyValueStore } from "@quiz/platform-web";

type StorageKind = "unavailable" | "quota" | "corrupt" | "version";

async function request(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store", ...init });
  } catch (cause) {
    throw new StorageError("unavailable", "无法连接 NAS 上的数据服务（服务未启动或网络不通）", {
      cause,
    });
  }
  if (!response.ok) {
    let kind: StorageKind = response.status >= 500 ? "unavailable" : "corrupt";
    if (response.status === 413 || response.status === 507) kind = "quota";
    let message = `NAS 数据服务返回 HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: { message?: string } };
      if (typeof body.error?.message === "string") message = body.error.message;
    } catch {
      /* 非 JSON 错误页，保留状态码文案 */
    }
    throw new StorageError(kind, message);
  }
  return response;
}

export class HttpKeyValueStore implements KeyValueStore {
  private readonly base: string;

  constructor(base = "/api") {
    this.base = base;
  }

  async get(key: string): Promise<string | null> {
    const response = await request(`${this.base}/kv?key=${encodeURIComponent(key)}`);
    const body = (await response.json()) as { value?: string | null };
    return typeof body.value === "string" ? body.value : null;
  }

  async set(key: string, value: string): Promise<void> {
    await request(`${this.base}/kv`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, value }),
    });
  }

  async delete(key: string): Promise<void> {
    await request(`${this.base}/kv?key=${encodeURIComponent(key)}`, { method: "DELETE" });
  }

  async keys(prefix?: string): Promise<readonly string[]> {
    const query = prefix === undefined ? "" : `?prefix=${encodeURIComponent(prefix)}`;
    const response = await request(`${this.base}/kv/keys${query}`);
    const body = (await response.json()) as { keys?: string[] };
    return Array.isArray(body.keys) ? body.keys : [];
  }

  /** 一次往返拿回该前缀下所有键值：切页时最多省掉几十次请求 */
  async listByPrefix(prefix: string): Promise<ReadonlyMap<string, string>> {
    const response = await request(`${this.base}/kv/list?prefix=${encodeURIComponent(prefix)}`);
    const body = (await response.json()) as { entries?: Record<string, string> };
    const out = new Map<string, string>();
    if (body.entries !== null && typeof body.entries === "object") {
      for (const [key, value] of Object.entries(body.entries)) {
        if (typeof value === "string") out.set(key, value);
      }
    }
    return out;
  }

  async clear(): Promise<void> {
    await request(`${this.base}/kv/clear`, { method: "POST" });
  }

  async usageBytes(): Promise<number | null> {
    const response = await request(`${this.base}/info`);
    const body = (await response.json()) as { usageBytes?: number | null };
    return typeof body.usageBytes === "number" ? body.usageBytes : null;
  }
}
