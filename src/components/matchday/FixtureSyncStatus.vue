<script setup lang="ts">
import { computed, nextTick, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import type { FootballSource } from '@/data/football'
import AppIcon from './AppIcon.vue'
import FixtureSyncOverlay from './FixtureSyncOverlay.vue'
const props = defineProps<{
  sources: FootballSource[]
  loading: boolean
  error: string
  readAt: string | null
}>()
const emit = defineEmits<{ refresh: [] }>()
type Feedback = 'idle' | 'loading' | 'success' | 'warning' | 'error'
const feedback = shallowRef<Feedback>('idle')
const syncButton = useTemplateRef<HTMLElement>('syncButton')
// 注释修改时间：2026-10-22
// 用途与逻辑：合并同步忙碌状态，外部请求或手动反馈仍在加载时均视为忙碌。
const busy = computed(() => props.loading || feedback.value === 'loading')
// 修改时间：2026-12-22；调用记录：GPT-20261222-002
// 用途与逻辑：按读取状态显示刷新、完成、来源异常或重试文案。
const buttonLabel = computed(() => {
  // 忙碌状态优先于历史反馈，避免请求过程中出现可再次同步的提示。
  if (busy.value) return '正在读取'
  if (feedback.value === 'success') return '读取完成'
  if (feedback.value === 'warning') return '查看来源状态'
  if (feedback.value === 'error') return '重新读取'
  return '刷新赛程'
})
// 修改时间：2026-12-22；调用记录：GPT-20261222-002
// 用途与逻辑：分别提示赛程读取结果和数据来源状态。
const feedbackTitle = computed(() => {
  // 根据手动同步阶段选择标题，未完成状态统一使用默认说明。
  if (feedback.value === 'loading') return '正在读取英超与欧冠赛程'
  if (feedback.value === 'success') return '赛程与赛果已读取'
  if (feedback.value === 'warning') return '已读取赛程，来源状态需留意'
  return '本次未能读取赛程'
})
// 修改时间：2026-12-22；调用记录：GPT-20261222-002
// 用途与逻辑：说明数据由赛事服务返回，并按读取结果和来源时间提示缓存或缺失。
const feedbackDescription = computed(() => {
  // 加载与成功直接反馈，其余情况根据已有时间区分缓存与数据缺失。
  if (feedback.value === 'loading') return '正在向赛事服务请求当前可用的赛程与赛果。'
  if (feedback.value === 'success') return '各联赛最近一次官方同步时间见页面上的来源状态。'
  return props.sources.some((source) => source.updatedAt)
    ? '页面继续显示可用的赛事数据。'
    : '暂时没有可用的赛事数据，请稍后重试。'
})
let startedAt = 0
let feedbackTimer: number | undefined
// 注释修改时间：2026-10-22
// 用途与逻辑：关闭同步反馈，取消反馈计时并切回空闲，视图更新后按需恢复按钮焦点。
function dismissFeedback() {
  // 先停止反馈计时并关闭提示，避免旧定时器再次改写状态。
  window.clearTimeout(feedbackTimer)
  feedback.value = 'idle'
  // 等待视图更新后，在外部请求已经结束时恢复同步按钮焦点。
  void nextTick(() => {
    // 只在没有同步请求进行时恢复焦点，避免聚焦不可操作的按钮。
    if (!props.loading) syncButton.value?.focus({ preventScroll: true })
  })
}
// 注释修改时间：2026-10-22
// 用途与逻辑：请求手动同步，拦截重复操作，记录开始时间并进入加载反馈，再向上通知刷新。
function requestRefresh() {
  // 忙碌期间拒绝再次刷新，避免重复请求和重叠反馈。
  if (busy.value) return
  // 重置计时起点并进入加载阶段，再通知父组件执行实际同步。
  window.clearTimeout(feedbackTimer)
  startedAt = Date.now()
  feedback.value = 'loading'
  emit('refresh')
}
// 注释修改时间：2026-10-22
// 用途与逻辑：监听请求结束，仅处理手动同步反馈，保证最短展示时间后计算结果并安排关闭。
watch(
  () => props.loading,
  (loading) => {
    // Background refreshes stay quiet; this feedback follows the user's click.
    // 只跟踪用户主动触发的反馈，不让后台自动刷新弹出提示。
    if (feedback.value !== 'loading') return
    window.clearTimeout(feedbackTimer)
    // 请求仍进行时继续等待，结束后再安排结果反馈。
    if (loading) return
    // Keep fast cached responses readable without delaying the actual data update.
    feedbackTimer = window.setTimeout(
      () => {
        // 结合请求错误和两个联赛的来源状态，判定失败、成功或部分更新。
        feedback.value = props.error
          ? 'error'
          : props.sources.length === 2 &&
              props.sources.every((source) => source.state === 'success')
            ? 'success'
            : 'warning'
        // 按结果类型设置关闭延迟，成功提示较短，异常提示留出阅读时间。
        feedbackTimer = window.setTimeout(
          dismissFeedback,
          feedback.value === 'success' ? 1200 : 2600,
        )
      },
      Math.max(0, 900 - (Date.now() - startedAt)),
    )
  },
)
// 注释修改时间：2026-10-22
// 用途与逻辑：卸载时取消反馈定时器，防止组件销毁后仍更新提示状态。
onUnmounted(() => window.clearTimeout(feedbackTimer))
// 修改时间：2026-12-22；调用记录：GPT-20261222-002
// 用途与逻辑：按上海时区格式化官方同步和页面读取时间，缺失时显示对应说明。
function updatedLabel(value: string | null, fallback: string) {
  return value
    ? new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(value))
    : fallback
}
</script>
<template>
  <section class="sync-status" aria-label="赛事数据来源与刷新" :aria-busy="busy">
    <div class="sync-sources" role="status" aria-live="polite">
      <span v-if="!sources.length">{{ loading ? '正在读取赛程…' : '暂无赛事来源状态' }}</span>
      <span
        v-for="source in sources"
        :key="source.league"
        class="sync-source"
        :class="source.state"
      >
        <i></i
        ><a
          :href="
            source.league === 'pl'
              ? 'https://www.premierleague.com/en/matches'
              : 'https://www.uefa.com/uefachampionsleague/clubs/52280--arsenal/matches/'
          "
          target="_blank"
          rel="noopener noreferrer"
          >{{ source.league === 'pl' ? '英超' : '欧冠' }}</a
        >
        {{
          source.state === 'success'
            ? '数据可用'
            : source.state === 'stale'
              ? '使用缓存'
              : '暂无数据'
        }}
        <small>官方同步 {{ updatedLabel(source.updatedAt, '暂无记录') }}</small>
      </span>
      <span class="sync-read-time">页面读取 {{ updatedLabel(readAt, '尚未成功') }}</span>
    </div>
    <button
      ref="syncButton"
      type="button"
      class="sync-button"
      :class="{ 'is-loading': busy, 'is-success': feedback === 'success' && !busy }"
      :disabled="busy"
      @click="requestRefresh"
    >
      <span class="button-content">
        <AppIcon v-if="feedback === 'success' && !busy" name="check" :size="15" />
        <svg
          v-else
          class="sync-icon"
          :class="{ spinning: busy }"
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M20 7a9 9 0 0 0-15-1L3 9m0-5v5h5M4 17a9 9 0 0 0 15 1l2-3m0 5v-5h-5" />
        </svg>
        <span>{{ buttonLabel }}</span>
      </span>
    </button>
    <FixtureSyncOverlay
      :phase="feedback"
      :title="feedbackTitle"
      :description="feedbackDescription"
      :sources="sources"
      @dismiss="dismissFeedback"
    />
    <p v-if="error && !busy" class="sync-message" role="alert">
      {{ error }}{{ sources.some((s) => s.updatedAt) ? '，当前保留上次成功数据。' : '。' }}
    </p>
    <p v-for="source in sources.filter((s) => s.message)" :key="source.league" class="sync-message">
      {{ source.league === 'pl' ? '英超' : '欧冠' }}：{{
        source.state === 'success' ? source.message : '赛事来源暂未返回最新数据。'
      }}
    </p>
  </section>
