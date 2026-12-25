# 题斋 V2.1–V2.3 验收记录

- 日期：2026-11-20
- 分支：`feat/v2.1`
- 命令：`cd web-v2 && pnpm verify`
- 结果：边界/扩展点/构建/测试全绿（core 206、data 44、platform-web 30、web 103）

## A1–E3 清单

| 编号 | 验收项 | 结果 | 证据 |
| --- | --- | --- | --- |
| A1 | 只含课程链接的讲义可导入 | ✅ | `packages/core/src/validate.test.ts`「只含课程链接的讲义可导入」 |
| A2 | 讲义报错为中文且带字段路径 | ✅ | `validate.test.ts`「Zod 报错为中文，并带字段路径」等 3 条 |
| A3 | JSON 主位、Word 带 Beta | ✅ | [import-panel.jpg](evidence/import-panel.jpg) + `BankImportPanel.test.tsx` |
| A4 | 提示词 v2 产物零错误导入 | ✅ | `importPrompt.test.ts`（README 逐字一致）+ `docx.test.ts`「草稿导出再导入零错误」 |
| A5 | 带 tags/difficulty 的题库可导入 | ✅ | `validate.test.ts`「带 tags / difficulty 的题库可导入」 |
| A6 | 20 题 docx 识别 ≥ 90% | ✅ 20/20 | `apps/web/src/content/docx.test.ts` |
| A7 | 解析不阻塞主线程、主包 +≤5KB | ✅ | Worker 解析（`docxWorker.ts`）；当时主包 gzip 298.76→300.75 KB（+1.99 KB） |
| B1 | 每题独立查看答案，6 型均可见 | ✅ | `all-renderers.test.tsx` 6 条 reveal 用例 |
| B2 | 不产生作答记录，键盘可操作 | ✅ | `app.test.tsx`「查看答案不产生作答记录，J/K 在筛选结果内连续翻题」 |
| B3 | J/K 可翻看、末题有提示 | ✅ | 同上（含「已经是筛选结果的第一题」边界） |
| C1 | 题库可导入可删除，确认框列四类条数 | ✅ | `app.test.tsx`「删除导入题库…」；`DeleteBankDialog` |
| C2 | 删除后 8 类键清空，当前库切换 | ✅ | `platform.test.ts`「八个键类全部清空，当前库自动切到剩余题库」 |
| D1 | 6 种英语题型映射导入并可筛选 | ✅ | `importPrompt.test.ts` 映射断言 + `app.test.tsx`「按标签筛选」 |
| D2 | 无任何听力入口 | ✅ | `apps/web/src` 检索 `听力/audio/listening`：仅提示词测试断言「不导入听力」 |
| E1 | 题斋名称与 Logo 全站一致 | ✅ | [app-booted.jpg](evidence/app-booted.jpg)、[me-page.jpg](evidence/me-page.jpg)（真实浏览器） |
| E2 | 11 条动效按档、reduce 下无动画 | ✅ | [motion-spec.md](motion-spec.md) + `styles/motion.css`（档位注释、变量时长、reduce 覆盖） |
| E3 | Lighthouse ≥ 90，JS/CSS 在预算内 | ✅ 98 | [lighthouse-mobile.json](evidence/lighthouse-mobile.json) |

## E3 实测

移动端模拟（`lighthouse@12`，`form-factor=mobile`，`throttling-method=simulate`，本地静态服务开启 gzip + hashed 资源长缓存）：

| 指标 | 结果 |
| --- | --- |
| Performance | **98** |
| FCP / LCP | 1.8 s / 2.0 s |
| TBT | 0 ms |
| CLS | **0** |
| 首屏 JS（index gzip） | 73.29 KB（≤280） |
| 首屏 CSS（gzip） | 8.18 KB（≤25；KaTeX / highlight 样式随各自 JS 懒加载） |

说明：若静态服务不开启 gzip/缓存，Performance 会掉到 81（FCP 3.6 s）——这是服务器配置问题，不是产物超预算；部署时需开启压缩与静态资源缓存。

