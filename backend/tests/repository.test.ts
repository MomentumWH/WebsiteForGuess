import assert from 'node:assert/strict'
import test from 'node:test'
import { createRepository } from '../src/db/repository.ts'
import type { IngestRun, PredictionAudit, SourceHealth, StoredPrediction } from '../src/types.ts'
import { sampleMatch, testConfig } from './helpers.ts'

test('MySQL 仓储支持幂等入库、用户预测、批次与来源状态，并在重连后保留数据', async () => {
  const ctx = await testConfig()
  const repo = await createRepository(ctx.config)
  try {
    const match = sampleMatch()
    await repo.upsertMatches([match])
    await repo.upsertMatches([match])
    assert.equal((await repo.listMatches(2026)).length, 1)
    assert.equal((await repo.getMatch(match.id))?.id, match.id)

    await repo.createUser({
      id: 'user-1',
      email: 'fan@example.com',
      nickname: '球迷',
      role: 'user',
      passwordHash: 'hash',
      createdAt: '2026-12-17T00:00:00.000Z',
    })
    assert.equal((await repo.getUserByEmail('fan@example.com'))?.id, 'user-1')

    assert.equal(
      await repo.createSession(
        {
          token: 'token-1',
          userId: 'user-1',
          createdAt: '2026-12-17T00:00:00.000Z',
          expiresAt: '2026-12-24T00:00:00.000Z',
          revokedAt: null,
        },
        'hash',
      ),
      true,
    )
    assert.equal((await repo.getSession('token-1'))?.userId, 'user-1')

    const prediction: StoredPrediction = {
      home: 2,
      away: 1,
      confidence: 70,
      note: '看好主队',
      savedAt: '2026-12-17T01:00:00.000Z',
      userId: 'user-1',
      matchId: match.id,
      updatedAt: '2026-12-17T01:00:00.000Z',
    }
    const audit: PredictionAudit = {
      id: 'audit-1',
      userId: 'user-1',
      matchId: match.id,
      action: 'create',
      previous: null,
      next: null,
      at: '2026-12-17T01:00:00.000Z',
    }
    await repo.savePrediction(prediction, audit)
    assert.equal((await repo.listPredictions('user-1')).length, 1)
    assert.equal((await repo.listAudit(match.id)).length, 1)

    const run: IngestRun = {
      id: 'run-1',
      sourceId: 'pl',
      kind: 'competitions',
      season: 2026,
      startedAt: '2026-12-17T00:00:00.000Z',
      finishedAt: null,
      status: 'running',
      error: '',
      itemCount: 0,
    }
    await repo.startRun(run)
    await repo.finishRun('run-1', 'success', '', 1, '2026-12-17T00:00:01.000Z')
    assert.equal((await repo.listRuns())[0]?.status, 'success')

    const health: SourceHealth = {
      sourceId: 'pl',
      state: 'success',
      lastSuccessAt: '2026-12-17T00:00:01.000Z',
      lastErrorAt: null,
      consecutiveFailures: 0,
      message: '',
    }
    await repo.updateSourceHealth(health)
    assert.equal((await repo.getSourceHealth('pl'))?.state, 'success')

    await repo.close()
    const reopened = await createRepository(ctx.config)
    assert.equal((await reopened.listMatches(2026)).length, 1)
    assert.equal((await reopened.listPredictions('user-1')).length, 1)
    await reopened.close()
  } finally {
    await ctx.cleanup()
  }
})
