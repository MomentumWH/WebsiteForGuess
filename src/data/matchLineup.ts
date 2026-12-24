import type { Match } from './matches.ts'

export interface LineupPlayer {
  id: string
  name: string
  shortName: string
  number: number | null
  captain: boolean
}

export interface TeamMatchLineup {
  teamId: string
  starters: LineupPlayer[]
  bench: LineupPlayer[] | null
  // 各排从门将到前锋，人数总和为 11。位置资料缺失时仅显示名单。
  rows: number[] | null
}

export interface MatchLineup {
  matchId: string
  home: TeamMatchLineup | null
  away: TeamMatchLineup | null
}

export function canLoadMatchLineup(match: Match, now: number): boolean {
  if (match.status === 'finished' || match.status === 'live') return true
  const kickoff = Date.parse(match.kickoff)
  return match.status === 'upcoming' && Number.isFinite(kickoff) && kickoff - now <= 120 * 60_000
}

export function isMatchLineup(value: unknown, match: Match): value is MatchLineup {
  if (!value || typeof value !== 'object') return false
  const { matchId, home, away } = value as MatchLineup
  const validPlayer = (p: LineupPlayer) =>
    p &&
    typeof p.id === 'string' &&
    /^\d+$/.test(p.id) &&
    typeof p.name === 'string' &&
    !!p.name.trim() &&
    typeof p.shortName === 'string' &&
    !!p.shortName.trim() &&
    typeof p.captain === 'boolean' &&
    (p.number === null || (Number.isInteger(p.number) && p.number >= 0 && p.number <= 999))
  const validSide = (side: TeamMatchLineup | null, id: string) => {
    if (side === null) return true
    if (
      !side ||
      side.teamId !== id ||
      !Array.isArray(side.starters) ||
      side.starters.length > 11 ||
      (side.bench !== null && (!Array.isArray(side.bench) || side.bench.length > 30))
    )
      return false
    const players = [...side.starters, ...(side.bench ?? [])]
    return (
      players.every(validPlayer) &&
      new Set(players.map((p) => p.id)).size === players.length &&
      (side.rows === null ||
        (Array.isArray(side.rows) &&
          side.rows[0] === 1 &&
          side.rows.length >= 3 &&
          side.rows.length <= 6 &&
          side.rows.every((row) => Number.isInteger(row) && row >= 1 && row <= 6) &&
          side.starters.length === 11 &&
          side.rows.reduce((sum, count) => sum + count, 0) === 11))
    )
  }
  return matchId === match.id && validSide(home, match.home.id) && validSide(away, match.away.id)
}
