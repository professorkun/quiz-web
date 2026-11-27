#!/usr/bin/env bash
# 一键质量门 + 部署到 NAS。在本项目 web-v2 目录执行：
#   bash nas/release.sh [ssh主机别名] [NAS项目目录]
set -euo pipefail

SSH_HOST="${1:-mynas}"
ROOT="${2:-/mnt/disk/qizhai}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "${HERE}/.." && pwd)"
cd "${REPO}"

echo "[1/4] 安装依赖（锁文件未变则复用）"
pnpm install --frozen-lockfile --reporter=append-only 2>&1 | tail -3

echo "[2/4] 构建全部 workspace 包"
pnpm -r build 2>&1 | tail -8

echo "[3/4] 类型检查与测试"
pnpm -r --if-present typecheck
pnpm -r --if-present test

echo "[4/4] 构建 NAS 版并部署"
bash "${HERE}/deploy.sh" "${SSH_HOST}" "${ROOT}"
