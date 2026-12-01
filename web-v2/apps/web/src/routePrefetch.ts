/**
 * 空闲时预取其余入口的分包（S8 · 切页体验）。
 *
 * 实测（线上 390px）：首次点某入口，从点击到页面出现要等约 310ms，这段是分包
 * chunk 在下载、内容区纯空白；同一入口第二次点只要 4ms。首屏渲染完就在空闲时段
 * 把这几个 chunk 拉下来，代价是首屏之后多几十 KB（gzip 后），换来第一次点击就秒开。
 */

export function prefetchRouteChunks(): void {
  const load = (): void => {
    void import("./features/banks/BanksPage");
    void import("./features/practice/PracticePage");
    void import("./features/exam/ExamPage");
    void import("./features/review/ReviewPage");
    void import("./features/me/MePage");
  };

  // 生产浏览器有 requestIdleCallback；jsdom 与老浏览器退回定时器
  const idle = (globalThis as { requestIdleCallback?: (cb: () => void, opts: { timeout: number }) => number })
    .requestIdleCallback;
  if (typeof idle === "function") {
    idle(load, { timeout: 2000 });
    return;
  }
  setTimeout(load, 400);
}
