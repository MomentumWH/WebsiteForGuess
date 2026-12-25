<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { usePreferredReducedMotion, useRafFn, useResizeObserver } from '@vueuse/core'
import AppIcon from '@/components/matchday/AppIcon.vue'
import { createMedallion, engrave } from './medallion'

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const reverse = useTemplateRef<HTMLCanvasElement>('reverse')
const image = useTemplateRef('image')
const reduced = usePreferredReducedMotion()
const yaw = ref(-0.32)
const pitch = ref(0.11)
const spinning = ref(false)
const cool = ref(false)
const unlocked = ref(false)
const dragging = ref(false)
const fallback = ref(false)
let model: ReturnType<typeof createMedallion> = null
let pointer: number | null = null
let lastX = 0
let lastY = 0
let lastTime = 0
let velocity = 0

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：根据水平角度判断背面是否朝向观众，触发首次发现刻字。
const facingBack = computed(() => Math.cos(yaw.value) < -0.86)

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：按帧时间推进自动旋转或松手后的惯性，停止时暂停绘制。
const { pause, resume } = useRafFn(
  ({ delta }) => {
    const seconds = Math.min(delta, 50) / 1000
    yaw.value += seconds * (spinning.value ? 0.72 : velocity)
    velocity *= Math.exp(-5 * seconds)
    if (!spinning.value && Math.abs(velocity) < 0.04) pause()
  },
  { immediate: false },
)

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：更新模型角度和照明，并在第一次正对背面时点亮刻字。
watch([yaw, pitch, cool], () => {
  model?.render(yaw.value, pitch.value, cool.value)
  if (facingBack.value) unlocked.value = true
})

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：同步画布与展台尺寸，调整窗口大小后重新绘制当前视角。
useResizeObserver(canvas, ([entry]) => {
  if (!entry || !model) return
  model.resize(entry.contentRect.width)
  model.render(yaw.value, pitch.value, cool.value)
})

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：加载本地队徽，制作背面图案并初始化渲染器，缺少 WebGL 时使用 CSS 立体效果。
onMounted(async () => {
  const front = image.value!
  await front.decode().catch(() => undefined)
  // 图片解码期间可能已离开展台。
  if (!canvas.value || !reverse.value || !front.naturalWidth) return
  engrave(reverse.value, front)
  model = createMedallion(canvas.value, front, reverse.value)
  fallback.value = !model
  model?.resize(canvas.value.clientWidth)
  model?.render(yaw.value, pitch.value, cool.value)
})

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：离开展台时暂停动画并释放模型、纹理与渲染器。
onUnmounted(() => {
  pause()
  model?.dispose()
})

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：停止旋转和惯性，切换为手动控制。
function stop() {
  pause()
  spinning.value = false
  velocity = 0
}

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：捕获单个鼠标或触屏指针，记录拖动起点和时间。
function grab(event: PointerEvent) {
  if (pointer !== null || event.button !== 0) return
  stop()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  pointer = event.pointerId
  dragging.value = true
  lastX = event.clientX
  lastY = event.clientY
  lastTime = event.timeStamp
}

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：横向无限旋转，纵向限制倾角，按最近的移动速度估算惯性。
function drag(event: PointerEvent) {
  if (event.pointerId !== pointer) return
  const horizontal = (event.clientX - lastX) * 0.011
  yaw.value += horizontal
  pitch.value = Math.max(-0.85, Math.min(0.85, pitch.value - (event.clientY - lastY) * 0.009))
  velocity = Math.max(
    -8,
    Math.min(8, (horizontal * 1000) / Math.max(8, event.timeStamp - lastTime)),
  )
  lastX = event.clientX
  lastY = event.clientY
  lastTime = event.timeStamp
}

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：结束拖动，仅在快速松手且允许动效时继续旋转。
function release(event: PointerEvent) {
  if (event.pointerId !== pointer) return
  pointer = null
  dragging.value = false
  if (
    event.type === 'pointerup' &&
    event.timeStamp - lastTime < 90 &&
    reduced.value !== 'reduce' &&
    Math.abs(velocity) > 0.4
  )
    resume()
}

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：切换自动旋转，暂停时保留当前角度。
function toggleSpin() {
  if (spinning.value) return stop()
  spinning.value = true
  resume()
}

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：停止动画并将队徽转回正面。
function reset() {
  stop()
  yaw.value = 0
  pitch.value = 0
}

// 创建时间：2026-12-25；调用记录：GPT-20261225-002
// 用途与逻辑：用方向键旋转和倾斜队徽，Home 键复位。
function rotateKey(event: { key: string; preventDefault(): void }) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home'].includes(event.key)) return
  event.preventDefault()
  stop()
  if (event.key === 'Home') reset()
  if (event.key === 'ArrowLeft') yaw.value -= Math.PI / 12
  if (event.key === 'ArrowRight') yaw.value += Math.PI / 12
  if (event.key === 'ArrowUp') pitch.value = Math.max(-0.85, pitch.value - 0.15)
  if (event.key === 'ArrowDown') pitch.value = Math.min(0.85, pitch.value + 0.15)
}
</script>

