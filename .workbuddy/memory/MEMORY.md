# 项目长期记忆

## 技术约定

- 项目数据库已整体切换为 **MySQL 8.4**。后端包运行时使用 `mysql2`，SQLite/PostgreSQL 运行时适配器已移除；`backend/.data/matchday.sqlite` 仅作为一次性迁移来源保留。旧 SQLite 数据可通过 `pnpm backend:migrate` 导入 MySQL。
- 后端数据库连接通过 `backend/.env.local` 中的 `DATABASE_URL` 提供；该文件被 Git 忽略，不记录真实密码。
- 数据来源仍遵守项目规则：只使用已授权的官方结构化 JSON API、本地缓存和用户提供的数据，不抓取网页。
- 前端开发接入独立后端包时，使用 `.env.development.local` 中的 `USE_MATCHDAY_BACKEND=true` 与 `BACKEND_PROXY_TARGET=http://127.0.0.1:4450`，Vite 会跳过旧足球插件并原样代理 `/api`。

## 运行方式

- 后端包目录：`backend/`，默认端口 `4450`。
- 前端开发端口：`4444`。
- 后端每次启动后默认自动执行一次远程官方 API 同步并写入 MySQL；`SYNC_ON_START=false` 可关闭，`INGEST_ENABLED=true` 另行开启定时同步。
- 同步优化：英超/欧冠赛程并行拉取；赛程分页对网络错误、超时、429、5xx 有限重试；已完赛资料优先最近场次、最多 2 场并发；`DETAIL_REFRESH_MS`（默认 24 小时）与 `SQUAD_REFRESH_MS`（默认 10 分钟）内的数据跳过重复请求。
- 初始化后端数据：`pnpm backend:seed`。
