/**
 * 部署形态开关（构建时注入）。
 *
 * 默认（不设 VITE_STORAGE_MODE）保持原来的浏览器 IndexedDB 行为；
 * 部署到 NAS 时用 `VITE_STORAGE_MODE=nas` 构建，存储改为同源 HTTP + NAS 本地 SQLite，
 * 登录入口一并隐藏——个人自用，不需要账号。
 */

import type { AuthAdapter } from "@quiz/platform";

export const NAS_STORAGE: boolean = import.meta.env.VITE_STORAGE_MODE === "nas";

/** NAS 模式下没有登录概念：始终是匿名，且不会有登录态变化 */
export const anonymousAuth: AuthAdapter = {
  getUser: async () => null,
  onAuthStateChange: () => () => {
    /* 无登录态，永远没有变化可通知 */
  },
  signOut: async () => {
    /* 没有会话可退 */
  },
};
