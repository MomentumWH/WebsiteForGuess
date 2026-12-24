-- Run against the existing MATCHDAY database created from 001_init.mysql.sql.
-- Restate column definitions without changing keys, nullability, or defaults.

ALTER TABLE meta
  MODIFY COLUMN `meta_key` VARCHAR(100) NOT NULL COMMENT '元数据键名，例如 schema_version',
  MODIFY COLUMN `meta_value` VARCHAR(255) NOT NULL COMMENT '元数据键对应的值，以字符串存储',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE users
  MODIFY COLUMN `id` VARCHAR(64) NOT NULL COMMENT '用户唯一标识',
  MODIFY COLUMN `email` VARCHAR(255) NOT NULL COMMENT '用户登录邮箱，唯一',
  MODIFY COLUMN `nickname` VARCHAR(100) NOT NULL COMMENT '用户显示昵称',
  MODIFY COLUMN `role` VARCHAR(20) NOT NULL COMMENT '用户角色：管理员 admin 或普通用户 user',
  MODIFY COLUMN `password_hash` VARCHAR(255) NOT NULL COMMENT '用于校验登录密码的带盐哈希',
  MODIFY COLUMN `created_at` VARCHAR(40) NOT NULL COMMENT '账号创建时间，ISO 8601 字符串',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE sessions
  MODIFY COLUMN `token` VARCHAR(255) NOT NULL COMMENT '登录会话令牌，用于身份验证',
  MODIFY COLUMN `user_id` VARCHAR(64) NOT NULL COMMENT '会话所属用户的标识，对应 users.id',
  MODIFY COLUMN `created_at` VARCHAR(40) NOT NULL COMMENT '会话创建时间，ISO 8601 字符串',
  MODIFY COLUMN `expires_at` VARCHAR(40) NOT NULL COMMENT '会话有效期截止时间，ISO 8601 字符串',
  MODIFY COLUMN `revoked_at` VARCHAR(40) DEFAULT NULL COMMENT '会话撤销时间，ISO 8601 字符串；未撤销时为空',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE predictions
  MODIFY COLUMN `user_id` VARCHAR(64) NOT NULL COMMENT '提交预测的用户标识，对应 users.id',
  MODIFY COLUMN `match_id` VARCHAR(64) NOT NULL COMMENT '预测对应的比赛标识，对应 matches.id',
  MODIFY COLUMN `payload` LONGTEXT NOT NULL COMMENT '预测完整记录的 JSON 文本，含主客队预测比分、信心值和备注',
  MODIFY COLUMN `saved_at` VARCHAR(40) NOT NULL COMMENT '此版本预测的保存时间，ISO 8601 字符串',
  MODIFY COLUMN `updated_at` VARCHAR(40) NOT NULL COMMENT '预测记录最后更新时间，ISO 8601 字符串',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE prediction_audit
  MODIFY COLUMN `id` VARCHAR(64) NOT NULL COMMENT '预测审计记录的唯一标识',
  MODIFY COLUMN `user_id` VARCHAR(64) NOT NULL COMMENT '执行预测操作的用户标识，对应 users.id',
  MODIFY COLUMN `match_id` VARCHAR(64) NOT NULL COMMENT '操作所涉及的比赛标识，对应 matches.id',
  MODIFY COLUMN `action` VARCHAR(20) NOT NULL COMMENT '预测操作类型：创建 create、修改 update、撤回 delete 或导入 import',
  MODIFY COLUMN `previous` LONGTEXT DEFAULT NULL COMMENT '操作前的预测快照，JSON 文本；无旧预测时为空',
  MODIFY COLUMN `next` LONGTEXT DEFAULT NULL COMMENT '操作后的预测快照，JSON 文本；撤回后为空',
  MODIFY COLUMN `at` VARCHAR(40) NOT NULL COMMENT '预测操作发生时间，ISO 8601 字符串',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE matches
  MODIFY COLUMN `id` VARCHAR(64) NOT NULL COMMENT '比赛唯一标识，由赛事代码和官方比赛编号组成',
  MODIFY COLUMN `season` INT NOT NULL COMMENT '赛季起始年份，例如 2026 代表 2026/27 赛季',
  MODIFY COLUMN `league` VARCHAR(10) NOT NULL COMMENT '赛事代码：英超 pl 或欧冠 ucl',
  MODIFY COLUMN `kickoff` VARCHAR(40) NOT NULL COMMENT '开球时间，ISO 8601 字符串；时间待定时为空字符串',
  MODIFY COLUMN `status` VARCHAR(20) NOT NULL COMMENT '比赛状态：未开赛 upcoming、进行中 live、已完赛 finished、延期 postponed 或取消 cancelled',
  MODIFY COLUMN `payload` LONGTEXT NOT NULL COMMENT '标准化比赛 JSON 文本，含主客队、轮次、场地、时间和可用比分',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE match_statistics
  MODIFY COLUMN `match_id` VARCHAR(64) NOT NULL COMMENT '技术统计对应的比赛标识，对应 matches.id',
  MODIFY COLUMN `season` INT NOT NULL COMMENT '技术统计所属赛季的起始年份',
  MODIFY COLUMN `payload` LONGTEXT NOT NULL COMMENT '标准化技术统计 JSON 文本，含双方指标、数据来源和更新时间',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE match_events
  MODIFY COLUMN `match_id` VARCHAR(64) NOT NULL COMMENT '赛况事件对应的比赛标识，对应 matches.id',
  MODIFY COLUMN `season` INT NOT NULL COMMENT '赛况事件所属赛季的起始年份',
  MODIFY COLUMN `payload` LONGTEXT NOT NULL COMMENT '标准化赛况 JSON 文本，含进球、助攻、换人及可用的射门事件和来源',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE squad_feeds
  MODIFY COLUMN `season` INT NOT NULL COMMENT '阿森纳阵容及统计所属赛季的起始年份',
  MODIFY COLUMN `payload` LONGTEXT NOT NULL COMMENT '阿森纳阵容 JSON 文本，含球员名单、近五场统计和数据来源',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE ingest_runs
  MODIFY COLUMN `id` VARCHAR(64) NOT NULL COMMENT '一次数据采集批次的唯一标识',
  MODIFY COLUMN `source_id` VARCHAR(64) NOT NULL COMMENT '本次采集的数据来源标识',
  MODIFY COLUMN `kind` VARCHAR(64) NOT NULL COMMENT '采集任务类型，例如赛程、比赛详情或阵容',
  MODIFY COLUMN `season` INT NOT NULL COMMENT '本次采集所属赛季的起始年份',
  MODIFY COLUMN `started_at` VARCHAR(40) NOT NULL COMMENT '采集开始时间，ISO 8601 字符串',
  MODIFY COLUMN `finished_at` VARCHAR(40) DEFAULT NULL COMMENT '采集结束时间，ISO 8601 字符串；尚未结束时为空',
  MODIFY COLUMN `status` VARCHAR(20) NOT NULL COMMENT '采集状态：运行中 running、成功 success 或失败 error',
  MODIFY COLUMN `error` TEXT NOT NULL COMMENT '采集失败原因；成功时为空字符串',
  MODIFY COLUMN `item_count` INT NOT NULL COMMENT '本批次处理的业务项数，例如比赛数；失败时为 0',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE raw_payloads
  MODIFY COLUMN `id` VARCHAR(64) NOT NULL COMMENT '原始响应存档的唯一标识',
  MODIFY COLUMN `run_id` VARCHAR(64) NOT NULL COMMENT '所属采集批次标识，对应 ingest_runs.id',
  MODIFY COLUMN `source_id` VARCHAR(64) NOT NULL COMMENT '此响应对应的数据来源标识',
  MODIFY COLUMN `url` VARCHAR(2048) NOT NULL COMMENT '请求官方数据时使用的接口地址',
  MODIFY COLUMN `hash` VARCHAR(64) NOT NULL COMMENT '原始响应正文的 SHA-256 十六进制摘要',
  MODIFY COLUMN `body` LONGTEXT NOT NULL COMMENT '官方接口返回的原始响应正文',
  MODIFY COLUMN `fetched_at` VARCHAR(40) NOT NULL COMMENT '原始响应获取时间，ISO 8601 字符串',
  ALGORITHM=INPLACE, LOCK=NONE;

ALTER TABLE source_health
  MODIFY COLUMN `source_id` VARCHAR(64) NOT NULL COMMENT '被监控的数据来源唯一标识',
  MODIFY COLUMN `state` VARCHAR(20) NOT NULL COMMENT '来源状态：成功 success、沿用旧数据 stale 或不可用 error',
  MODIFY COLUMN `last_success_at` VARCHAR(40) DEFAULT NULL COMMENT '来源最近一次成功同步时间，ISO 8601 字符串；从未成功时为空',
  MODIFY COLUMN `last_error_at` VARCHAR(40) DEFAULT NULL COMMENT '来源最近一次失败时间，ISO 8601 字符串；无失败记录时为空',
  MODIFY COLUMN `consecutive_failures` INT NOT NULL COMMENT '来源连续同步失败次数，成功时归零',
  MODIFY COLUMN `message` TEXT NOT NULL COMMENT '来源状态的补充说明，失败时记录原因',
  ALGORITHM=INPLACE, LOCK=NONE;