## 16px favicon

[favicon-16-upscaled.png](evidence/favicon-16-upscaled.png) 是把 `brand/logo-16.svg` 按 16px 栅格化后放大 10 倍的像素图：印面、折角与「斋」字均可辨认，**无需**切换到 `logo-16-plain.svg`。

## 未覆盖 / 待真机

- **中端安卓真机 + 4× CPU 节流**：本机只有 Chrome 模拟节流，未做真机帧率与滚动实测。
- **多设备截屏**：6 个渲染器的查看答案以自动化用例取证，未逐型截屏。
- **安装态 PWA**：改名后已安装用户可能看到两个图标；`start_url` 未变，数据不丢，发布说明中已告知重装。

## AI 协作落地：工程规则与质量门（2026-11-29）

- 命令：`cd web-v2 && pnpm verify`
- 结果：**通过**（exit 0）。check:boundaries PASS → check:extension 6 项 PASS（扫描 73 个文件、排除 28 个测试文件）→ check:tokens PASS → build 通过 → test 28 文件 179 用例全过（43.18s）。
- 首轮同一命令曾 exit 1：`app.test.tsx` 两条用例失败（第 100 行 `findByRole("heading", { name: "题库", level: 1 })` 超时；第 432 行 `expect(probeCalls).toBeGreaterThan(0)` 得到 0）。单独跑该文件 20/20 通过、重跑全量也 20/20 通过，判定为全量并行下的偶发超时（`vitest.config.ts` 已把 testTimeout 提到 15s），不是代码回归；本轮改动未触及这两条用例的断言对象。
- 本轮新增的可复核产物：`scripts/check-tokens.mjs`（颜色字面量只允许出现在令牌块，自测：临时写 `color: #ff0000` → FAIL 1 处 exit 1，删除后恢复 PASS）、`docs/review-checklist.md`、`docs/ADR-0000-template.md`、`nas/release.sh` 五步（含数据库备份，NAS 实测生成 `backups/qizhai-20261129-214511.db` 24576 字节）。
- 未验证项：`nas/release.sh` 首次真实全流程发布已于 2026-12-01 完成（详见下节「双版本发布线」）；回滚演练已于 2026-12-01 做完（详见下节「NAS 回滚演练」）。

## 双版本发布线：NAS 个人版 / 云公开版 首次演练（2026-12-01）

- 分支：`main` 1ee91ad → f81bc46（个人层目录推导修正，已 `--no-ff` 合入 `personal/nas` 57250c6 与 `public/cloud` 2a60eb9）
- 命令与结果：
  - `cd web-v2 && pnpm verify`（两条发布分支各跑一次）：**exit 0**，29 个测试文件 / 188 个用例全过（`personal/nas` 34.30s，`public/cloud` 34.16s）
  - `pnpm build:nas` → `apps/web/dist-nas`；`node scripts/preflight-release.mjs nas` 通过
  - `bash nas/release.sh mynas` → 成功。NAS 端 `/api/health` = {"ok":true,"db":"/mnt/disk/qizhai/deploy/data/qizhai.db","web":"/mnt/disk/qizhai/deploy/web","usageBytes":65536}，首页 index=200，NAS git 提交 28493a1「deploy 2026-12-01_14:57:33」
  - `pnpm build:cloud` → `apps/web/dist-cloud`；`node scripts/preflight-release.mjs cloud` 通过
  - `bash cloud/publish.sh` → 成功。快照 `apps/web/deploy-site.bak/20261201-145910`，`dist-cloud` 与 `deploy-site` 各 101 文件 md5 全部一致（mismatch 0）
