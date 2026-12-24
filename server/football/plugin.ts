import type { Plugin } from 'vite'
import { createFootballService } from './service.ts'
import { footballMiddleware } from './middleware.ts'
import { createMatchDetailsService } from './details.ts'
import { createSquadService } from '../squad/service.ts'
import { squadMiddleware } from '../squad/middleware.ts'
import { createMatchOddsService } from './odds.ts'

export function footballPlugin(env: Record<string, string>): Plugin {
  const service = createFootballService({
    season: env.FOOTBALL_SEASON ? Number(env.FOOTBALL_SEASON) : undefined,
    cacheDir: env.FOOTBALL_CACHE_DIR || undefined,
  })
  const squad = createSquadService({
    football: service,
    cacheDir: env.FOOTBALL_CACHE_DIR || undefined,
  })
  const details = createMatchDetailsService(service, {
    cacheDir: env.FOOTBALL_CACHE_DIR || undefined,
  })
  const handleFootball = footballMiddleware(
    service,
    details,
    createMatchOddsService({ apiKey: env.ODDS_API_KEY }),
  )
  return {
    name: 'matchday-official-football',
    configureServer(server) {
      server.middlewares.use(handleFootball)
      server.middlewares.use(squadMiddleware(squad))
    },
    configurePreviewServer(server) {
      server.middlewares.use(handleFootball)
      server.middlewares.use(squadMiddleware(squad))
    },
  }
}
