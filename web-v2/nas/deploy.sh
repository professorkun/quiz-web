#!/usr/bin/env bash
# 本机执行：把 NAS 版前端与服务端推送到 NAS，重启服务并自检。
#
#   bash nas/deploy.sh [ssh主机别名] [NAS项目目录]
#
# 前提：本机已能 ssh 到 NAS；NAS 上 Node >= 22.5；服务单元已安装一次
#       （见 nas/README.md 的「首次安装」）。
set -euo pipefail

SSH_HOST="${1:-mynas}"
ROOT="${2:-/mnt/disk/qizhai}"
# NAS 版只在 personal/nas 分支发布；用 EXPECTED_BRANCH 可临时覆盖。
EXPECTED_BRANCH="${EXPECTED_BRANCH:-personal/nas}"
OUT_DIR="${OUT_DIR:-dist-nas}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "${HERE}/.." && pwd)"

echo "[1/6] 分支护栏：NAS 版必须在 ${EXPECTED_BRANCH} 分支发布"
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [ "${BRANCH}" != "${EXPECTED_BRANCH}" ]; then
  echo "当前分支是 ${BRANCH}，请切到 ${EXPECTED_BRANCH} 再发布。"
  exit 1
fi

echo "[2/6] 构建 NAS 版前端（pnpm build:nas → apps/web/${OUT_DIR}）"
cd "${REPO}"
pnpm build:nas

echo "[3/6] 上传前端到 ${SSH_HOST}:${ROOT}/deploy/web"
tar czf - -C "apps/web/${OUT_DIR}" . | ssh "${SSH_HOST}" "
  set -e
  mkdir -p '${ROOT}/deploy/web.new'
  rm -rf '${ROOT}/deploy/web.new'/* 2>/dev/null || true
  tar xzf - -C '${ROOT}/deploy/web.new'
  if [ -d '${ROOT}/deploy/web' ]; then rm -rf '${ROOT}/deploy/web.old'; mv '${ROOT}/deploy/web' '${ROOT}/deploy/web.old'; fi
  mv '${ROOT}/deploy/web.new' '${ROOT}/deploy/web'
  rm -rf '${ROOT}/deploy/web.old'
"

echo "[4/6] 上传服务端与部署说明"
tar czf - -C "${HERE}" server.mjs README.md | ssh "${SSH_HOST}" "
  set -e
  rm -rf /tmp/qizhai-upload
  mkdir -p /tmp/qizhai-upload
  tar xzf - -C /tmp/qizhai-upload
  install -m 644 /tmp/qizhai-upload/server.mjs '${ROOT}/deploy/server.mjs'
  install -m 644 /tmp/qizhai-upload/README.md '${ROOT}/README.md'
  rm -rf /tmp/qizhai-upload
"

echo "[5/6] 同步源码快照到 ${SSH_HOST}:${ROOT}/src/web-v2"
tar czf - --exclude=node_modules --exclude=dist --exclude=.vite --exclude=coverage --exclude=.git --exclude='*.log' -C "${REPO}" . | ssh "${SSH_HOST}" "
  set -e
  mkdir -p '${ROOT}/src/web-v2.new'
  rm -rf '${ROOT}/src/web-v2.new'/* '${ROOT}/src/web-v2.new'/.[!.]* 2>/dev/null || true
  tar xzf - -C '${ROOT}/src/web-v2.new'
  rm -rf '${ROOT}/src/web-v2.old'
  if [ -d '${ROOT}/src/web-v2' ]; then mv '${ROOT}/src/web-v2' '${ROOT}/src/web-v2.old'; fi
  mv '${ROOT}/src/web-v2.new' '${ROOT}/src/web-v2'
  rm -rf '${ROOT}/src/web-v2.old'
"

echo "[6/6] 重启服务并自检"
ssh "${SSH_HOST}" "
  set -e
  export XDG_RUNTIME_DIR=/run/user/$(id -u)
  systemctl --user restart qizhai.service
  sleep 1
  curl -fsS http://127.0.0.1:8899/api/health
  echo
  curl -s -o /dev/null -w 'index=%{http_code}\n' http://127.0.0.1:8899/
"

echo "[7/7] 提交 NAS git 仓库"
ssh "${SSH_HOST}" "cd '${ROOT}' && { git rev-parse --is-inside-work-tree >/dev/null 2>&1 || (git init -q -b main && git config user.name kun && git config user.email kun@nas); } && git add -A && if git diff --cached --quiet; then echo '无变更可提交'; else git commit -q -m \"deploy \$(date +%Y-%m-%d_%H:%M:%S)\" && git log --oneline -1; fi"

echo "完成：http://${SSH_HOST}:8899/"
