// KaTeX / highlight.js 的样式跟随各自 JS 懒加载（math.ts / highlighter.ts），
// 首屏不为「可能用不到」的公式与代码高亮付 CSS 渲染阻塞成本。
import "./styles.css";
import "./styles/motion.css";

import { createRoot } from "react-dom/client";

import { App } from "./App";
import { applyMotionMode, readMotionMode } from "./motionPreference";

// 首屏就把动效偏好挂到 <html> 上，避免 reduce 用户先看到一帧无动画再切换
applyMotionMode(readMotionMode());

createRoot(document.getElementById("root")!).render(<App />);