- 可复核产物：
  - NAS 备份 `/mnt/disk/qizhai/backups/qizhai-20261201-145658.db`（与旧 `qizhai-20261129-214511.db` 并存）；`deploy/data/qizhai.db` 仍在（32768 字节，-wal/-shm 正常）
  - NAS `deploy/web/build-info.json` = {"variant":"nas","channel":"nas","version":"2.6.0","sha":"57250c6","builtAt":"2026-12-01T06:56:55.947Z"}
  - 入口指纹：本地 `dist-nas` 与线上首页同指 `assets/index-Dy48c0ah.js`（线上 HTTP 200）；云端产物 `assets/index-lXOAWWRc.js`
  - 内容隔离：NAS 产物含 9 个 `computerorg:topic:chN`、6 个 `sqlserver:topic:*`、17 处 `banks/computerorg/*.png` 引用；云产物三项计数全为 0
  - 三条分支树中 `web-v2/apps/web/src/data` 只剩 `banks.ts` / `demoBank.ts` / `personalBanks.stub.ts`，`web-v2/apps/web/public/banks` 无跟踪文件
  - NAS 学习记录未丢：`/api/kv/keys` 仍列 `attempt:sqlserver:*`、`progress:sqlserver:*`（题库标识保持原样，无需迁移旧键）
- 未验证项：
  - 云端未上传：`workbuddy_sites_deploy` 是 WorkBuddy 客户端内置 connector-proxy MCP server 的工具（`app.asar.unpacked/node_modules/@genie/agent-harness/cli/dist-server/6340.cjs` 的 `WORKBUDDY_BUNDLED_MCP_SERVERS`），没有独立 CLI 入口；打包 CLI `cli/dist/codebuddy-lite-wb.mjs` 无 deploy/sites 子命令且未登录（提示 `Authentication required`），本机启动 `WorkBuddy.exe` 各种方式均失败（进程存活数 0、`~/.workbuddy` 无新日志）。因此本会话没有可用发布通道，需在 WorkBuddy 客户端内发布后回填 sharecode 与线上指纹
  - 历史提交中的旧题库未改写（方案步骤 10，需拍板；当前按「从本版本起不再包含」执行）

## NAS 回滚演练（2026-12-01）

按 `docs/双版本发布方案.md` §4.6 在 NAS 真机上完整演练一次回滚并复原，探测命令全部在 NAS 上执行。

- 命令与结果（SSH `mynas`）：
  - 回滚：`git checkout 18e4284 -- deploy` → `systemctl --user restart qizhai.service` → 入口指纹由 `assets/index-Dy48c0ah.js` 变为 `assets/index-DRiNsmB_.js`，该入口 HTTP 200，`/api/health` ok，服务 active（MainPID 233592）
  - 复原：`git checkout 28493a1 -- deploy` → 重启 → 入口指纹回到 `assets/index-Dy48c0ah.js`，首页 200，服务 active（MainPID 233629）
  - 复位：NAS 仓库 `git status --porcelain` 0 行、`HEAD=28493a1`、`deploy/web/assets` 88 个文件；`deploy/data/qizhai.db` 的 md5 全程未变（`69710d50f23ae61361dc7e42fef2b7e3`）
- 停机时长：`systemctl --user restart` 到 `/api/health` 恢复 200 实测 1091ms（整次 restart 墙钟 1157ms），进程由 233629 换成 238507；重启后局域网与 Tailscale 访问地址均返回 200（个人环境地址按隔离规则不入公开仓库）
- 数据未受影响：`git ls-files deploy/data` 计数 0（数据目录不入库），演练不触碰 `backups/` 中的数据库快照；学习记录键（`attempt:sqlserver:*`、`progress:sqlserver:*`）在回滚与复原后仍在
- 未验证项：无。本次是实际执行的演练，不是纸面推演；代价是线上 8899 两次重启，合计约 2.3 秒中断。

## 依赖梳理与分层解耦（2026-12-25）

