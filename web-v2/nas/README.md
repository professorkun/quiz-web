# 题斋 NAS 部署

个人自用部署：没有登录、没有云端账号，题库与学习记录都写在 NAS 本地 SQLite 里。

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

`release.sh` 先跑质量门（`pnpm -r build` → `typecheck` → `test`），
再调用 `deploy.sh`：构建 `VITE_STORAGE_MODE=nas` 前端 → 上传 `deploy/web` → 上传服务端 →
同步源码到 `src/` → 重启服务 → 请求 `/api/health` 自检 → NAS git 自动提交。

只重建并推送（跳过质量门）时可以单独跑 `bash nas/deploy.sh mynas`，不建议日常这么用。

## 回滚

NAS 上的项目目录是 git 仓库，`nas/deploy.sh` 每次成功后自动提交一次：

```bash
cd /mnt/disk/qizhai
git log --oneline
git checkout <commit> -- deploy
export XDG_RUNTIME_DIR=/run/user/$(id -u)
systemctl --user restart qizhai.service
```

## 备份

数据库就是 `deploy/data/qizhai.db`（WAL 模式下还有 `-wal`、`-shm`）。
停机后复制这三个文件即可；运行中备份请用 `sqlite3 qizhai.db ".backup backup.db"`。

## 访问

- 局域网：`http://192.168.31.144:8899/`
- Tailscale：`http://100.102.135.112:8899/`

## 安全

这个服务**没有认证**，能连到该端口的人都能读写你的题库与记录。
它只适合家庭局域网 / 私有 Tailscale 网络，不要暴露到公网。
如需公网访问，请在前面加一层带认证的反向代理（如 Caddy + basic auth）。
