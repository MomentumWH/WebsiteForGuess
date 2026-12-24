import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeMatchLineup, createMatchLineupService } from '../server/football/lineups.ts'
import { teams, type Match } from '../src/data/matches.ts'

const now = Date.parse('2026-12-24T00:00:00Z')
const match: Match = {
  id: 'pl-100',
  league: 'pl',
  season: 2026,
  round: '',
  venue: '',
  status: 'finished',
  kickoff: '2026-12-23T16:00:00Z',
  home: { ...teams.arsenal!, officialId: '3' },
  away: { ...teams.city!, officialId: '43' },
}
const formation = [1, 4, 2, 3, 1]
function plSide(teamId: string, offset: number) {
  const players = Array.from({ length: 12 }, (_, i) => ({
    id: String(offset + i),
    firstName: 'First',
    lastName: `Player ${i}`,
    shirtNum: String(i + 1),
    position: i === 11 ? 'Substitute' : i === 0 ? 'Goalkeeper' : 'Midfielder',
  }))
  let index = 0
  const lineup = formation.map((count) => players.slice(index, (index += count)).map((p) => p.id))
  return {
    teamId,
    players: [...players].reverse(),
    lineup,
    subs: [players[11]!.id],
    formation: '4-2-3-1',
  }
}

test('PL uses official team identities, ordered formation rows and explicit substitutes', () => {
  const home = plSide('3', 100)
  const away = plSide('43', 200)
  const value = normalizeMatchLineup([away, home], match)
  assert.deepEqual(value.home?.rows, [1, 4, 2, 3, 1])
  assert.equal(value.home?.starters[0]?.id, '100')
  assert.equal(value.away?.bench?.[0]?.id, '211')
  const missing = normalizeMatchLineup([{ ...home, lineup: undefined }, away], match)
  assert.equal(missing.home?.rows, null)
  assert.equal(missing.home?.starters.length, 11)
  assert.equal(missing.home?.bench?.length, 1)
  assert.throws(() => normalizeMatchLineup([home, { ...away, teamId: '99' }], match))
})

test('UEFA uses tactical coordinates and keeps bench entries separate', () => {
  const fixture = { ...match, id: 'ucl-200', league: 'ucl' as const }
  const entry = (id: number, x: number, y: number) => ({
    player: { id: String(id), internationalName: `Player ${id}` },
    jerseyNumber: id,
    type: id === 1 ? 'GOALKEEPER' : 'PLAYER',
    fieldCoordinate: { x, y },
  })
  let number = 0
  const field = formation
    .flatMap((count, y) => Array.from({ length: count }, (_, x) => entry(++number, x, y)))
    .reverse()
  const home = { team: { id: '3' }, field, bench: [entry(12, 0, 0)] }
  const value = normalizeMatchLineup({ homeTeam: home }, fixture)
  assert.deepEqual(value.home?.rows, formation)
  assert.deepEqual(
    value.home?.starters.map((p) => p.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  )
  assert.equal(value.home?.bench?.[0]?.number, 12)
  assert.equal(value.away, null)
  const noCoordinates = field.map((p) => ({ ...p, fieldCoordinate: undefined }))
  assert.equal(
    normalizeMatchLineup({ homeTeam: { ...home, field: noCoordinates } }, fixture).home?.rows,
    null,
  )
})

test('late publication window and concurrent requests keep lineup traffic bounded', async () => {
  let calls = 0
  const service = createMatchLineupService(
    async () => {
      calls++
      return Response.json([plSide('3', 100), plSide('43', 200)])
    },
    () => now,
  )
  const future = { ...match, status: 'upcoming' as const, kickoff: '2026-12-24T03:00:00Z' }
  assert.equal((await service.getLineup(future)).home, null)
  assert.equal(calls, 0)
  const [first, second] = await Promise.all([service.getLineup(match), service.getLineup(match)])
  assert.deepEqual(first, second)
  assert.deepEqual(await service.getLineup(match), first)
  assert.equal(calls, 1)
})
