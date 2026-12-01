# F:\001\刷题 工作区指令

> 本工作区的常驻指令。项目自身的构建、测试和目录约定以根目录 `README.md` 与各子目录说明为准，本文件不复制它们。

## 硬约束（每次改代码都适用，正文见 `docs/工程规则.md`）

- **过质量门才能合、才能发**：`cd web-v2 && pnpm verify`（边界 + 扩展点 + 颜色令牌 + 构建 + 测试）必须退出码 0。跑不过就停下报告，不改检查脚本让它变绿。
- **新依赖必须写 ADR**：在 `web-v2/docs/` 下按现有命名新建一份 `ADR-NNNN-<主题>.md`（参照 `ADR-0007-passages-cloze.md`），写清为什么不用现成方案、开源协议能否商用、不选它会怎样。没有 ADR 的新依赖，Review 直接打回。
- **验收必须带证据**：改完在 `web-v2/docs/acceptance.md` 记一条——操作路径、可复核产物（截图 / 命令输出 / 测试名）、未验证项。没有证据的「已完成」不算完成。

## 交付物归档（F:\001\归档）

- 任务完成后的交付物（报告、方案、成品文件、结果数据、可复用脚本、网页成品）写到 F:\001\归档\项目\题斋\ 下已有分类目录，不在工作目录根新开交付文件。
- 归档只收完成态交付物；过程材料、源码、依赖、模型权重、缓存、草稿留在本工作目录。
- 分类以 F:\001\归档\项目\题斋\00-索引.md 为准；没有合适分类时先建目录并补索引，再写文件。
- 归档内不改写既有文件；重名时用 -YYYYMMDD 后缀保存新版本，不覆盖。
- 单个交付物超过 50 MB 先问用户，不自行复制。

## 知识库（F:\wiki，必读）

`F:\wiki` 是用户的私人知识库，也是"关于用户本人"的唯一权威来源；事实源是 NAS `/mnt/disk/wiki`，本机这份是 Syncthing 同步副本。本目录不存知识副本。

- 先查再答：问题涉及用户本人、设备/环境、配置、历史、项目状态、金额/次数/进度/待办，或要给判断与建议时，先检索知识库，不凭印象、常识或旧会话结论作答。
- 检索顺序：`F:\wiki\AGENTS.md` → `F:\wiki\wiki\index.md` → 分类 `index.md` → `wiki\pages\` 最具体那页；设备参数看 `00系统规则\TOOLS.md`；判断类先读 `wiki\pages\personal\judgment-lines.md`、`corrections.md`；历史细节看 `wiki\pages\records\daily\`。本机副本只用于快查；以 NAS 操作为主的目录按该目录既有规则走 NAS，两边不一致时以 NAS 为准。
- 查不到就说"知识库里没有记录"，然后问用户；推断必须标 `推断`。引用给绝对路径。
- 金额、次数、进度、待办用 `F:\wiki\工具\` 下脚本重算，不心算、不搜每日记录推算。
- 写回只按 `F:\wiki\00系统规则\规则\写入规则.md`；完整细则见 `F:\wiki\00系统规则\规则\工作目录接入规则.md`。本目录不写知识、不建第二份副本。

## 本目录补充

- 题库、题目解析、错题与踩坑结论，任务收尾按上文写回口径进 `F:\wiki`；本目录内不建第二套知识库或日志。
- 动代码前先读 `README.md` 和相关子目录说明，按现有结构改，不新建平行目录。

## 两个版本、两条发布线

- `main` 是共享主线，功能代码只写一遍；`personal/nas`（NAS 个人版）与 `public/cloud`（WorkBuddy 云公开版）是两条长期发布分支。
- 合并单向 main → 发布分支，发布分支不回灌 main；两条发布脚本都检查当前分支，不符即退出。
- 个人题库、个人环境与内网地址只在个人层 `<PERSONAL_LAYER_DIR>`（本机私有 git，不推远端），不进公开仓库、不进云版产物。
- 构建变体：`pnpm build:nas` → `apps/web/dist-nas`；`pnpm build:cloud` → `apps/web/dist-cloud`；两个产物目录互不重叠。
- 发布前必须过 `pnpm preflight:nas` / `pnpm preflight:cloud`（分支、工作区、产物、个人数据扫描）。
- 方案全文见本机工作区 `web-v2/docs/双版本发布方案.md`（含个人环境信息，不入库）。

## NAS 部署（web-v2/nas）

- 个人自用无登录版：**在 `personal/nas` 分支发布**；部署到 NAS `/mnt/disk/qizhai`，数据在 `deploy/data/qizhai.db`（SQLite，本地）。
- 改完代码后在 `F:\001\刷题\web-v2` 执行完整流程：
  - 质量门：`pnpm verify`（等价于 `check:boundaries` + `check:extension` + `check:tokens` + `build` + `test`），不再分开跑三段；
  - 一键发布：`bash nas/release.sh mynas`（分支护栏 + 工作区干净检查 + `pnpm verify` + 备份 `deploy/data/qizhai.db` 到 `backups/` + `pnpm build:nas` 构建 + 上传 + 重启 + `/api/health` 自检 + NAS git 自动提交）；
  - 验收：`/api/health` ok、首页 200、`deploy/data/qizhai.db` 仍在且数据未丢。
- 前端必须带 `VITE_STORAGE_MODE=nas` 构建（`pnpm build:nas` 负责）；普通构建是登录版，禁止部署到 NAS。
- 不把登录、账号、云同步重新引入 NAS 模式；NAS 数据只落本地 SQLite。
- 回档：NAS 上 `/mnt/disk/qizhai` 是 git 仓库，`git checkout <commit> -- deploy` 后重启 `qizhai.service`（详见 `web-v2/nas/README.md`）。
- 任何一步失败就停下并报告失败点，不手工绕过。

