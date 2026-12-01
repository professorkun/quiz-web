/**
 * 路由分包加载时的占位骨架（S8 · 切页体验）。
 *
 * Suspense 的 fallback 一挂载就返回 null，首访某入口时要纯空白约 300ms（分包
 * chunk 还在下载）。这里延迟 100ms 再显示骨架：加载很快就不闪，真要等才给反馈。
 * 阈值依据：骨架屏只适合「加载稳定在 400ms–3s」的场合；P75 低于 300ms 时闪一下
 * 灰条比什么都不显示更晃眼（72Technologies 骨架屏实践，2026-09）。
 */

import { useEffect, useState } from "react";

/** 骨架出现前先等这么久：躲开预热后的秒开（实测 50–76ms），又不让首访（实测约 310ms）前段纯空白 */
const DELAY_MS = 100;

export function RouteLoading(): React.ReactElement | null {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <div className="page route-loading" aria-busy="true" aria-label="页面加载中">
      <header className="page-head">
        <div>
          <div className="skeleton w-60 tall" />
        </div>
      </header>
      <div className="card">
        <div className="skeleton w-80" />
        <div className="skeleton w-60" />
        <div className="skeleton w-80" />
      </div>
      <div className="kpis">
        {[0, 1, 2, 3].map((key) => (
          <div className="kpi" key={key}>
            <div className="skeleton w-60" />
            <div className="skeleton" />
          </div>
        ))}
      </div>
    </div>
  );
}