</template>
<style scoped>
.sync-status {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  margin: 16px 0 20px;
  font-size: 15px;
  color: var(--md-secondary, #6d7e6f);
}
.sync-sources {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
}
.sync-source {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.sync-source i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #329265;
}
.sync-source.stale i,
.sync-source.error i {
  background: #be8743;
}
.sync-source a {
  color: inherit;
  text-underline-offset: 3px;
}
.sync-source small,
.sync-read-time {
  align-self: center;
  color: var(--md-muted, #929d91);
  font-size: 14px;
}
.sync-button {
  position: relative;
  overflow: hidden;
  min-width: 108px;
  border: 1px solid var(--md-border, #d9e4d4);
  color: var(--md-text, #315f49);
  background: var(--md-surface, #fff);
  padding: 7px 12px;
  border-radius: 6px;
  cursor: pointer;
}
.sync-button:disabled {
  opacity: 1;
  cursor: wait;
}
.sync-button:hover:not(:disabled) {
  background: var(--md-soft, #f0f5eb);
  border-color: var(--md-accent, #b3c9a8);
}
.sync-button.is-loading {
  color: #fff9f8;
  background: #b30d2b;
  border-color: var(--md-accent, #315e42);
  box-shadow: 0 3px 10px #b30d2b20;
}
.sync-button.is-success {
  background: var(--md-soft, #eaf2e3);
  border-color: var(--md-border, #d1e1c6);
}
.button-content {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}
.spinning {
  animation: sync-spin 1.35s linear infinite;
}
@keyframes sync-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 520px) {
  .sync-sources {
    display: grid;
    gap: 7px;
  }
  .sync-button {
    min-width: 103px;
  }
}
.sync-message {
  flex-basis: 100%;
  color: var(--md-warning, #98713c);
  margin: 0;
  line-height: 1.6;
}
</style>