- 范围：`web-v2` 当前产品源码（`apps/web/src`、`packages/*/src`，扫描时 188 个 `.ts/.tsx`，其中生产文件 128 个；构建期生成 4 个被 `.gitignore` 忽略的 `personalBanks.generated/` 文件后复扫为 192 / 生产 130，结论不变）；用临时脚本读取 `import` / `export ... from` / 动态 `import()` / `require` 并解析相对路径与 `@quiz/*`，未解析导入 0 条。旧版 `题库网页/`、`sdk.js` 不在构建范围，未改动。
- 改动：错因枚举 `ERROR_CAUSES` 唯一来源移到 `@quiz/core` 的 `schema.ts`，`review/types.ts` 改为从契约层导入并原样转出；`cloud/useAutoSync` 移入 `platform/`（组件与测试同步移动，只改导入/mock 路径），`App.tsx` 改从 `platform/useAutoSync` 导入。未改 `package.json`、`pnpm-lock.yaml`、依赖版本、业务逻辑与对外导出。
- 命令与结果：`cd web-v2 && pnpm verify` → **exit 0**。
  - `check:boundaries`：PASS，扫描 60 个 core 源文件，依赖仅 zod。
  - `check:extension`：6 项 PASS（扫描 77 个文件，排除 29 个测试文件）。
  - `check:tokens`：PASS（扫描 2 个 CSS 文件）。
  - `build`：`packages/core`、`platform`、`content`、`platform/web`、`data` 的 `tsc` 全部 Done；`apps/web` 的 `tsc --noEmit && vite build` 通过（161 modules）。
  - `test`：core 23 文件 / 221 用例、platform/web 2 / 33、data 7 / 48、apps/web 29 / 188（含构建期生成的个人题库测试 2 文件 / 14 用例），合计 61 文件 / 490 用例全过。
- 依赖扫描（改动后）：包级仍为 DAG；按目录聚合的生产模块环 0（改动前 2 组：`core/schema ↔ core/review`、`web/account ↔ web/cloud ↔ web/platform`）；文件级环 0。仅测试文件引入的 3 组环保留：`core/practice ↔ core/questions`（`legacy-parity.test.ts` 导入 practice）、`core/index ↔ core/records`（`attempt.test.ts` 导入包入口）、`App.tsx ↔ features/exam ↔ routePrefetch.ts`（`exam.test.tsx` 导入 `App`）。
- 未验证项：未做真实浏览器手测与 NAS / 云环境发布验证；本轮只跑质量门与静态依赖扫描。`AccountCard`、`CloudBankCard`、`MePage` 等界面直连账号/云适配器的跨层调用按风险评估保留，未在本次改写；报告见归档 `依赖分层解耦报告-20261225.md`。

### 补充验证：真实浏览器与发布通道检查（2026-12-25）

- **真实浏览器手测（已通过）**：用本机 Chrome（headless，CDP 驱动）打开本轮改动后构建的普通产物 `http://127.0.0.1:4173/`（`vite preview`），脚本 `.dsh-progress/browser-smoke.mjs`，结果 `.dsh-progress/browser-smoke-result.json`，截图 `.dsh-progress/browser-smoke-01-home.png` ~ `04-me-after-import.png`。
  - 启动：标题「题斋」、侧栏六个入口（学习/题库/刷题/模考/复习/我的）齐全，IndexedDB 可用，Service Worker 已接管首屏。
  - 六个入口逐个点击，hash 与 `aria-current` 对应，空库提示与「我的」页本机账号卡片正常渲染。
  - 在「我的 → 导入题库」选入 12 题演示题库 JSON：预览显示「六题型演示题库（demo-bank.json）· 12 道题 · 2 个知识点」，点「确认导入」后提示「已导入题库「六题型演示题库」」，侧栏题库名更新；题库页命中 12 题并显示题干「下列哪个是 HTTP 的默认端口？」。
  - 刷新页面后仍为「六题型演示题库」、`1 个题库 · 0/12 题`，证明真实 IndexedDB 落库与恢复；刷题/复习页正常渲染，无白屏。
  - 全流程 41 个网络请求：云相关请求 0、失败请求 0；控制台错误 0、未捕获异常 0（本机非云域名下 `useAutoSync` 不触发云请求）。
