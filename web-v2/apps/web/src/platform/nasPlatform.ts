/**
 * NAS 平台工厂：和 createWebPlatform 做同样的事，只是把 IndexedDB 换成 HTTP KV。
 *
 * 版本闸门照旧：NAS 上的数据版本比当前前端新时直接报错，不写坏数据；
 * 设置行自愈同样保留，重置提示会随 degraded 显示到页面。
 */

import type { BankContent } from "@quiz/core";
import { systemClock, type AuthAdapter } from "@quiz/platform";
import {
  createPlatform,
  ensureSchemaVersion,
  STORAGE_KEYS,
  type KeyValueStore,
  type WebPlatformResult,
} from "@quiz/platform-web";

import { HttpKeyValueStore } from "./httpKv";

export interface CreateNasPlatformOptions {
  readonly builtinBanks: readonly BankContent[];
  readonly auth?: AuthAdapter;
}

export async function createNasPlatform(
  options: CreateNasPlatformOptions,
): Promise<WebPlatformResult> {
  const kv: KeyValueStore = new HttpKeyValueStore();
  await ensureSchemaVersion(kv);

  const platform = createPlatform({
    kv,
    builtinBanks: options.builtinBanks,
    clock: systemClock,
    ...(options.auth === undefined ? {} : { auth: options.auth }),
  });

  // 与 createWebPlatform 一致：先读一次设置，让损坏的设置行在这里自愈；
  // 若发生过重置，把提示交给页面（不静默吞掉）。
  await platform.settings.getApp().catch(() => null);
  let degraded: string | null = null;
  if ((await kv.get(STORAGE_KEYS.settingsRecovered).catch(() => null)) !== null) {
    await kv.delete(STORAGE_KEYS.settingsRecovered).catch(() => undefined);
    degraded = "应用设置与新版本不兼容，已重置为默认（学习记录不受影响）";
  }

  return { platform, degraded };
}
