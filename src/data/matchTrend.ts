import { eventTime, type MatchEvents } from './matchEvents.ts'
import type { Match } from './matches.ts'
import type { MatchStatistics } from './matchStatistics.ts'

export const trendPeriodMinutes = 5

export function buildMatchTrend(
  match: Match,
  timeline?: MatchEvents,
  statistics?: MatchStatistics,
) {
  if (
    !match.actual ||
    !timeline ||
    timeline.source.state === 'error' ||
    timeline.matchId !== match.id ||
    timeline.homeTeamId !== match.home.id ||
    timeline.awayTeamId !== match.away.id
  )
    return null

  const periods = Array.from({ length: 90 / trendPeriodMinutes }, (_, index) => {
    const end = (index + 1) * trendPeriodMinutes
    const start = index === 0 ? 0 : index * trendPeriodMinutes + 1
    return { end, label: `${start}–${end}′`, home: [] as string[], away: [] as string[] }
  })

  const events = [...timeline.events].sort(
    (a, b) =>
      (a.minute ?? Infinity) - (b.minute ?? Infinity) ||
      (a.addedMinute ?? 0) - (b.addedMinute ?? 0) ||
      (a.second ?? 0) - (b.second ?? 0),
  )
  for (const event of events) {
    if (event.type !== 'goal' || /EXTRA|OVERTIME|SHOOT_?OUT|^PENALTIES$/i.test(event.phase))
      continue
    // 缺少进球时间时无法定位比分变化，补时按事件的基础分钟归入所属半场。
    if (event.minute === null) return null
    if (event.minute > 90) continue
    const period = periods[periodIndex(event.minute)]!
    if (event.teamId !== match.home.id && event.teamId !== match.away.id) return null
    const side = event.teamId === match.home.id ? 'home' : 'away'
    period[side].push(eventTime(event))
  }

  let homeScore = 0
  let awayScore = 0
  const result = periods.map((period) => {
    homeScore += period.home.length
    awayScore += period.away.length
    return { ...period, homeScore, awayScore }
  })
  // 只有进球事件与常规时间赛果一致时，才可将其他区间显示为零进球。
  if (homeScore !== match.actual[0] || awayScore !== match.actual[1]) return null
  const halftime = result[45 / trendPeriodMinutes - 1]!
  if (
    match.halfTimeScore &&
    (halftime.homeScore !== match.halfTimeScore[0] || halftime.awayScore !== match.halfTimeScore[1])
  )
    return null

  const shots = periods.map((period) => [period.home.length, period.away.length] as const)
  const totals = [0, 1].map((side) => ({
    shots: shots.map((goals) => goals[side]!),
    targets: shots.map((goals) => goals[side]!),
  }))
  for (const shot of timeline.shots ?? []) {
    const counts = totals[shot.teamId === match.home.id ? 0 : 1]!
    const index = periodIndex(shot.minute)
    counts.shots[index]!++
    if (shot.onTarget) counts.targets[index]!++
  }
  // 事件分使用记录到的射门。五项综合分还需独立的全场射门统计对账。
  const hasShots = timeline.shots !== undefined && timeline.shots.length > 0
  const shotsVerified =
    timeline.shots !== undefined &&
    statistics?.matchId === match.id &&
    statistics.source.state !== 'error' &&
    (!match.finalScore || match.finalScore.every((n, side) => n === match.actual![side])) &&
    totals.every(
      (counts, side) =>
        counts.shots.reduce((sum, n) => sum + n, 0) === statistics.metrics.shots[side] &&
        counts.targets.reduce((sum, n) => sum + n, 0) === statistics.metrics.shotsOnTarget[side],
    )
  const mode: 'full' | 'events' | 'goals' =
    shotsVerified && timeline.fiveMinuteMetrics ? 'full' : hasShots ? 'events' : 'goals'
  const chartPeriods = result.map((period, index) => {
    const metrics = timeline.fiveMinuteMetrics?.[index]
    const sides = totals.map((counts, side) => {
      const goals = side === 0 ? period.home.length : period.away.length
      const shots = mode !== 'goals' ? counts.shots[index]! : null
      const targets = mode !== 'goals' ? counts.targets[index]! : null
      const possession = metrics?.possession[side] ?? null
      const attacks = metrics?.dangerousAttacks[side] ?? null
      const value =
        mode === 'goals'
          ? goals
          : Math.round(
              (goals * 8 +
                shots! +
                targets! * 2 +
                (mode === 'full' ? possession! / 10 + attacks! * 2 : 0)) *
                10,
            ) / 10
      return { value, goals, shots, targets, possession, attacks }
    })
    return { ...period, homeMetrics: sides[0]!, awayMetrics: sides[1]! }
  })

  return {
    mode,
    shotsVerified,
    periods: chartPeriods,
    maxValue: Math.max(
      1,
      ...chartPeriods.flatMap((p) => [p.homeMetrics.value, p.awayMetrics.value]),
    ),
  }
}

function periodIndex(minute: number): number {
  return Math.max(0, Math.ceil(minute / trendPeriodMinutes) - 1)
}
