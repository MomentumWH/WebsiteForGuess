import assert from 'node:assert/strict'
import test from 'node:test'
import { createRepository } from '../src/db/repository.ts'
import { AnalyticsService } from '../src/services/analytics.ts'
import type { PredictionAudit, SquadFeed, StoredPrediction } from '../src/types.ts'
import { sampleMatch, testConfig } from './helpers.ts'

test('分析服务复用现有口径，命中率、近况和阵容汇总可查询', async () => {
  const ctx = await testConfig()
  const repo = await createRepository(ctx.config)
  const analytics = new AnalyticsService(repo, () => Date.parse('2026-12-17T00:00:00Z'))
  try {
    const finished = sampleMatch({
      id: 'pl-1001',
      status: 'finished',
      kickoff: '2026-12-10T12:00:00Z',
      actual: [2, 1],
      finalScore: [2, 1],
      halfTimeScore: [1, 0],
    })
    const previous = sampleMatch({
      id: 'pl-1000',
      season: 2025,
      status: 'finished',
      kickoff: '2025-12-10T12:00:00Z',
      actual: [1, 0],
      finalScore: [1, 0],
    })
    await repo.upsertMatches([finished, previous])

    const prediction: StoredPrediction = {
      home: 2,
      away: 1,
      confidence: 80,
      note: '',
      savedAt: '2026-12-09T00:00:00Z',
      userId: 'user-1',
      matchId: finished.id,
      updatedAt: '2026-12-09T00:00:00Z',
    }
    const audit: PredictionAudit = {
      id: 'audit-1',
      userId: 'user-1',
      matchId: finished.id,
      action: 'create',
      previous: null,
      next: null,
      at: '2026-12-09T00:00:00Z',
    }
    await repo.savePrediction(prediction, audit)

    const summary = await analytics.predictionSummary('user-1')
    assert.equal(summary.completed, 1)
    assert.equal(summary.exact, 1)
    assert.equal(summary.rate, 100)

    const history = await analytics.teamForm(finished.id)
    assert.equal((history.headToHead as unknown[]).length, 1)
    assert.equal((history.homeSummary as { win: number }).win, 1)

    const feed: SquadFeed = {
      version: 1,
      season: 2026,
      checkedAt: '2026-12-17T00:00:00Z',
      players: [
        {
          id: 'player-1',
          name: '测试球员',
          shortName: '测试',
          position: 'MID',
          number: 8,
          image: '',
          status: 'available',
          news: '',
          fplId: null,
          uefaId: null,
          profileUrl: '',
        },
      ],
      matches: [finished],
      performances: [],
      sources: [],
    }
    await repo.upsertSquadFeed(feed)
    const players = await analytics.playerSummary(2026, 'pl')
    assert.equal((players.players as unknown[]).length, 1)

    assert.equal(await analytics.matchTrend(finished.id), null)
  } finally {
    await repo.close()
    await ctx.cleanup()
  }
})
