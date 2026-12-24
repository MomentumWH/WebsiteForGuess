import assert from 'node:assert/strict'
import test from 'node:test'
import { loadConfig } from '../src/config.ts'
import { createRepository } from '../src/db/repository.ts'
import { AuthService } from '../src/services/auth.ts'
import { PredictionService } from '../src/services/prediction.ts'
import { HttpError } from '../src/utils/http.ts'
import { sampleMatch, testConfig } from './helpers.ts'

test('账号登录与服务端开赛锁定阻止开赛后写入和撤回', async () => {
  const ctx = await testConfig()
  const repo = await createRepository(ctx.config)
  let now = Date.parse('2026-12-17T00:00:00Z')
  const clock = () => now
  const auth = new AuthService(
    repo,
    {
      ...ctx.config,
      bootstrapAdminEmail: 'admin@example.com',
      bootstrapAdminPassword: 'strong-pass',
    },
    clock,
  )
  const predictions = new PredictionService(repo, clock)
  try {
    await auth.ensureBootstrapAdmin()
    const admin = await auth.login('admin@example.com', 'strong-pass')
    assert.equal(admin.user.role, 'admin')

    const user = await auth.register('fan@example.com', 'password123', '球迷')
    assert.equal(user.role, 'user')
    const session = await auth.login('fan@example.com', 'password123')
    assert.ok(session.token)
    assert.equal((await auth.session(session.token))?.id, user.id)

    const match = sampleMatch()
    await repo.upsertMatches([match])
    const saved = await predictions.save(user.id, match.id, {
      home: 2,
      away: 1,
      confidence: 80,
      note: '主场表现稳定',
    })
    assert.equal(saved.matchId, match.id)
    assert.equal((await predictions.list(user.id)).length, 1)

    const exported = await predictions.export(user.id)
    assert.deepEqual((exported as { app: string }).app, 'MATCHDAY')

    now = Date.parse('2026-12-20T12:00:00Z')
    await assert.rejects(
      predictions.save(user.id, match.id, { home: 1, away: 1, confidence: 50, note: '太晚' }),
      (error: unknown) => error instanceof HttpError && error.status === 409,
    )
    await assert.rejects(
      predictions.remove(user.id, match.id),
      (error: unknown) => error instanceof HttpError && error.status === 409,
    )
    await auth.logout(session.token)
    assert.equal(await auth.session(session.token), null)
  } finally {
    await repo.close()
    await ctx.cleanup()
  }
})

test('默认配置按北京时间计算赛季起始年并默认开启启动同步', () => {
  assert.equal(loadConfig({ FOOTBALL_SEASON: '2025' }).season, 2025)
  assert.equal(loadConfig({}).season >= 2025, true)
  assert.equal(loadConfig({}).syncOnStart, true)
  assert.equal(loadConfig({ SYNC_ON_START: 'false' }).syncOnStart, false)
  assert.equal(loadConfig({}).detailRefreshMs, 86_400_000)
  assert.equal(loadConfig({}).squadRefreshMs, 600_000)
})
