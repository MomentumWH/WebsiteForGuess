import type { Prediction } from '../../src/data/matches.ts'

export type { League, Match, Prediction, Stats, Team } from '../../src/data/matches.ts'
export type { Competition, FootballFeed, FootballSource } from '../../src/data/football.ts'
export type { MatchDetails, MatchHistorySource } from '../../src/data/matchDetails.ts'
export type {
  MatchStatistics,
  StatisticKey,
  StatisticValues,
} from '../../src/data/matchStatistics.ts'
export type {
  EventPlayer,
  MatchEvent,
  MatchEvents,
  MatchPeriodMetrics,
  MatchShot,
} from '../../src/data/matchEvents.ts'
export type {
  Metric,
  Metrics,
  PlayerPerformance,
  PlayerSummary,
  SquadFeed,
  SquadPlayer,
  SquadSource,
} from '../../src/data/squad.ts'

export interface AuthUser {
  id: string
  email: string
  nickname: string
  role: 'admin' | 'user'
  createdAt: string
}

export interface Session {
  token: string
  userId: string
  createdAt: string
  expiresAt: string
  revokedAt: string | null
}

export interface StoredPrediction extends Prediction {
  userId: string
  matchId: string
  updatedAt: string
}

export interface PredictionAudit {
  id: string
  userId: string
  matchId: string
  action: 'create' | 'update' | 'delete' | 'import'
  previous: Prediction | null
  next: Prediction | null
  at: string
}

export interface IngestRun {
  id: string
  sourceId: string
  kind: string
  season: number
  startedAt: string
  finishedAt: string | null
  status: 'running' | 'success' | 'error'
  error: string
  itemCount: number
}

export interface RawPayload {
  id: string
  runId: string
  sourceId: string
  url: string
  hash: string
  body: string
  fetchedAt: string
}

export interface SourceHealth {
  sourceId: string
  state: 'success' | 'stale' | 'error'
  lastSuccessAt: string | null
  lastErrorAt: string | null
  consecutiveFailures: number
  message: string
}
