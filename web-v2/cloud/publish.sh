#!/usr/bin/env bash
# WorkBuddy 云公开版发布准备脚本。
#
#   bash cloud/publish.sh
#
# 步骤：分支护栏 → 工作区干净 → pnpm verify → 构建 dist-cloud →
#       快照 deploy-site → 同步 deploy-site → 发布前检查 + 指纹。
#
# 真正的云端上传由 workbuddy_sites_deploy 完成（shell 里调不到该工具），
# 且每轮都要重新取得用户发布同意；发布后必须取新的 sharecode 再校验线上产物。
set -euo pipefail

EXPECTED_BRANCH="${EXPECTED_BRANCH:-public/cloud}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "${HERE}/.." && pwd)"
cd "${REPO}"

APP_ID="wbapp_g64vX7uZdYwdm0BJTVINDk"
DOMAIN_PREFIX="quiz-web"
STAMP="$(date +%Y%m%d-%H%M%S)"

echo "[1/6] 分支护栏：云版只能在 ${EXPECTED_BRANCH} 发布"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ "${BRANCH}" != "${EXPECTED_BRANCH}" ]; then
  echo "当前分支是 ${BRANCH}，请切到 ${EXPECTED_BRANCH} 再发布。"
  exit 1
fi

echo "[2/6] 工作区必须干净"
DIRTY="$(git status --porcelain -- . || true)"
if [ -n "${DIRTY}" ]; then
  echo "${DIRTY}"
  echo "先提交或撤销这些改动再来发布。"
  exit 1
fi

echo "[3/6] 质量门：pnpm verify"
pnpm verify

echo "[4/6] 构建云版（dist-cloud）"
pnpm build:cloud

echo "[5/6] 快照 deploy-site 并同步新产物"
DEPLOY_SITE="${REPO}/apps/web/deploy-site"
BAK="${DEPLOY_SITE}.bak/${STAMP}"
mkdir -p "${BAK}" "${DEPLOY_SITE}"
if [ -d "${DEPLOY_SITE}" ]; then
  cp -a "${DEPLOY_SITE}/." "${BAK}/" 2>/dev/null || true
fi
rm -rf "${DEPLOY_SITE:?}"/*
cp -a "${REPO}/apps/web/dist-cloud/." "${DEPLOY_SITE}/"

echo "[6/6] 发布前检查与指纹"
node "${REPO}/scripts/preflight-release.mjs" cloud
FINGERPRINT="$(grep -o 'assets/index-[^"]*\.js' "${DEPLOY_SITE}/index.html" | head -1 || true)"
echo "入口指纹：${FINGERPRINT}"
echo "回滚快照：${BAK}"
echo
echo "接下来调用 workbuddy_sites_deploy，参数："
echo "  directory=${DEPLOY_SITE}"
echo "  language=static"
echo "  domainPrefix=${DOMAIN_PREFIX}"
echo "  appId=${APP_ID}"
echo "  userAskedToPublish=true"
echo
echo "发布后校验：取新的 sharecode，"
echo "  curl --compressed 'https://${DOMAIN_PREFIX}.app.workbuddy.host/?sharecode=<sharecode>'"
echo "比对首页引用的 assets/index-*.js 是否与上面指纹一致；"
echo "线上 assets/*.js 不带 sharecode 会返回 403，带上才 200。"
