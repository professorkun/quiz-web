# 题斋 NAS 部署

个人自用部署：没有登录、没有云端账号，题库与学习记录都写在 NAS 本地 SQLite 里。

这个版本在 `personal/nas` 分支上发布；公开版走 `public/cloud` 分支，产物与脚本互不重叠。

## 目录

```
/mnt/disk/qizhai/
├── deploy/
│   ├── server.mjs       # 静态站点 + SQLite 键值 API（零依赖）
│   ├── web/             # 前端构建产物
│   └── data/qizhai.db   # 数据（不进 git）
├── src/web-v2/          # 源码快照（便于回档与排查）
├── README.md
└── .gitignore
```

## 首次安装

在 web-v2 根目录执行（本机能 ssh 到 NAS）：

```bash
tar czf - -C nas qizhai.service | ssh mynas 'mkdir -p ~/.config/systemd/user && tar xzf - -C ~/.config/systemd/user'
ssh mynas 'mkdir -p /mnt/disk/qizhai/deploy/{web,data} && export XDG_RUNTIME_DIR=/run/user/$(id -u) && systemctl --user daemon-reload && systemctl --user enable --now qizhai.service'
bash nas/deploy.sh mynas
```

服务以 kun 的用户级 systemd 运行（已开启 linger，开机自启）。

## 日常更新（本机执行）

```bash
cd web-v2
bash nas/release.sh mynas
```

`release.sh` 五步，任一步失败即停：

0. 分支护栏：必须在 `personal/nas` 分支上（2026-11-25 曾因用错分支线导致线上美化消失）；
1. 工作区必须干净（有未提交改动就拒绝发布，避免把半成品推上线）；
2. `pnpm install --frozen-lockfile`；
3. 质量门 `pnpm verify`（边界 + 扩展点 + 颜色令牌 + 构建 + 测试，与本地合入用同一条命令）；
4. 备份线上数据库到 `${ROOT}/backups/qizhai-<时间戳>.db`（用 `node --experimental-sqlite` 的 `VACUUM INTO`，运行中备份不锁库；只保留最近 10 份）；
5. 调用 `deploy.sh`：构建 NAS 版前端（`pnpm build:nas`，产物在 `apps/web/dist-nas`，带 `VITE_STORAGE_MODE=nas` 与个人题库）→ 上传 `deploy/web` → 上传服务端 →
   同步源码到 `src/` → 重启服务 → 请求 `/api/health` 自检 → NAS git 自动提交。

只重建并推送（跳过质量门）时可以单独跑 `bash nas/deploy.sh mynas`，不建议日常这么用。

## 回滚

NAS 上的项目目录是 git 仓库，`nas/deploy.sh` 每次成功后自动提交一次。回滚前先按上一节备份数据库，
再回退产物；回退后必须重跑一次 `curl -fsS http://127.0.0.1:8899/api/health` 与首页状态码，确认不是「服务起来了但接口挂了」：

```bash
cd /mnt/disk/qizhai
git log --oneline
git checkout <commit> -- deploy
export XDG_RUNTIME_DIR=/run/user/$(id -u)
systemctl --user restart qizhai.service
```

## 备份

数据库就是 `deploy/data/qizhai.db`（WAL 模式下还有 `-wal`、`-shm`）。

- **每次发布自动备份**：`release.sh` 第 4 步把当前库写到 `backups/qizhai-<时间戳>.db`，只保留最近 10 份。
- **手工备份**（运行中，不锁库）：`node --experimental-sqlite -e "const{DatabaseSync}=require('node:sqlite');const d=new DatabaseSync('deploy/data/qizhai.db');d.exec(\"VACUUM INTO 'backups/manual.db'\");d.close()"`。NAS 上没有装 `sqlite3` 命令行，不要照抄 `.backup` 写法。
- **恢复**：停服务 → 把备份文件复制回 `deploy/data/qizhai.db`（同时删掉 `-wal`、`-shm`）→ 起服务 → 打开页面确认题库与记录还在。

## 访问

访问地址写在本机私有文件 `nas/README.local.md`（已 gitignore，不入库）：

- 局域网地址与 Tailscale 地址各一行，形如 `http://<局域网IP>:8899/`
- 该文件只在个人机上维护，仓库里不保留真实地址

## 安全

这个服务**没有认证**，能连到该端口的人都能读写你的题库与记录。
它只适合家庭局域网 / 私有 Tailscale 网络，不要暴露到公网。
如需公网访问，请在前面加一层带认证的反向代理（如 Caddy + basic auth）。
