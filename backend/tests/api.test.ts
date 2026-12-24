import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { createBackendServer } from '../src/api/server.ts'
import { createRepository } from '../src/db/repository.ts'
import { AuthService } from '../src/services/auth.ts'
import { PredictionService } from '../src/services/prediction.ts'
import { AnalyticsService } from '../src/services/analytics.ts'
import { IngestService } from '../src/sources/ingest.ts'
import { sampleMatch, testConfig } from './helpers.ts'

test('HTTP 接口提供兼容赛程契约、登录预测、分析查询与管理员鉴权', async () => {
  const ctx = await testConfig()
  const config = {
    ...ctx.config,
    bootstrapAdminEmail: 'admin@example.com',
    bootstrapAdminPassword: 'strong-pass',
  }
  const repo = await createRepository(config)
  const match = sampleMatch()
  await repo.upsertMatches([match])
  const auth = new AuthService(repo, config)
  await auth.ensureBootstrapAdmin()
  const predictions = new PredictionService(repo, () => Date.parse(match.kickoff) - 60_000)
  const analytics = new AnalyticsService(repo)
  const ingest = new IngestService(repo, config, async () => {
    throw new Error('测试中不使用外部数据')
  })
  const server = createBackendServer({ repo, config, auth, predictions, analytics, ingest })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address() as AddressInfo
  const base = `http://127.0.0.1:${address.port}`
  try {
    const health = await fetch(`${base}/api/health`).then((response) => response.json())
    assert.equal((health as { status: string }).status, 'ok')

    for (const path of [
      '/api/football/matches',
      '/api/football/matches/pl-1001',
      '/api/football/matches/pl-1001/odds',
      '/api/football/matches/pl-1001/lineups',
      '/api/football/arsenal/squad',
      '/api/analytics/team-form?matchId=pl-1001',
      '/api/analytics/player-summary',
      '/api/analytics/match-trend?matchId=pl-1001',
    ]) {
      const response = await fetch(base + path)
      assert.equal(response.status, 401, path)
      await response.body?.cancel()
    }

    const registered = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123' }),
    })
    assert.equal(registered.status, 201)
    assert.equal(((await registered.json()) as { user: { nickname: string } }).user.nickname, '')

    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'fan@example.com', password: 'password123' }),
    }).then((response) => response.json() as Promise<{ token: string }>)
    const headers = {
      'content-type': 'application/json',
      authorization: `Bearer ${login.token}`,
    }

    const profilePath = `${base}/api/users/me/profile`
    const passwordPath = `${base}/api/users/me/password`
    const avatar =
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCGADUV/9k='
    const profile = {
      nickname: '看台球迷',
      avatar,
      arsenalSince: '2004-05-15',
      age: 27,
      gender: 'other',
      favoritePlayer: '亨利',
    }
    const unauthorized = await fetch(profilePath, { method: 'PUT', body: '{}' })
    assert.equal(unauthorized.status, 401)
    const invalidProfile = await fetch(profilePath, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ ...profile, avatar: 'data:image/svg+xml;base64,PHN2Zz4=' }),
    })
    assert.equal(invalidProfile.status, 400)
    const invalidDate = await fetch(profilePath, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ arsenalSince: '2004-02-30' }),
    })
    assert.equal(invalidDate.status, 400)
    const updated = await fetch(profilePath, {
      method: 'PUT',
      headers,
      body: JSON.stringify(profile),
    })
    assert.equal(updated.status, 200)
    const loaded = await fetch(`${base}/api/users/me`, { headers }).then((response) =>
      response.json(),
    )
    assert.deepEqual((loaded as { profile: unknown }).profile, profile)
    const cleared = await fetch(profilePath, { method: 'PUT', headers, body: '{}' })
    assert.equal(cleared.status, 200)
    assert.deepEqual(
      ((await cleared.json()) as { profile: unknown }).profile,
      Object.fromEntries(Object.keys(profile).map((key) => [key, null])),
    )

    const feed = await fetch(`${base}/api/football/matches`, { headers })
    assert.equal(feed.status, 200)
    const schedule = (await feed.json()) as { scope: string; matches: unknown[] }
    assert.equal(schedule.scope, 'competitions')
    assert.equal(schedule.matches.length, 1)

    const detail = await fetch(`${base}/api/football/matches/pl-1001`, { headers })
    assert.equal(detail.status, 200)
    assert.equal(((await detail.json()) as { match: { id: string } }).match.id, 'pl-1001')

    const odds = await fetch(`${base}/api/football/matches/pl-1001/odds`, { headers })
    assert.equal(odds.status, 200)
    assert.deepEqual(await odds.json(), { status: 'unconfigured' })

    const unknownLineup = await fetch(`${base}/api/football/matches/pl-999999/lineups`, { headers })
    assert.equal(unknownLineup.status, 404)
    await unknownLineup.body?.cancel()

    const forbidden = await fetch(`${base}/api/admin/sources`, { headers })
    assert.equal(forbidden.status, 403)

    const saved = await fetch(`${base}/api/predictions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        matchId: 'pl-1001',
        prediction: { home: 2, away: 0, confidence: 70, note: '看好主队' },
      }),
    })
    assert.equal(saved.status, 201)

    const summary = await fetch(`${base}/api/analytics/prediction-summary`, { headers }).then(
      (response) => response.json(),
    )
    assert.equal((summary as { total: number }).total, 1)

    const adminLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'strong-pass' }),
    }).then((response) => response.json() as Promise<{ token: string }>)
    const adminSources = await fetch(`${base}/api/admin/sources`, {
      headers: { authorization: `Bearer ${adminLogin.token}` },
    })
    assert.equal(adminSources.status, 200)

    const missing = await fetch(`${base}/api/unknown`)
    assert.equal(missing.status, 404)

    const logout = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers })
    assert.equal(logout.status, 200)
    const revoked = await fetch(`${base}/api/football/matches`, { headers })
    assert.equal(revoked.status, 401)

    const signIn = (password: string) =>
      fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'fan@example.com', password }),
      })
    const [first, second] = await Promise.all([signIn('password123'), signIn('password123')])
    const current = (await first.json()) as { token: string }
    const other = (await second.json()) as { token: string }
    const change = (currentPassword: string) =>
      fetch(passwordPath, {
        method: 'PUT',
        headers: { ...headers, authorization: `Bearer ${current.token}` },
        body: JSON.stringify({ currentPassword, newPassword: 'new-password456' }),
      })
    assert.equal((await change('incorrect')).status, 400)
    assert.equal((await change('password123')).status, 200)
    for (const session of [current, other]) {
      assert.equal(
        (
          await fetch(`${base}/api/users/me`, {
            headers: { authorization: `Bearer ${session.token}` },
          })
        ).status,
        401,
      )
    }
    assert.equal((await signIn('password123')).status, 401)
    assert.equal((await signIn('new-password456')).status, 200)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await repo.close()
    await ctx.cleanup()
  }
})
