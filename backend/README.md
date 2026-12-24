# MATCHDAY 后端包

独立后端包，负责赛事数据来源接入、MySQL 持久化存储、账号与预测服务，以及分析查询。开发路径见 [后端开发路径提纲](../docs/backend-development-roadmap.md)。

> 当前数据库为 **MySQL 8.4**，运行时通过 `mysql2` 连接；SQLite/PostgreSQL 运行时适配器已移除。`backend/.data/matchday.sqlite` 只作为一次性数据迁移来源保留，不再被服务读取。

## 启动

需要 Node.js 22.13+ 或 24+，以及可连接的 MySQL 实例。

```bash
cp .env.example .env.local
# 编辑 .env.local，填入本机 DATABASE_URL 与 TEST_DATABASE_URL
pnpm --dir backend dev
```

默认监听 `http://127.0.0.1:4450`。每次后端启动并开始监听后，会自动在后台执行一次远程数据同步（赛程、已完赛场次资料、阵容）并写入 MySQL；接口先返回已有数据，不等待同步完成。设置 `SYNC_ON_START=false` 可关闭启动同步；设置 `INGEST_ENABLED=true` 可在此基础上继续按 `INGEST_INTERVAL_MS` 定时同步，启动同步与定时任务会自动合并，避免重复并发执行。

同步编排会并行拉取英超与欧冠赛程，优先处理开球时间最近的已完赛场次，并对赛后资料最多 2 场并发请求；仍在有效期内的赛后资料和阵容默认跳过重复远程请求。赛程分页遇到网络错误、超时、429 或 5xx 时进行有限重试，重试耗尽后仍按来源保留上次成功数据。

如果从仓库根目录运行，也可使用：

```bash
pnpm backend:dev
pnpm backend:test
pnpm backend:check
```

数据库初始化由服务首次连接时自动执行 `CREATE TABLE IF NOT EXISTS`；对应的 MySQL DDL 位于 `sql/001_init.mysql.sql`，新建表自带字段注释。已有数据库可选中对应的 MATCHDAY 库，以 UTF-8 执行 `sql/002_column_comments.mysql.sql` 补齐字段注释。该脚本基于 `001_init.mysql.sql` 的字段定义。

账号资料表会随服务启动创建。若手动管理 MySQL 结构，执行 `sql/003_user_profiles.mysql.sql`。

首次使用可通过已授权的官方 JSON 接口写入数据：

```bash
pnpm backend:seed
```

如果已有旧版 SQLite 数据，可执行一次性迁移：

```bash
pnpm backend:migrate
```

要让前端开发服务和生产页面服务都连接这个后端，在项目根目录的 `.env.local` 中设置：

```dotenv
USE_MATCHDAY_BACKEND=true
BACKEND_PROXY_TARGET=http://127.0.0.1:4450
```

该模式下，`pnpm dev` 和生产的 `pnpm start` 都会把 `/api` 原样转发到本后端，页面的“刷新赛程”读取已入库的数据。若先前在 `.env.development.local` 中配置过相同开关或目标，请检查该文件与 `.env.local` 的值一致，Vite 开发配置仍以模式专用文件为先。

## 关键配置

| 变量                                                 | 默认值      | 用途                                           |
| ---------------------------------------------------- | ----------- | ---------------------------------------------- |
| `PORT`                                               | `4450`      | HTTP 端口                                      |
| `HOST`                                               | `127.0.0.1` | 监听地址                                       |
| `BACKEND_DATA_DIR`                                   | `.data`     | 同步缓存与旧 SQLite 迁移文件目录               |
| `DATABASE_URL`                                       | 无          | MySQL 连接串，格式 `mysql://user:pass@host/db` |
| `TEST_DATABASE_URL`                                  | 无          | 测试专用连接串；测试会创建并删除独立临时库     |
| `FOOTBALL_SEASON`                                    | 自动        | 赛季起始年份，按北京时间 7 月分界              |
| `SYNC_ON_START`                                      | `true`      | 每次启动后自动执行一次远程数据同步             |
| `DETAIL_REFRESH_MS`                                  | `86400000`  | 赛后资料新鲜期，期间跳过重复请求               |
| `SQUAD_REFRESH_MS`                                   | `600000`    | 阵容数据新鲜期，期间跳过重复请求               |
| `INGEST_ENABLED`                                     | `false`     | 是否在服务内定时同步                           |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | 空          | 首次启动创建管理员                             |

