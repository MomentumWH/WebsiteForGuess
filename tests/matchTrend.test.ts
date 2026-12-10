import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMatchTrend } from '../src/data/matchTrend.ts'
import { emptyStatistics, type MatchStatistics } from '../src/data/matchStatistics.ts'
import type { MatchEvents } from '../src/data/matchEvents.ts'
import type { Match } from '../src/data/matches.ts'

const match: Match = {
  id: 'pl-1',
  league: 'pl',
  round: '1',
  kickoff: '2026-01-01',
  venue: '',
  actual: [1, 0],
  home: { id: 'home', name: '主队', short: 'H', color: '#000' },
  away: { id: 'away', name: '客队', short: 'A', color: '#fff' },
}
const source = {
  league: 'pl' as const,
  state: 'success' as const,
  label: '',
  url: '',
  message: '',
  updatedAt: null,
}
const timeline: MatchEvents = {
  matchId: 'pl-1',
  season: 2026,
  homeTeamId: 'home',
  awayTeamId: 'away',
  checkedAt: '2026-01-01',
  source,
  completeness: 'complete',
  events: [
    {
      id: 'goal',
      type: 'goal',
      teamId: 'home',
      minute: 45,
      addedMinute: 2,
      second: null,
      timestamp: null,
      phase: 'FIRST_HALF',
      player: null,
      assist: null,
    },
  ],
  shots: [{ teamId: 'away', minute: 55, onTarget: false }],
}
const statistics: MatchStatistics = {
  matchId: 'pl-1',
  season: 2026,
  homeTeamId: 'home',
  awayTeamId: 'away',
  period: 'full-match',
  checkedAt: '2026-01-01',
  source,
  metrics: { ...emptyStatistics(), shots: [1, 1], shotsOnTarget: [1, 0] },
}

test('stoppage time and verified shots are assigned to five-minute periods', () => {
  const trend = buildMatchTrend(match, timeline, statistics)
  assert.equal(trend?.mode, '事件威胁分')
  assert.deepEqual(trend?.periods[8]?.goals, [1, 0])
  assert.deepEqual(trend?.periods[8]?.score, [11, 0])
  assert.deepEqual(trend?.periods[10]?.score, [0, 1])
})

test('missing or mismatched source data never fabricates a trend', () => {
  assert.equal(buildMatchTrend(match, { ...timeline, completeness: 'partial' }, statistics), null)
  assert.equal(buildMatchTrend({ ...match, actual: [2, 0] }, timeline, statistics), null)
  assert.equal(buildMatchTrend(match, timeline)?.mode, '进球走势')
})

test('complete five-minute metrics contribute only with verified shots', () => {
  const metrics = Array.from({ length: 18 }, () => ({
    possession: [60, 40] as [number, number],
    dangerousAttacks: [2, 1] as [number, number],
  }))
  const trend = buildMatchTrend(match, { ...timeline, fiveMinuteMetrics: metrics }, statistics)
  assert.equal(trend?.mode, '综合威胁分')
  assert.deepEqual(trend?.periods[8]?.score, [21, 6])
})
