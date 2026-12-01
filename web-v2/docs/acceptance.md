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