<template>
  <section class="crest-studio" :class="{ cool }">
    <header>
      <span>ARSENAL FC</span>
      <h1>枪手纪念章</h1>
      <p>左右拖动旋转，上下拖动倾斜</p>
    </header>
    <div
      class="stage"
      :class="{ dragging }"
      tabindex="0"
      role="group"
      aria-label="立体队徽，方向键旋转，Home 键复位"
      @pointerdown="grab"
      @pointermove="drag"
      @pointerup="release"
      @pointercancel="release"
      @lostpointercapture="release"
      @keydown="rotateKey"
    >
      <canvas ref="canvas" class="model" :class="{ hidden: fallback }" aria-hidden="true"></canvas>
      <div
        class="fallback"
        :class="{ hidden: !fallback }"
        :style="{ transform: 'rotateY(' + yaw + 'rad) rotateX(' + pitch + 'rad)' }"
      >
        <span
          v-for="n in 9"
          :key="n"
          class="edge"
          :style="{ transform: 'translateZ(' + (n - 5) + 'px)' }"
        ></span>
        <img ref="image" src="/images/arsenal.png" alt="阿森纳队徽" draggable="false" />
        <canvas ref="reverse" width="1000" height="1000" aria-label="阿森纳创立于 1886 年"></canvas>
      </div>
    </div>
    <p class="discovery" :class="{ unlocked }" role="status">
      {{ unlocked ? '1886 · 阿森纳创立之年' : '翻到背面，寻找隐藏刻字' }}
    </p>
    <div class="controls">
      <button type="button" :aria-pressed="spinning" @click="toggleSpin">
        <AppIcon name="refresh" :size="17" />{{ spinning ? '暂停旋转' : '自动旋转' }}
      </button>
      <button type="button" :aria-pressed="cool" @click="cool = !cool">
        <AppIcon name="sun" :size="17" />{{ cool ? '暖光' : '冷光' }}
      </button>
      <button type="button" @click="reset"><AppIcon name="target" :size="17" />复位</button>
    </div>
  </section>
</template>

<style scoped>
.crest-studio {
  --light: #ffb36a;
  --halo: #e8334b;
  --base: #2d0d18;
  display: grid;
  justify-items: center;
  gap: 16px;
  padding: clamp(22px, 4vh, 44px) 12px;
  border: 1px solid #fff2;
  border-radius: 26px;
  text-align: center;
  color: #fff8f2;
  background:
    radial-gradient(
      ellipse at 50% 47%,
      color-mix(in srgb, var(--halo) 55%, transparent),
      transparent 57%
    ),
    linear-gradient(155deg, var(--base), #110c14 85%);
  overflow: hidden;
}
.cool {
  --light: #acddff;
  --halo: #2b72b0;
  --base: #152443;
}
header span {
  font:
    600 12px Georgia,
    serif;
  letter-spacing: 5px;
  color: var(--light);
}
h1 {
  margin: 8px 0;
  font-size: clamp(24px, 3vw, 34px);
}
header p,
.discovery {
  font-size: 14px;
  color: #ebdadd;
}
.stage {
  position: relative;
  width: min(100%, clamp(280px, 52vh, 620px));
  aspect-ratio: 1;
  cursor: grab;
  touch-action: none;
  user-select: none;
  display: grid;
  place-items: center;
  outline-offset: 4px;
  border-radius: 16px;
}
.stage.dragging {
  cursor: grabbing;
}
.stage::before {
  content: '';
  position: absolute;
  inset: 4%;
  border-radius: 50%;
  border: 1px solid #fff2;
  box-shadow:
    0 0 0 18px #fff03a04,
    0 0 0 19px #fff1;
}
.stage::after {
  content: '';
  position: absolute;
  bottom: -2%;
  width: 64%;
  height: 7%;
  background: radial-gradient(ellipse, #10060fd9, transparent 70%);
  pointer-events: none;
}
.model,
.fallback {
  position: absolute;
  width: 100%;
  height: 100%;
}
.fallback {
  width: 89%;
  height: 89%;
  transform-style: preserve-3d;
}
.hidden {
  visibility: hidden;
}
.fallback > * {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.fallback img {
  transform: translateZ(5px);
  backface-visibility: hidden;
}
.fallback canvas {
  transform: rotateY(180deg) translateZ(5px);
  backface-visibility: hidden;
}
.edge {
  background: linear-gradient(110deg, #85552b, var(--light), #bb8a44);
  mask: url('/images/arsenal.png') center / contain no-repeat;
}
.discovery {
  margin: 6px 0 0;
}
.unlocked {
  color: var(--light);
  text-shadow: 0 0 16px var(--light);
}
.controls {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.controls button {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 16px;
  min-height: 44px;
  border: 1px solid #ffffff35;
  border-radius: 24px;
  background: #ffffff12;
  color: inherit;
  cursor: pointer;
  font-size: 14px;
}
.controls button:hover,
.controls button[aria-pressed='true'] {
  border-color: var(--light);
  background: #ffffff23;
}
.controls button:focus-visible,
.stage:focus-visible {
  outline: 2px solid var(--light);
}
@media (max-width: 480px) {
  .controls button {
    padding: 0 10px;
    gap: 4px;
    font-size: 13px;
  }
}
</style>
