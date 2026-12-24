import assert from 'node:assert/strict'
import test from 'node:test'
import { createRepository } from '../src/db/repository.ts'
import { IngestService, recentFinishedMatches } from '../src/sources/ingest.ts'
import { sampleMatch, testConfig } from './helpers.ts'

const plPayload = {
  data: [
    {
      matchId: '1001',
      competitionId: '8',
      season: '2026',
      matchWeek: 1,
      period: 'PreMatch',
      kickoff: '2026-12-20 12:00:00',
      kickoffTimezoneString: 'Europe/London',
      ground: '酋长球场',
      homeTeam: { id: '1', name: 'Arsenal', abbr: 'ARS' },
      awayTeam: { id: '2', name: 'Man City', abbr: 'MCI' },
    },
  ],
  pagination: { _next: null },
}

const uefaPayload = [
  {
    id: '2001',
    competition: { id: '1' },
    seasonYear: '2027',
    status: 'UPCOMING',
    homeTeam: {
      id: '52280',
      internationalName: 'Arsenal',
      teamCode: 'ARS',
    },
    awayTeam: {
      id: '52683',
      internationalName: 'Real Madrid',
      teamCode: 'RMA',
    },
    kickOffTime: { dateTime: '2026-12-20T20:00:00Z' },
    matchday: { sequenceNumber: '6' },
  },
]

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

test('官方 JSON 接入逐页校验、幂等入库、归档原始响应，并在单来源失败时保留旧数据', async () => {
  const ctx = await testConfig()
  const repo = await createRepository(ctx.config)
  const fetcher: typeof fetch = async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (url.includes('premier-league')) return jsonResponse(plPayload)
    if (url.includes('match.uefa.com/v5/matches')) return jsonResponse(uefaPayload)
    throw new Error(`未预期的请求地址：${url}`)
  }
  const ingest = new IngestService(repo, ctx.config, fetcher, () =>
    Date.parse('2026-12-17T00:00:00Z'),
  )
  try {
    const matches = await ingest.ingestCompetitions()
    assert.equal(matches.length, 2)
    assert.equal((await repo.listMatches(2026)).length, 2)

    const runs = await repo.listRuns()
    assert.equal(runs.length, 2)
    for (const run of runs) {
      assert.equal(run.status, 'success')
      assert.ok((await repo.listRawPayloads(run.id)).length >= 1)
    }
    assert.equal((await repo.getSourceHealth('pl'))?.state, 'success')
    assert.equal((await repo.getSourceHealth('ucl'))?.state, 'success')

    const failing: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.includes('premier-league')) throw new Error('连接超时')
      if (url.includes('match.uefa.com/v5/matches')) return jsonResponse(uefaPayload)
      throw new Error(`未预期的请求地址：${url}`)
    }
    const retry = new IngestService(repo, ctx.config, failing, () =>
      Date.parse('2026-12-17T00:05:00Z'),
    )
    await retry.ingestCompetitions()
    const plHealth = await repo.getSourceHealth('pl')
    assert.equal(plHealth?.state, 'stale')
    assert.equal(plHealth?.consecutiveFailures, 1)
    assert.ok((await repo.listMatches(2026)).some((match) => match.id === 'pl-1001'))
  } finally {
    await repo.close()
    await ctx.cleanup()
  }
})

test('recentFinishedMatches 优先选择最近完赛场次并忽略未完赛比赛', () => {
  const older = sampleMatch({
    id: 'ucl-1',
    kickoff: '2026-12-01T12:00:00Z',
    status: 'finished',
    actual: [1, 0],
  })
  const newer = sampleMatch({
    id: 'ucl-2',
    kickoff: '2026-12-10T12:00:00Z',
    status: 'finished',
    actual: [2, 0],
  })
  const upcoming = sampleMatch({ id: 'ucl-3', kickoff: '2026-12-20T12:00:00Z' })
  const picked = recentFinishedMatches([older, upcoming, newer], 1)
  assert.deepEqual(
    picked.map((match) => match.id),
    ['ucl-2'],
  )
  assert.equal(recentFinishedMatches([older, upcoming, newer], 0).length, 0)
})
