import { createPool, type Pool, type ResultSetHeader } from 'mysql2/promise'
import type { AccountProfile } from '../../../src/data/account.ts'
import type { BackendConfig } from '../config.ts'
import { MYSQL_SCHEMA_STATEMENTS, SCHEMA_VERSION } from './schema.ts'
import type {
  AuthUser,
  IngestRun,
  Match,
  MatchEvents,
  MatchStatistics,
  Prediction,
  PredictionAudit,
  RawPayload,
  Session,
  SourceHealth,
  SquadFeed,
  StoredPrediction,
} from '../types.ts'

type Row = Record<string, unknown>

interface Driver {
  query(sql: string, params?: unknown[]): Promise<Row[]>
  exec(sql: string, params?: unknown[]): Promise<number>
  close(): Promise<void>
}

export interface UserWithHash extends AuthUser {
  passwordHash: string
}

export interface Repository {
  init(): Promise<void>
  upsertMatches(matches: Match[]): Promise<void>
  listMatches(season?: number): Promise<Match[]>
  getMatch(id: string): Promise<Match | null>
  upsertStatistics(value: MatchStatistics): Promise<void>
  getStatistics(matchId: string): Promise<MatchStatistics | null>
  upsertEvents(value: MatchEvents): Promise<void>
  getEvents(matchId: string): Promise<MatchEvents | null>
  upsertSquadFeed(value: SquadFeed): Promise<void>
  getSquadFeed(season: number): Promise<SquadFeed | null>
  createUser(user: UserWithHash): Promise<void>
  getUserByEmail(email: string): Promise<UserWithHash | null>
  getUser(id: string): Promise<AuthUser | null>
  listUsers(): Promise<UserWithHash[]>
  getUserProfile(id: string): Promise<AccountProfile | null>
  saveUserProfile(id: string, profile: AccountProfile): Promise<void>
  changePassword(id: string, previousHash: string, newHash: string, at: string): Promise<boolean>
  createSession(session: Session, passwordHash: string): Promise<boolean>
  getSession(token: string): Promise<Session | null>
  revokeSession(token: string): Promise<void>
  savePrediction(value: StoredPrediction, audit: PredictionAudit): Promise<void>
  getPrediction(userId: string, matchId: string): Promise<StoredPrediction | null>
  listPredictions(userId: string): Promise<StoredPrediction[]>
  deletePrediction(userId: string, matchId: string, audit: PredictionAudit): Promise<void>
  listAudit(matchId?: string): Promise<PredictionAudit[]>
  startRun(run: IngestRun): Promise<void>
  finishRun(
    id: string,
    status: 'success' | 'error',
    error: string,
    itemCount: number,
    finishedAt: string,
  ): Promise<void>
  listRuns(limit?: number): Promise<IngestRun[]>
  saveRawPayload(value: RawPayload): Promise<void>
  listRawPayloads(runId: string): Promise<RawPayload[]>
  updateSourceHealth(value: SourceHealth): Promise<void>
  getSourceHealth(sourceId: string): Promise<SourceHealth | null>
  listSourceHealth(): Promise<SourceHealth[]>
  close(): Promise<void>
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：读取 MySQL 行中的字符串字段，类型不符时返回空字符串。
function text(row: Row, key: string): string {
  const value = row[key]
  return typeof value === 'string' ? value : ''
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：读取可空字符串字段，将缺失或类型不符的值保持为空。
function nullableText(row: Row, key: string): string | null {
  const value = row[key]
  return typeof value === 'string' ? value : null
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：将数据库返回的数字或数字字符串统一转换为数值。
function integer(row: Row, key: string): number {
  const value = row[key]
  return typeof value === 'number' ? value : Number(value ?? 0)
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：从指定列读取标准化 JSON 文本并转换为调用方所需类型。
function parsed<T>(row: Row, key: string): T {
  return JSON.parse(text(row, key)) as T
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：读取可空的 JSON 文本，仅在有值时解析。
function optionalParsed<T>(row: Row, key: string): T | null {
  const raw = nullableText(row, key)
  return raw === null ? null : (JSON.parse(raw) as T)
}

class MysqlRepository implements Repository {
  private readonly driver: Driver

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：注入数据库驱动，集中承接赛事、用户和预测等仓储操作。
  constructor(driver: Driver) {
    this.driver = driver
  }

  // 修改时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：初始化缺失的表，并在建表成功后登记当前版本，保留已有的更高版本。
  async init(): Promise<void> {
    for (const statement of MYSQL_SCHEMA_STATEMENTS) {
      await this.driver.exec(statement)
    }
    await this.driver.exec(
      `INSERT INTO meta (meta_key, meta_value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE meta_value=IF(CAST(meta_value AS UNSIGNED) < ?, ?, meta_value)`,
      ['schema_version', String(SCHEMA_VERSION), SCHEMA_VERSION, String(SCHEMA_VERSION)],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按比赛编号新增或覆盖赛程，同时保存便于查询的字段和完整 JSON。
  async upsertMatches(matches: Match[]): Promise<void> {
    for (const match of matches) {
      await this.driver.exec(
        `INSERT INTO matches (id, season, league, kickoff, status, payload)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE season=VALUES(season), league=VALUES(league),
           kickoff=VALUES(kickoff), status=VALUES(status), payload=VALUES(payload)`,
        [
          match.id,
          match.season ?? 0,
          match.league,
          match.kickoff,
          match.status ?? 'upcoming',
          JSON.stringify(match),
        ],
      )
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按开球时间查询比赛快照，可指定赛季缩小范围。
  async listMatches(season?: number): Promise<Match[]> {
    const rows =
      season === undefined
        ? await this.driver.query('SELECT payload FROM matches ORDER BY kickoff')
        : await this.driver.query('SELECT payload FROM matches WHERE season=? ORDER BY kickoff', [
            season,
          ])
    return rows.map((row) => parsed<Match>(row, 'payload'))
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按比赛编号读取已保存的比赛快照，缺失时返回空值。
  async getMatch(id: string): Promise<Match | null> {
    const rows = await this.driver.query('SELECT payload FROM matches WHERE id=?', [id])
    return rows[0] ? parsed<Match>(rows[0], 'payload') : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按比赛编号新增或更新技术统计快照。
  async upsertStatistics(value: MatchStatistics): Promise<void> {
    await this.driver.exec(
      `INSERT INTO match_statistics (match_id, season, payload)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE season=VALUES(season), payload=VALUES(payload)`,
      [value.matchId, value.season, JSON.stringify(value)],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取单场比赛的技术统计 JSON，未入库时返回空值。
  async getStatistics(matchId: string): Promise<MatchStatistics | null> {
    const rows = await this.driver.query('SELECT payload FROM match_statistics WHERE match_id=?', [
      matchId,
    ])
    return rows[0] ? parsed<MatchStatistics>(rows[0], 'payload') : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按比赛编号新增或更新赛况时间线。
  async upsertEvents(value: MatchEvents): Promise<void> {
    await this.driver.exec(
      `INSERT INTO match_events (match_id, season, payload)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE season=VALUES(season), payload=VALUES(payload)`,
      [value.matchId, value.season, JSON.stringify(value)],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取单场比赛的赛况时间线，未入库时返回空值。
  async getEvents(matchId: string): Promise<MatchEvents | null> {
    const rows = await this.driver.query('SELECT payload FROM match_events WHERE match_id=?', [
      matchId,
    ])
    return rows[0] ? parsed<MatchEvents>(rows[0], 'payload') : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按赛季新增或覆盖阿森纳阵容快照。
  async upsertSquadFeed(value: SquadFeed): Promise<void> {
    await this.driver.exec(
      `INSERT INTO squad_feeds (season, payload) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE payload=VALUES(payload)`,
      [value.season, JSON.stringify(value)],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按赛季读取阵容快照，缺失时返回空值。
  async getSquadFeed(season: number): Promise<SquadFeed | null> {
    const rows = await this.driver.query('SELECT payload FROM squad_feeds WHERE season=?', [season])
    return rows[0] ? parsed<SquadFeed>(rows[0], 'payload') : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：写入新账号的标识、公开资料、角色和密码摘要。
  async createUser(user: UserWithHash): Promise<void> {
    await this.driver.exec(
      `INSERT INTO users (id, email, nickname, role, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [user.id, user.email, user.nickname, user.role, user.passwordHash, user.createdAt],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将用户表列名映射到账号结构，仅将明确的管理员标识转换为管理员角色。
  private mapUser(row: Row): UserWithHash {
    return {
      id: text(row, 'id'),
      email: text(row, 'email'),
      nickname: text(row, 'nickname'),
      role: text(row, 'role') === 'admin' ? 'admin' : 'user',
      createdAt: text(row, 'created_at'),
      passwordHash: text(row, 'password_hash'),
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按邮箱读取登录校验所需的账号和密码摘要。
  async getUserByEmail(email: string): Promise<UserWithHash | null> {
    const rows = await this.driver.query('SELECT * FROM users WHERE email=?', [email])
    return rows[0] ? this.mapUser(rows[0]) : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按用户编号查询并返回公开资料字段。
  async getUser(id: string): Promise<AuthUser | null> {
    const rows = await this.driver.query('SELECT * FROM users WHERE id=?', [id])
    if (!rows[0]) return null
    const user = this.mapUser(rows[0])
    return {
      id: user.id,
      email: user.email,
      nickname: user.nickname,
      role: user.role,
      createdAt: user.createdAt,
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按创建时间读取用户表并转换为仓储账号结构。
  async listUsers(): Promise<UserWithHash[]> {
    const rows = await this.driver.query('SELECT * FROM users ORDER BY created_at')
    return rows.map((row) => this.mapUser(row))
  }

  // 创建时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：读取用户的可选资料，保留空值以区分未填写与已填写。
  async getUserProfile(id: string): Promise<AccountProfile | null> {
    const [row] = await this.driver.query('SELECT * FROM user_profiles WHERE user_id=?', [id])
    if (!row) return null
    const gender = nullableText(row, 'gender')
    return {
      nickname: nullableText(row, 'nickname'),
      avatar: nullableText(row, 'avatar'),
      arsenalSince: nullableText(row, 'arsenal_since'),
      age: row.age == null ? null : integer(row, 'age'),
      gender: gender === 'female' || gender === 'male' || gender === 'other' ? gender : null,
      favoritePlayer: nullableText(row, 'favorite_player'),
    }
  }

  // 创建时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：按用户标识新增或替换资料，空值用于清除旧字段。
  async saveUserProfile(id: string, profile: AccountProfile): Promise<void> {
    await this.driver.exec(
      `INSERT INTO user_profiles (user_id, nickname, avatar, arsenal_since, age, gender, favorite_player)
       VALUES (?, ?, ?, ?, ?, ?, ?) AS updated
       ON DUPLICATE KEY UPDATE nickname=updated.nickname, avatar=updated.avatar,
         arsenal_since=updated.arsenal_since, age=updated.age, gender=updated.gender,
         favorite_player=updated.favorite_player`,
      [
        id,
        profile.nickname,
        profile.avatar,
        profile.arsenalSince,
        profile.age,
        profile.gender,
        profile.favoritePlayer,
      ],
    )
  }

  // 创建时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：以原密码摘要为条件更新账号密码，并在同一语句中撤销该账号的现有会话。
  async changePassword(
    id: string,
    previousHash: string,
    newHash: string,
    at: string,
  ): Promise<boolean> {
    const affected = await this.driver.exec(
      `UPDATE users LEFT JOIN sessions ON sessions.user_id=users.id AND sessions.revoked_at IS NULL
       SET users.password_hash=?, sessions.revoked_at=?
       WHERE users.id=? AND users.password_hash=?`,
      [newHash, at, id, previousHash],
    )
    return affected > 0
  }

  // 修改时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：只有登录校验使用的密码摘要仍有效时，才创建新会话。
  async createSession(session: Session, passwordHash: string): Promise<boolean> {
    const affected = await this.driver.exec(
      `INSERT INTO sessions (token, user_id, created_at, expires_at, revoked_at)
       SELECT ?, id, ?, ?, NULL FROM users WHERE id=? AND password_hash=? FOR SHARE`,
      [session.token, session.createdAt, session.expiresAt, session.userId, passwordHash],
    )
    return affected > 0
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按令牌读取会话，并保留可能为空的撤销时间。
  async getSession(token: string): Promise<Session | null> {
    const rows = await this.driver.query('SELECT * FROM sessions WHERE token=?', [token])
    const row = rows[0]
    if (!row) return null
    return {
      token: text(row, 'token'),
      userId: text(row, 'user_id'),
      createdAt: text(row, 'created_at'),
      expiresAt: text(row, 'expires_at'),
      revokedAt: nullableText(row, 'revoked_at'),
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：为指定令牌写入当前撤销时间，供会话校验读取。
  async revokeSession(token: string): Promise<void> {
    await this.driver.exec('UPDATE sessions SET revoked_at=? WHERE token=?', [
      new Date().toISOString(),
      token,
    ])
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按用户和比赛编号新增或更新预测记录，随后追加审计记录。
  async savePrediction(value: StoredPrediction, audit: PredictionAudit): Promise<void> {
    await this.driver.exec(
      `INSERT INTO predictions (user_id, match_id, payload, saved_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE payload=VALUES(payload),
         saved_at=VALUES(saved_at), updated_at=VALUES(updated_at)`,
      [value.userId, value.matchId, JSON.stringify(value), value.savedAt, value.updatedAt],
    )
    await this.insertAudit(audit)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将预测操作及前后快照写入审计表，缺失的快照保持为空。
  private async insertAudit(audit: PredictionAudit): Promise<void> {
    await this.driver.exec(
      `INSERT INTO prediction_audit (id, user_id, match_id, action, previous, next, at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        audit.id,
        audit.userId,
        audit.matchId,
        audit.action,
        audit.previous === null ? null : JSON.stringify(audit.previous),
        audit.next === null ? null : JSON.stringify(audit.next),
        audit.at,
      ],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按用户和比赛编号读取该场个人预测。
  async getPrediction(userId: string, matchId: string): Promise<StoredPrediction | null> {
    const rows = await this.driver.query(
      'SELECT payload FROM predictions WHERE user_id=? AND match_id=?',
      [userId, matchId],
    )
    return rows[0] ? parsed<StoredPrediction>(rows[0], 'payload') : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按用户编号查询其预测，并按最后更新时间倒序返回。
  async listPredictions(userId: string): Promise<StoredPrediction[]> {
    const rows = await this.driver.query('SELECT payload FROM predictions WHERE user_id=?', [
      userId,
    ])
    return rows.map((row) => parsed<StoredPrediction>(row, 'payload'))
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：删除指定用户和比赛的预测，随后记录撤回审计。
  async deletePrediction(userId: string, matchId: string, audit: PredictionAudit): Promise<void> {
    await this.driver.exec('DELETE FROM predictions WHERE user_id=? AND match_id=?', [
      userId,
      matchId,
    ])
    await this.insertAudit(audit)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按时间倒序读取审计记录，可按比赛筛选，并解包前后快照。
  async listAudit(matchId?: string): Promise<PredictionAudit[]> {
    const rows =
      matchId === undefined
        ? await this.driver.query('SELECT * FROM prediction_audit ORDER BY at DESC')
        : await this.driver.query(
            'SELECT * FROM prediction_audit WHERE match_id=? ORDER BY at DESC',
            [matchId],
          )
    return rows.map((row) => ({
      id: text(row, 'id'),
      userId: text(row, 'user_id'),
      matchId: text(row, 'match_id'),
      action: text(row, 'action') as PredictionAudit['action'],
      previous: optionalParsed<Prediction>(row, 'previous'),
      next: optionalParsed<Prediction>(row, 'next'),
      at: text(row, 'at'),
    }))
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：写入采集批次的初始状态，结束时间留空。
  async startRun(run: IngestRun): Promise<void> {
    await this.driver.exec(
      `INSERT INTO ingest_runs (id, source_id, kind, season, started_at, finished_at, status, error, item_count)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      [
        run.id,
        run.sourceId,
        run.kind,
        run.season,
        run.startedAt,
        run.status,
        run.error,
        run.itemCount,
      ],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：为指定采集批次补充成功或失败状态、条目数及结束时间。
  async finishRun(
    id: string,
    status: 'success' | 'error',
    error: string,
    itemCount: number,
    finishedAt: string,
  ): Promise<void> {
    await this.driver.exec(
      `UPDATE ingest_runs SET status=?, error=?, item_count=?, finished_at=? WHERE id=?`,
      [status, error, itemCount, finishedAt, id],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：限制查询条数后，按开始时间倒序读取和转换采集批次。
  async listRuns(limit = 50): Promise<IngestRun[]> {
    // 先将查询限额收敛为 0 至 1000 的整数，再写入 SQL 的 LIMIT。
    const safeLimit = Math.max(0, Math.min(1000, Math.trunc(limit)))
    const rows = await this.driver.query(
      `SELECT * FROM ingest_runs ORDER BY started_at DESC LIMIT ${safeLimit}`,
    )
    return rows.map((row) => ({
      id: text(row, 'id'),
      sourceId: text(row, 'source_id'),
      kind: text(row, 'kind'),
      season: integer(row, 'season'),
      startedAt: text(row, 'started_at'),
      finishedAt: nullableText(row, 'finished_at'),
      status: text(row, 'status') as IngestRun['status'],
      error: text(row, 'error'),
      itemCount: integer(row, 'item_count'),
    }))
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：保存采集批次关联的原始响应正文、摘要和请求信息。
  async saveRawPayload(value: RawPayload): Promise<void> {
    await this.driver.exec(
      `INSERT INTO raw_payloads (id, run_id, source_id, url, hash, body, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [value.id, value.runId, value.sourceId, value.url, value.hash, value.body, value.fetchedAt],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按获取时间读取指定批次的原始响应存档。
  async listRawPayloads(runId: string): Promise<RawPayload[]> {
    const rows = await this.driver.query(
      'SELECT * FROM raw_payloads WHERE run_id=? ORDER BY fetched_at',
      [runId],
    )
    return rows.map((row) => ({
      id: text(row, 'id'),
      runId: text(row, 'run_id'),
      sourceId: text(row, 'source_id'),
      url: text(row, 'url'),
      hash: text(row, 'hash'),
      body: text(row, 'body'),
      fetchedAt: text(row, 'fetched_at'),
    }))
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：以来源编号为键写入或更新当前状态和最近同步时间。
  async updateSourceHealth(value: SourceHealth): Promise<void> {
    await this.driver.exec(
      `INSERT INTO source_health (source_id, state, last_success_at, last_error_at, consecutive_failures, message)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE state=VALUES(state),
         last_success_at=VALUES(last_success_at), last_error_at=VALUES(last_error_at),
         consecutive_failures=VALUES(consecutive_failures), message=VALUES(message)`,
      [
        value.sourceId,
        value.state,
        value.lastSuccessAt,
        value.lastErrorAt,
        value.consecutiveFailures,
        value.message,
      ],
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取单个来源的健康状态，缺失时返回空值。
  async getSourceHealth(sourceId: string): Promise<SourceHealth | null> {
    const rows = await this.driver.query('SELECT * FROM source_health WHERE source_id=?', [
      sourceId,
    ])
    return rows[0] ? this.mapHealth(rows[0]) : null
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按来源编号读取并转换全部来源的健康状态。
  async listSourceHealth(): Promise<SourceHealth[]> {
    const rows = await this.driver.query('SELECT * FROM source_health ORDER BY source_id')
    return rows.map((row) => this.mapHealth(row))
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：把来源健康表中的列转换为业务对象，保留可空的同步时间。
  private mapHealth(row: Row): SourceHealth {
    return {
      sourceId: text(row, 'source_id'),
      state: text(row, 'state') as SourceHealth['state'],
      lastSuccessAt: nullableText(row, 'last_success_at'),
      lastErrorAt: nullableText(row, 'last_error_at'),
      consecutiveFailures: integer(row, 'consecutive_failures'),
      message: text(row, 'message'),
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：委托数据库驱动释放仓储使用的连接资源。
  async close(): Promise<void> {
    await this.driver.close()
  }
}

class MysqlDriver implements Driver {
  private readonly pool: Pool

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：验证 MySQL 连接配置，并创建使用 UTF-8 和 UTC 设置的连接池。
  constructor(databaseUrl: string) {
    if (!databaseUrl) throw new Error('MySQL 连接缺少 DATABASE_URL')
    const url = new URL(databaseUrl)
    if (!['mysql:', 'mysql2:'].includes(url.protocol))
      throw new Error('DATABASE_URL 必须使用 mysql:// 协议')
    const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
    if (!url.hostname || !database) throw new Error('DATABASE_URL 必须包含主机与数据库名')
    this.pool = createPool({
      host: url.hostname,
      port: url.port ? Number(url.port) : 3306,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database,
      charset: 'utf8mb4',
      allowPublicKeyRetrieval: true,
      timezone: 'Z',
      dateStrings: true,
      waitForConnections: true,
      connectionLimit: 10,
      enableKeepAlive: true,
    })
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：携带查询参数执行 SQL，只把结果中的数据行返回给仓储。
  async query(sql: string, params: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query(sql, params)
    return Array.isArray(rows) ? (rows as Row[]) : []
  }

  // 修改时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：执行带参数的建表或写入语句，返回受影响行数。
  async exec(sql: string, params: unknown[] = []): Promise<number> {
    const [result] = await this.pool.query<ResultSetHeader>(sql, params)
    return result.affectedRows
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：关闭 MySQL 连接池，释放连接资源。
  async close(): Promise<void> {
    await this.pool.end()
  }
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：创建 MySQL 仓储并初始化表，初始化失败时关闭连接后抛出原错误。
export async function createRepository(config: BackendConfig): Promise<Repository> {
  if (!config.databaseUrl)
    throw new Error('必须设置 DATABASE_URL，例如 mysql://user:pass@127.0.0.1:3306/matchday')
  const driver = new MysqlDriver(config.databaseUrl)
  const repository = new MysqlRepository(driver)
  try {
    await repository.init()
    return repository
  } catch (error) {
    // 初始化失败时尽力释放连接，保留原始失败原因给调用方。
    await driver.close().catch(() => undefined)
    throw error
  }
}