- **发布变体构建（通过）**：`pnpm build:nas` exit 0，产物 `apps/web/dist-nas`，入口 `assets/index-oTRzwvN7.js`，`build-info.json` 版本 2.6.0、sha `aef8b59`；`pnpm build:cloud` exit 0，产物 `apps/web/dist-cloud`，入口 `assets/index-Cer9Bway.js`，版本 2.6.0、sha `aef8b59`。`aef8b59` 是当前 HEAD（含并发的侧栏修复提交），本轮解耦改动尚未提交，构建 sha 不含它的哈希。
- **发布前检查（未通过，属分支/工作区护栏）**：`pnpm preflight:nas` exit 1、`pnpm preflight:cloud` exit 1；日志 `.dsh-progress/preflight-nas.log`、`.dsh-progress/preflight-cloud.log` 中的失败项只有「当前分支 main，要求 personal/nas / public/cloud」与「工作区不干净」；未报个人数据泄漏、产物缺失或未登记 publishableKey。
- **NAS 只读复核**：`ssh mynas` 可连；`/api/health` 返回 `{"ok":true,"db":"/mnt/disk/qizhai/deploy/data/qizhai.db","web":"/mnt/disk/qizhai/deploy/web","usageBytes":5038080}`，服务 `qizhai.service` 状态 `active`，NAS 仓库当前部署提交 `aef8b59`（健康检查为只读，未触发备份/写入）。线上跑的是已提交的旧版本，**不包含本轮尚未提交的解耦改动**。
- **仍未验证**：本轮改动的 NAS / 云线上运行与真实云账号登录/同步；原因：发布脚本要求 `personal/nas` 或 `public/cloud` 分支且工作区干净，当前在 `main` 且有未提交改动，同时工作区存在并发提交，未执行提交、切分支或线上部署。归档补充记录 `依赖分层解耦验证补充-20261225.md`。

## 侧栏题库名溢出修复（2026-12-25）

