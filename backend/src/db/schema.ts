export const SCHEMA_VERSION = 2

export const MYSQL_SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS meta (
    meta_key VARCHAR(100) PRIMARY KEY COMMENT '元数据键名，例如 schema_version',
    meta_value VARCHAR(255) NOT NULL COMMENT '元数据键对应的值，以字符串存储'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(64) PRIMARY KEY COMMENT '用户唯一标识',
    email VARCHAR(255) NOT NULL UNIQUE COMMENT '用户登录邮箱，唯一',
    nickname VARCHAR(100) NOT NULL COMMENT '用户显示昵称',
    role VARCHAR(20) NOT NULL COMMENT '用户角色：管理员 admin 或普通用户 user',
    password_hash VARCHAR(255) NOT NULL COMMENT '用于校验登录密码的带盐哈希',
    created_at VARCHAR(40) NOT NULL COMMENT '账号创建时间，ISO 8601 字符串'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token VARCHAR(255) PRIMARY KEY COMMENT '登录会话令牌，用于身份验证',
    user_id VARCHAR(64) NOT NULL COMMENT '会话所属用户的标识，对应 users.id',
    created_at VARCHAR(40) NOT NULL COMMENT '会话创建时间，ISO 8601 字符串',
    expires_at VARCHAR(40) NOT NULL COMMENT '会话有效期截止时间，ISO 8601 字符串',
    revoked_at VARCHAR(40) COMMENT '会话撤销时间，ISO 8601 字符串；未撤销时为空',
    INDEX idx_sessions_user (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS user_profiles (
    user_id VARCHAR(64) PRIMARY KEY COMMENT '资料所属用户，对应 users.id',
    nickname VARCHAR(30) COMMENT '自定义昵称，空值表示未填写',
    avatar MEDIUMTEXT COMMENT 'JPEG 头像的数据地址，空值使用默认队徽',
    arsenal_since DATE COMMENT '开始关注阿森纳的日期，空值表示未填写',
    age TINYINT UNSIGNED COMMENT '用户填写的年龄，单位为岁',
    gender VARCHAR(10) COMMENT '自选性别：female、male 或 other，空值表示未填写',
    favorite_player VARCHAR(80) COMMENT '最喜欢的球员姓名，空值表示未填写'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS predictions (
    user_id VARCHAR(64) NOT NULL COMMENT '提交预测的用户标识，对应 users.id',
    match_id VARCHAR(64) NOT NULL COMMENT '预测对应的比赛标识，对应 matches.id',
    payload LONGTEXT NOT NULL COMMENT '预测完整记录的 JSON 文本，含主客队预测比分、信心值和备注',
    saved_at VARCHAR(40) NOT NULL COMMENT '此版本预测的保存时间，ISO 8601 字符串',
    updated_at VARCHAR(40) NOT NULL COMMENT '预测记录最后更新时间，ISO 8601 字符串',
    PRIMARY KEY (user_id, match_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS prediction_audit (
    id VARCHAR(64) PRIMARY KEY COMMENT '预测审计记录的唯一标识',
    user_id VARCHAR(64) NOT NULL COMMENT '执行预测操作的用户标识，对应 users.id',
    match_id VARCHAR(64) NOT NULL COMMENT '操作所涉及的比赛标识，对应 matches.id',
    action VARCHAR(20) NOT NULL COMMENT '预测操作类型：创建 create、修改 update、撤回 delete 或导入 import',
    previous LONGTEXT COMMENT '操作前的预测快照，JSON 文本；无旧预测时为空',
    next LONGTEXT COMMENT '操作后的预测快照，JSON 文本；撤回后为空',
    at VARCHAR(40) NOT NULL COMMENT '预测操作发生时间，ISO 8601 字符串',
    INDEX idx_audit_match (match_id, at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS matches (
    id VARCHAR(64) PRIMARY KEY COMMENT '比赛唯一标识，由赛事代码和官方比赛编号组成',
    season INT NOT NULL COMMENT '赛季起始年份，例如 2026 代表 2026/27 赛季',
    league VARCHAR(10) NOT NULL COMMENT '赛事代码：英超 pl 或欧冠 ucl',
    kickoff VARCHAR(40) NOT NULL COMMENT '开球时间，ISO 8601 字符串；时间待定时为空字符串',
    status VARCHAR(20) NOT NULL COMMENT '比赛状态：未开赛 upcoming、进行中 live、已完赛 finished、延期 postponed 或取消 cancelled',
    payload LONGTEXT NOT NULL COMMENT '标准化比赛 JSON 文本，含主客队、轮次、场地、时间和可用比分',
    INDEX idx_matches_season (season, kickoff)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS match_statistics (
    match_id VARCHAR(64) PRIMARY KEY COMMENT '技术统计对应的比赛标识，对应 matches.id',
    season INT NOT NULL COMMENT '技术统计所属赛季的起始年份',
    payload LONGTEXT NOT NULL COMMENT '标准化技术统计 JSON 文本，含双方指标、数据来源和更新时间'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS match_events (
    match_id VARCHAR(64) PRIMARY KEY COMMENT '赛况事件对应的比赛标识，对应 matches.id',
    season INT NOT NULL COMMENT '赛况事件所属赛季的起始年份',
    payload LONGTEXT NOT NULL COMMENT '标准化赛况 JSON 文本，含进球、助攻、换人及可用的射门事件和来源'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS squad_feeds (
    season INT PRIMARY KEY COMMENT '阿森纳阵容及统计所属赛季的起始年份',
    payload LONGTEXT NOT NULL COMMENT '阿森纳阵容 JSON 文本，含球员名单、近五场统计和数据来源'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS ingest_runs (
    id VARCHAR(64) PRIMARY KEY COMMENT '一次数据采集批次的唯一标识',
    source_id VARCHAR(64) NOT NULL COMMENT '本次采集的数据来源标识',
    kind VARCHAR(64) NOT NULL COMMENT '采集任务类型，例如赛程、比赛详情或阵容',
    season INT NOT NULL COMMENT '本次采集所属赛季的起始年份',
    started_at VARCHAR(40) NOT NULL COMMENT '采集开始时间，ISO 8601 字符串',
    finished_at VARCHAR(40) COMMENT '采集结束时间，ISO 8601 字符串；尚未结束时为空',
    status VARCHAR(20) NOT NULL COMMENT '采集状态：运行中 running、成功 success 或失败 error',
    error TEXT NOT NULL COMMENT '采集失败原因；成功时为空字符串',
    item_count INT NOT NULL COMMENT '本批次处理的业务项数，例如比赛数；失败时为 0',
    INDEX idx_runs_source (source_id, started_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS raw_payloads (
    id VARCHAR(64) PRIMARY KEY COMMENT '原始响应存档的唯一标识',
    run_id VARCHAR(64) NOT NULL COMMENT '所属采集批次标识，对应 ingest_runs.id',
    source_id VARCHAR(64) NOT NULL COMMENT '此响应对应的数据来源标识',
    url VARCHAR(2048) NOT NULL COMMENT '请求官方数据时使用的接口地址',
    hash VARCHAR(64) NOT NULL COMMENT '原始响应正文的 SHA-256 十六进制摘要',
    body LONGTEXT NOT NULL COMMENT '官方接口返回的原始响应正文',
    fetched_at VARCHAR(40) NOT NULL COMMENT '原始响应获取时间，ISO 8601 字符串',
    INDEX idx_raw_run (run_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS source_health (
    source_id VARCHAR(64) PRIMARY KEY COMMENT '被监控的数据来源唯一标识',
    state VARCHAR(20) NOT NULL COMMENT '来源状态：成功 success、沿用旧数据 stale 或不可用 error',
    last_success_at VARCHAR(40) COMMENT '来源最近一次成功同步时间，ISO 8601 字符串；从未成功时为空',
    last_error_at VARCHAR(40) COMMENT '来源最近一次失败时间，ISO 8601 字符串；无失败记录时为空',
    consecutive_failures INT NOT NULL COMMENT '来源连续同步失败次数，成功时归零',
    message TEXT NOT NULL COMMENT '来源状态的补充说明，失败时记录原因'
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
]
