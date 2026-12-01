# WorkBuddy 云公开版发布

这一目录只放云公开版的发布脚本。NAS 个人版走 `web-v2/nas/`。

## 前提

- 分支必须是 `public/cloud`（脚本自己会检查，不符直接退出）。
- 工作区必须干净。
- `pnpm verify` 必须全绿。
- 每轮都要重新取得用户发布同意：上一轮的同意不延续。

## 流程

```bash
cd <仓库根目录>/web-v2
bash cloud/publish.sh
```

脚本会依次做：分支护栏 → 工作区干净检查 → `pnpm verify` → `pnpm build:cloud`
（产物在 `apps/web/dist-cloud`）→ 快照旧 `deploy-site` 到 `apps/web/deploy-site.bak/<时间戳>`
→ 把新产物同步进 `apps/web/deploy-site` → 跑 `scripts/preflight-release.mjs cloud`
→ 打印入口指纹与 `workbuddy_sites_deploy` 的参数。

## 云端上传

真正的上传由 `workbuddy_sites_deploy` 完成，参数：

```
directory=apps/web/deploy-site
language=static
domainPrefix=quiz-web
appId=wbapp_g64vX7uZdYwdm0BJTVINDk
userAskedToPublish=true
```

## 发布后校验

1. 记下本次新的 sharecode（每次发布都会变）。
2. `curl --compressed "https://wbapp-g64vx7uzdywdm0bjtvindk.app.workbuddy.host/?sharecode=<sharecode>"`
   取首页引用的 `assets/index-*.js`。
3. 与脚本打印的本地指纹比对，必须一致。
4. 直接 curl 线上 `assets/*.js` 不带 sharecode 会 403，带上才 200——这是正常的。

## 回滚

把 `apps/web/deploy-site.bak/<时间戳>` 复制回 `apps/web/deploy-site`，
再用同一组参数重新发布一次。