- 定位：截图中红框圈住的是侧栏顶部品牌区 `.brand`，含字标、标题 `.brand-title`「题斋」与副标题 `.brand-sub`（当前题库名「嵌入式与接口技术 期末A卷（考纲逐题 26题）」）。线上原样实测（Chromium 148，视口 2560×1300）：`.sidebar` 宽 216px、右边界 x=216，`.brand` 位于 x=12、宽 191px、右边界 x=203；但其文本列宽 243.27px、右边界 x=297.27，超出侧栏右边框约 81px，`.sidebar.scrollWidth=297 > clientWidth=215`，题库名直接伸进右侧正文区。
- 根因：`.brand` 是横向 flex，包裹标题与副标题的文本列是 flex 子项，默认 `min-width:auto`，最小宽度取不换行题库名的完整宽度（约 243px），无法收缩到可用列宽（216 − 24 内边距 − 1 边框 − 34 字标 − 8 间距 = 149px）。`.brand-sub` 本身已声明 `overflow:hidden; text-overflow:ellipsis; white-space:nowrap`，但元素自身被文本列撑到 243px，省略号没有可触发的空间，于是整行溢出。
- 改动：仅 `web-v2/apps/web/src/styles.css` 在 `.brand` 规则后新增 5 行（1 行说明注释 + `.brand > div { min-width: 0; }`）。让文本列允许收缩到剩余宽度，继续沿用 `.brand-sub` 现有的单行省略号样式；未改 JSX 文案、字体、字号、配色、侧栏宽度或其他布局，未引入依赖。
- 验证：
  - `cd web-v2 && pnpm verify`：**exit 0**。`check:boundaries` / `check:extension` / `check:tokens` 通过，构建通过；各包测试全过：core 23 文件 / 221 用例、platform/web 2 / 33、data 7 / 48、apps/web 27 / 174，合计 59 文件 / 476 用例（本次改动只涉及 CSS，未增删用例）。
  - `pnpm build:nas`：**exit 0**；产物 `apps/web/dist-nas/assets/index-hMAB3SgU.css` 含压缩后的 `.brand>div{min-width:0}`。用本地静态服务托管该产物、`/api` 仅以只读 GET 镜像线上数据做预览（未改线上），Chromium 148 在 `/#/banks` 实测：`.sidebar` 216px，`scrollWidth=clientWidth=215`；`.brand` x=12、宽 191、右边界 203、`scrollWidth=191`；文本列 x=54、宽 149、右边界 203、`min-width:0px`；`.brand-title` 仍为 x=54、y=16、宽 149，字号 15px、颜色 `rgb(27, 26, 23)`；`.brand-sub` 为 x=54、y=35.5、宽 149、右边界 203，`clientWidth=149 < scrollWidth=243`，`overflow:hidden`、`text-overflow:ellipsis`、`white-space:nowrap` 保持，字号 12px、颜色 `rgb(114, 109, 98)` 不变，DOM 中仍是完整原文案；`.navitem.on` 仍为 x=12、y=112.3、宽 191、高 40，`.sidebar-foot` 仍为 x=12、y=1252.2、宽 191，与修复前一致；文档 `scrollWidth=clientWidth=2560`，无横向滚动。截图见 `docs/evidence/sidebar-brand-overflow-before.png`（线上原样）与 `docs/evidence/sidebar-brand-overflow-after.png`（修复后；本地构建产物与部署后线上截图的 SHA-256 均为 `7b0bd10a…`）。
  - 响应式复查（同一构建产物，Chromium 148）：1440 / 1366 / 1280 宽时副标题宽 149、右边界 203；1279 / 1024 宽时侧栏 200px，副标题宽 133、右边界 187；1023 / 861 宽时切为 72px 图标栏，标题与副标题按原规则 `display:none`；860 宽时侧栏整体隐藏。各宽度下侧栏 `scrollWidth=clientWidth`（215 / 199 / 71 / 0），`.brand` 不超出侧栏，相邻导航与底部进度均未错位，页面无横向溢出。
- NAS 部署（2026-12-25 15:08）：修复提交 `552b0d9` 已推送到 `origin/main`，`--no-ff` 合入 `personal/nas` 得到 `7739f69` 并推送；在独立的 `personal/nas` 工作区执行 `nas/release.sh mynas`，**exit 0**。分支护栏、工作区干净检查、`pnpm install --frozen-lockfile`、`pnpm verify`（边界 / 扩展点 / 颜色令牌 / 构建 / 测试 476 条）全部通过；发布前备份线上库到 `/mnt/disk/qizhai/backups/qizhai-20261225-150738.db`（450560 字节），既有备份未动。部署后线上 `/api/health` 为 `{"ok":true,...,"usageBytes":503808}`、首页 HTTP 200、`deploy/data/qizhai.db` 仍为 471040 字节且 `/api/kv/keys` 仍列出 `attempt:computerorg:*` 等学习记录，NAS 部署提交 `1430e78`、`git status --porcelain` 为空。线上入口指纹由 `index-Dy48c0ah.js` 变为 `index-BcYsFeyW.js`，新 CSS `assets/index-hMAB3SgU.css` HTTP 200（49948 字节）且含 `.brand>div{min-width:0}`。部署后再次用 Chromium 148 直接测线上 `/#/banks`：侧栏 216px、`scrollWidth=clientWidth=215`，副标题 x=54、宽 149、右边界 203、`clientWidth=149 < scrollWidth=243`，标题、导航、底部进度坐标与修复前一致，无横向溢出；线上截图与上述修复后截图哈希一致。
- 未验证项：未做真机与其他浏览器视觉回归（仅 Chromium 148），未单独截图暗色模式（改动只涉及宽度收缩，不涉及颜色规则）。

## 依赖分层解耦：合入发布分支并上线 NAS（2026-12-25 15:37）

