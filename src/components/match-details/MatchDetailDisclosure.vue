<script setup lang="ts">
import AppIcon from '@/components/matchday/AppIcon.vue'

defineProps<{ title: string; eyebrow?: string }>()
</script>

<template>
  <details class="match-disclosure" open>
    <summary class="match-disclosure-summary">
      <slot name="leading" />
      <span class="match-disclosure-label">
        <span v-if="eyebrow" class="detail-eyebrow">{{ eyebrow }}</span>
        <strong>{{ title }}</strong>
      </span>
      <slot name="meta" />
      <span class="match-disclosure-icon" aria-hidden="true"
        ><AppIcon name="chevron" :size="16"
      /></span>
    </summary>
    <div class="match-disclosure-content">
      <div v-if="$slots.actions" class="match-disclosure-actions"><slot name="actions" /></div>
      <slot />
    </div>
  </details>
</template>

<style scoped>
.match-disclosure-summary {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  border-radius: 10px;
  cursor: pointer;
  list-style: none;
}
.match-disclosure-summary::-webkit-details-marker {
  display: none;
}
.match-disclosure-summary:focus-visible {
  outline: 2px solid var(--md-accent, #a31b37);
  outline-offset: 4px;
}
.match-disclosure-label {
  display: grid;
  gap: 4px;
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.match-disclosure-label strong {
  font-size: clamp(17px, 2vw, 21px);
  line-height: 1.35;
}
.match-disclosure-icon {
  display: grid;
  place-items: center;
  flex: 0 0 30px;
  height: 30px;
  border: 1px solid var(--md-border, #ded7d8);
  border-radius: 50%;
  background: var(--md-soft, #f7f1f2);
  color: var(--md-secondary, #685158);
}
.match-disclosure-summary:hover .match-disclosure-icon {
  color: var(--md-accent, #a31b37);
}
.match-disclosure-icon svg {
  rotate: 90deg;
  transition: rotate 180ms ease;
}
.match-disclosure[open] .match-disclosure-icon svg {
  rotate: -90deg;
}
.match-disclosure[open] > .match-disclosure-content {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--md-border, #ded7d8);
  animation: match-disclosure-enter 180ms ease-out both;
}
.match-disclosure-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 10px;
}
@keyframes match-disclosure-enter {
  from {
    opacity: 0;
    translate: 0 -4px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .match-disclosure-icon svg {
    transition: none;
  }
  .match-disclosure[open] > .match-disclosure-content {
    animation: none;
  }
}
</style>
