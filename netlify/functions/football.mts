import { getStore } from '@netlify/blobs'
import type { Context } from '@netlify/functions'
import { createMatchDetailsService } from '../../server/football/details.ts'
import { footballMiddleware, type FootballResponse } from '../../server/football/middleware.ts'
import { createFootballService } from '../../server/football/service.ts'
import { squadMiddleware } from '../../server/squad/middleware.ts'
import { createSquadService } from '../../server/squad/service.ts'

function createHandler(namespace: string) {
  const store = getStore(namespace)
  const cache = {
    read: (key: string): Promise<unknown> => store.get(key, { type: 'json' }),
    write: async (key: string, value: unknown) => {
      await store.setJSON(key, value)
    },
  }
  const football = createFootballService({
    cache,
    season: process.env.FOOTBALL_SEASON ? Number(process.env.FOOTBALL_SEASON) : undefined,
  })
  const handleFootball = footballMiddleware(
    football,
    createMatchDetailsService(football, { cache }),
  )
  const handleSquad = squadMiddleware(createSquadService({ football, cache }))

  return (request: Request) =>
    new Promise<Response>((resolve) => {
      const url = new URL(request.url)
      const functionPrefix = '/.netlify/functions/football'
      const path = url.pathname.startsWith(functionPrefix)
        ? '/api/football' + url.pathname.slice(functionPrefix.length)
        : url.pathname
      const req = { url: path + url.search, method: request.method }
      const headers = new Headers()
      let status = 200
      const res: FootballResponse = {
        setHeader(name, value) {
          headers.set(name, value)
          return res
        },
        writeHead(code) {
          status = code
          return res
        },
        end(body) {
          resolve(new Response(request.method === 'HEAD' ? null : body, { status, headers }))
        },
      }
      handleSquad(req, res, () =>
        handleFootball(req, res, () => resolve(new Response(null, { status: 404 }))),
      )
    })
}

let handler: ReturnType<typeof createHandler> | undefined

export default function football(request: Request, context: Context) {
  const namespace =
    context.deploy.context === 'production'
      ? 'football-cache-production'
      : `football-cache-${context.deploy.id}`
  handler ??= createHandler(namespace)
  return handler(request)
}