- 提交：`main` 上提交 `244da0a`（`refactor(web): 断开核心契约与平台集成层的循环依赖`，6 个文件），以 `--no-ff` 合入 `personal/nas` 得合并提交 `e8edb13`。
- 发布过程：在 `personal/nas` 分支、工作区干净状态下执行 `bash nas/release.sh mynas`。前两次尝试因 Tailscale 走 DERP 中继时出现抖动，在 `[3/6] 上传前端` 处 SSH 超时（退出码 255）；线上未受影响（`deploy/web` 仍为旧版本，`qizhai.service` 为 `active`）。第三次使用临时 PATH 包装 `ssh` 增加保活容忍（`ServerAliveInterval=15`、`ServerAliveCountMax=60`、`ConnectTimeout=15`、`ConnectionAttempts=8`），未改项目脚本，执行 **exit 0**。成功日志：`.dsh-progress/release-nas-resilient.log`。
- 发布步骤结果：分支护栏通过 → 工作区干净 → `pnpm install --frozen-lockfile`（锁文件未变）→ `pnpm verify` 通过（边界扫描 60 个 core 源文件、依赖仅 zod；扩展点 6 项 PASS；颜色令牌扫描 2 个 CSS；5 个包 `tsc` 与 web 的 `vite build` 通过，161 modules；测试 core 23 文件/221 条、platform/web 2/33、data 7/48、apps/web 27/174，合计 59 文件/476 条全部通过）→ 备份线上数据库 → `pnpm build:nas`（注入 2 个个人题库 computerorg、sqlserver，163 modules）→ 上传前端、服务端并同步源码快照 → 重启服务并自检 → NAS 仓库自动提交。
- 数据库备份：`/mnt/disk/qizhai/backups/qizhai-20261225-153648.db`（450560 字节）；既有备份 `qizhai-20261225-151744.db`、`qizhai-20261225-before-embedded.db`、`qizhai-20261225-150738.db` 未动。
- 上线核验（部署后只读）：`/api/health` → `{"ok":true,"db":"/mnt/disk/qizhai/deploy/data/qizhai.db","web":"/mnt/disk/qizhai/deploy/web","usageBytes":503808}`；首页 HTTP 200；`qizhai.service` 为 `active`；`deploy/web/build-info.json` 为 variant `nas` / version `2.6.0` / sha `e8edb13` / builtAt `2026-12-25T07:36:40.135Z`；入口指纹 `assets/index-DpaIJpPP.js` 与本地 `dist-nas` 一致；NAS 仓库部署提交 `4f93ff3 deploy 2026-12-25_15:37:20`，`git status --porcelain` 为空；`deploy/data/qizhai.db` 仍为 471040 字节，`/api/kv/keys` 仍列出 `attempt:computerorg:*` 等学习记录。
- 线上真实浏览器只读走查（Chrome headless）：打开 `http://100.102.135.112:8899/`，标题「题斋」、六个入口齐全，当前题库「嵌入式与接口技术 期末A卷（考纲逐题 26题）」，侧栏「4 个题库 · 0/26 题」；切到「题库」显示命中 26 题与知识点/标签筛选项，题库切换列出「计算机组成原理期末题库（102）」「SQL Server 期末全题型题库（54）」「嵌入式与接口技术 期末A卷（考纲逐题 26题）（26）」「大学英语B 期末题库（2026-12-15）（108）」。41 个网络请求均为本地静态资源与 `/api/kv*`，失败请求 0、控制台错误 0、未捕获异常 0。证据：`.dsh-progress/nas-live-home.png`、`.dsh-progress/nas-live-banks.png`、`.dsh-progress/nas-live-result.json`。
- 未验证 / 未做：真实云账号登录与云同步（NAS 个人版无登录，云版未发布）；`main` 的 `244da0a` 与 `personal/nas` 的 `e8edb13` 仅在本地提交，未推送到 `origin`（未执行 push）。上线后仅做只读访问，未在线上新增或修改学习记录。
