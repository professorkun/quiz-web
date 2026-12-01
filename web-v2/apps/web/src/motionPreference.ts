/**
 * 界面动效偏好（2026-11-27）。
 *
 * 背景：系统开了「减少动态效果」时，浏览器会把 prefers-reduced-motion 报成 reduce，
 * 网页按设计本该关动画。但很多机器（尤其精简过的 Windows）根本找不到这个开关，
 * 用户只能看到硬切。这里给一个应用内的出口：选择「始终播放」时给 <html> 打
 * data-motion="full"，motion.css 的降级块整块失效。
 *
 * 存储口径：只有用户显式切换才写 localStorage；启动时只读不写。
 * 这条是 A-7 测试（localStorage 一条都不许有）的要求，别改成启动就落盘。
 */

const KEY = "quiz:motion:full";

export type MotionMode = "system" | "full";

export function readMotionMode(): MotionMode {
  try {
    return globalThis.localStorage?.getItem(KEY) === "1" ? "full" : "system";
  } catch {
    return "system";
  }
}

export function applyMotionMode(mode: MotionMode): void {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (mode === "full") root.dataset["motion"] = "full";
  else delete root.dataset["motion"];
}

export function saveMotionMode(mode: MotionMode): void {
  applyMotionMode(mode);
  try {
    globalThis.localStorage?.setItem(KEY, mode === "full" ? "1" : "0");
  } catch {
    /* 隐私模式存不了：只保留本次会话的偏好 */
  }
}