`.env.local` 已被 Git 忽略，不要把真实数据库密码写入 `.env.example` 或提交到仓库。生产环境应使用专用低权限 MySQL 账号，不要使用 root。

## 目录结构

```text
backend/
├── src/
│   ├── api/           HTTP 路由与服务器
│   ├── db/            MySQL 仓储驱动与 schema
│   ├── services/      认证、预测、分析服务
│   ├── sources/       官方 JSON 接入与入库调度
│   ├── utils/         HTTP、ID、内容约束工具
│   ├── config.ts      环境变量解析
│   ├── index.ts       服务入口
│   ├── observability.ts 请求日志
│   └── types.ts       领域类型复用声明
├── scripts/           seed 与 SQLite→MySQL 一次性迁移脚本
├── sql/               MySQL 初始化 DDL
├── tests/             基于隔离 MySQL 数据库的 Node 内置测试
└── .env.example       配置样例
```

## 已实现的接口

### 兼容现有前端契约

- `GET /api/football/matches`
- `GET /api/football/matches/:matchId`
- `GET /api/football/arsenal/squad`

请求需携带有效会话令牌（`Authorization: Bearer <token>`）。响应使用 `FootballFeed`、`MatchDetails`、`SquadFeed` 结构。

### 账号与预测

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/users/me`
- `PUT /api/users/me/profile`（可选资料，空值清除字段）
- `PUT /api/users/me/password`（验证当前密码，成功后撤销旧会话）
- `GET /api/predictions`
- `POST /api/predictions`
- `DELETE /api/predictions/:matchId`
- `GET /api/predictions/export`
- `POST /api/predictions/import`

预测的开赛锁定由服务端时间与数据库开球时间裁决；每次创建、修改、撤回、导入都写入 `prediction_audit`。

### 分析

分析接口同样需要有效会话令牌。

- `GET /api/analytics/prediction-summary`
- `GET /api/analytics/team-form`
- `GET /api/analytics/player-summary`
- `GET /api/analytics/match-trend`

分析函数直接复用 `src/data/` 下的纯领域模块，保证与当前前端展示口径一致。

### 运维

- `GET /api/health`
- `GET /api/admin/sources`（管理员）
- `POST /api/admin/ingest`（管理员）

## 数据接入

`IngestService` 只访问已授权的官方结构化 JSON API：英超、UEFA、FPL。没有网页抓取路径。

每次同步会：

1. 写入 `ingest_runs` 批次记录；
2. 把每个原始响应写入 `raw_payloads`，便于回放和字段变化排查；
3. 按比赛编号幂等入库；
4. 更新 `source_health`，单来源失败保留该来源上次成功数据；
5. 失败页、重复游标或后续页失败时拒绝发布该来源的半成品数据。

`POST /api/admin/ingest` 可显式触发同步；设置 `INGEST_ENABLED=true` 后服务内也会按 `INGEST_INTERVAL_MS` 定时执行。生产环境建议由外部调度器调用该接口，便于统一监控。

## 已知边界

- MySQL 实例需要外部提供并先创建对应数据库；本包不会自动安装 MySQL 服务。
- 本地 MySQL 使用 `caching_sha2_password` 时驱动允许获取服务器公钥；生产环境应使用 TLS 或预置公钥，并改用专用低权限账号。
- 测试会为每个用例创建临时数据库，因此 `TEST_DATABASE_URL` 对应账号需要 `CREATE DATABASE` / `DROP DATABASE` 权限。
- UEFA 名单仍只使用本地缓存，不恢复网页抓取。
- 内容检查只做通用长度和字符约束；具体禁用词库尚未提供，不宣称完整自动拦截。
- 浏览器端到端迁移尚未执行；前端仍使用原有服务，本包先提供可替换的同源接口。
- 定时任务在服务进程内运行，未拆独立 Worker；重启会重置计时。

## 验证

```bash
pnpm exec tsc -p backend/tsconfig.json --noEmit
pnpm --dir backend test
pnpm exec prettier --check backend
```

测试会读取 `TEST_DATABASE_URL`，每个用例创建独立临时库并在结束时删除。关联调用记录：`GPT-20261217-006`。
