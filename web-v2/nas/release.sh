#!/usr/bin/env bash
# 一键质量门 + 备份 + 部署到 NAS。在本项目 web-v2 目录执行：
#   bash nas/release.sh [ssh主机别名] [NAS项目目录]
#
# 与旧版的差别：质量门改成 pnpm verify（含边界 / 扩展点 / 颜色令牌检查），
# 部署前要求工作区干净，部署前先把线上数据库备份到 NAS 的 backups/ 下。
set -euo pipefail

SSH_HOST="${1:-mynas}"
ROOT="${2:-/mnt/disk/qizhai}"
# NAS 版只在 personal/nas 分支发布；用 EXPECTED_BRANCH 可临时覆盖。
EXPECTED_BRANCH="${EXPECTED_BRANCH:-personal/nas}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "${HERE}/.." && pwd)"
cd "${REPO}"

echo "[0/5] 分支护栏：NAS 版必须在 ${EXPECTED_BRANCH} 分支发布"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ "${BRANCH}" != "${EXPECTED_BRANCH}" ]; then
  echo "当前分支是 ${BRANCH}，请切到 ${EXPECTED_BRANCH} 再发布。"
  exit 1
fi

echo "[1/5] 工作区必须干净（未提交的改动不进发布）"
DIRTY="$(git status --porcelain -- . || true)"
if [ -n "${DIRTY}" ]; then
  echo "以下改动还没提交，先提交或撤销再来发布："
  echo "${DIRTY}"
  exit 1
fi

echo "[2/5] 安装依赖（锁文件未变则复用）"
pnpm install --frozen-lockfile --reporter=append-only 2>&1 | tail -3

echo "[3/5] 质量门：pnpm verify"
pnpm verify

echo "[4/5] 备份线上数据库到 ${ROOT}/backups/"
ssh "${SSH_HOST}" "ROOT='${ROOT}' bash -s" <<'REMOTE'
set -euo pipefail
DB="${ROOT}/deploy/data/qizhai.db"
if [ ! -f "${DB}" ]; then echo "没有数据库，跳过备份"; exit 0; fi
mkdir -p "${ROOT}/backups"
OUT="${ROOT}/backups/qizhai-$(date +%Y%m%d-%H%M%S).db"
node --experimental-sqlite -e "
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(process.argv[1]);
  db.exec(\"VACUUM INTO '\" + process.argv[2] + \"'\");
  db.close();
" "${DB}" "${OUT}"
ls -l "${OUT}"
ls -1t "${ROOT}"/backups/qizhai-*.db | tail -n +11 | xargs -r rm -f
REMOTE

echo "[5/5] 构建 NAS 版并部署"
bash "${HERE}/deploy.sh" "${SSH_HOST}" "${ROOT}"
