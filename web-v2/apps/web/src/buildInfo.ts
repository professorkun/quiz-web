/**
 * 构建期版本标记。
 *
 * 值由 scripts/build-variant.mjs 在构建时注入（VITE_APP_CHANNEL / VITE_APP_VERSION /
 * VITE_BUILD_SHA / VITE_BUILD_TIME），普通构建没有这些变量时退回到 dev 标记。
 */
export interface BuildInfo {
  /** 发布通道：nas = NAS 个人版，cloud = WorkBuddy 云公开版 */
  channel: string;
  /** 语义化版本号 */
  version: string;
  /** 构建时的 git 短 sha */
  sha: string;
  /** 构建时间（ISO 8601） */
  builtAt: string;
}

export const BUILD_INFO: BuildInfo = {
  channel: import.meta.env.VITE_APP_CHANNEL ?? "dev",
  version: import.meta.env.VITE_APP_VERSION ?? "0.0.0",
  sha: import.meta.env.VITE_BUILD_SHA ?? "",
  builtAt: import.meta.env.VITE_BUILD_TIME ?? "",
};

/** 「我的」页底部的一行版本说明 */
export function buildInfoLine(): string {
  const label = BUILD_INFO.channel === "nas" ? "NAS 个人版" : BUILD_INFO.channel;
  const sha = BUILD_INFO.sha ? ` (${BUILD_INFO.sha})` : "";
  return `题斋 v${BUILD_INFO.version} · ${label}${sha}`;
}
