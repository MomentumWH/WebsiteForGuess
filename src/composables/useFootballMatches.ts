import { computed, onMounted, onUnmounted, shallowRef } from 'vue'
import { isFootballFeed, type FootballFeed, type FootballSource } from '@/data/football'
import { fetchFootball } from '@/utils/request'

const CACHE_KEY = 'matchday.official-fixtures.v2'
export function useFootballMatches() {
  const feed = shallowRef<FootballFeed | null>(null)
  const loading = shallowRef(false)
  const error = shallowRef('')
  const readAt = shallowRef<string | null>(null)
  const offline = shallowRef(false)
  let disposed = false
  let controller: AbortController | undefined
  let timer: number | undefined
  try {
    const value: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
    if (isFootballFeed(value)) {
      feed.value = value
      offline.value = true
    }
  } catch {
    /* The page can still synchronize without local storage. */
  }
  const matches = computed(() => feed.value?.matches ?? [])
  const sources = computed<FootballSource[]>(
    () =>
      feed.value?.sources.map((s) =>
        offline.value && s.updatedAt ? { ...s, state: 'stale' } : s,
      ) ?? [],
  )
  const seasonLabel = computed(() =>
    feed.value
      ? `${feed.value.season} / ${String(feed.value.season + 1).slice(-2)} 赛季`
      : '阿森纳 · 英超 / 欧冠',
  )
  async function refresh() {
    if (loading.value || disposed) return
    loading.value = true
    controller = new AbortController()
    const timeout = window.setTimeout(() => controller?.abort(), 30_000)
    try {
      const response = await fetchFootball('/api/football/matches', {
        signal: controller.signal,
        cache: 'no-store',
      })
      const value: unknown = await response.json().catch(() => null)
      if (!isFootballFeed(value)) {
        throw new Error(response.ok ? '赛事服务返回的数据无效' : '暂时无法读取赛事服务')
      }
      if (disposed) return
      if (!response.ok) {
        // 服务端未能读取可用数据时保留浏览器里的上一份赛程。
        feed.value ??= value
        offline.value = true
        error.value = '赛事服务暂时没有可用数据'
        return
      }
      feed.value = value
      offline.value = false
      error.value = ''
      readAt.value = new Date().toISOString()
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(value))
      } catch {
        /* Optional browser cache. */
      }
    } catch (cause) {
      if (disposed) return
      offline.value = true
      error.value =
        cause instanceof Error && cause.name !== 'AbortError'
          ? cause.message
          : '读取赛程超时，请稍后重试'
    } finally {
      window.clearTimeout(timeout)
      loading.value = false
    }
  }
  function onVisible() {
    if (document.visibilityState === 'visible') void refresh()
  }
  onMounted(() => {
    void refresh()
    timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 60_000)
    document.addEventListener('visibilitychange', onVisible)
  })
  onUnmounted(() => {
    disposed = true
    controller?.abort()
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  })
  return { matches, sources, seasonLabel, loading, error, readAt, refresh }
}
