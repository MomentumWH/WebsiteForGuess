<script setup lang="ts">
import LoginForm from '@/components/auth/LoginForm.vue'
import AppIcon from '@/components/matchday/AppIcon.vue'
import { useAppStore } from '@/stores/modules/app'

const appStore = useAppStore()
</script>

<template>
  <main class="login-page" :data-theme="appStore.theme">
    <div class="login-shell">
      <header class="login-header">
        <div class="brand">
          <img src="/images/arsenal.png" alt="" width="31" height="37" />
          <span>MATCHDAY</span>
        </div>
        <button
          class="theme-switch"
          type="button"
          aria-label="深色模式"
          :aria-pressed="appStore.theme === 'dark'"
          @click="appStore.toggleTheme()"
        >
          <AppIcon :name="appStore.theme === 'dark' ? 'sun' : 'moon'" :size="19" />
        </button>
      </header>

      <div class="login-card">
        <div class="login-visual" aria-hidden="true">
          <div class="visual-content">
            <img src="/images/arsenal.png" class="crest" alt="" width="88" height="102" />
            <div class="visual-title">NORTH<br />LONDON<span>.</span></div>
            <div class="visual-rule"></div>
          </div>
        </div>
        <section class="login-panel">
          <LoginForm />
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped>
.login-page {
  --login-ink: #2b1720;
  --login-muted: #735860;
  --login-accent: #a91636;
  --login-border: #8b28452d;
  --login-field: #fffdfbd9;
  --login-panel: #fff8f5ca;
  --login-edge: #ffffffdc;
  --login-glass: #ffffff7d;
  --login-shadow: #5c132a27;
  --login-backdrop: #f6ebe8;
  --login-glow: #f4bcc5aa;

  display: grid;
  align-items: center;
  min-height: 100dvh;
  padding: 26px clamp(16px, 4vw, 52px) 40px;
  color: var(--login-ink);
  color-scheme: light;
  background:
    radial-gradient(ellipse at 14% 0%, var(--login-glow), transparent 62%),
    repeating-linear-gradient(
      120deg,
      transparent 0 110px,
      #c3476010 111px 112px,
      transparent 113px 221px
    ),
    var(--login-backdrop);
  font-family: 'DM Sans', 'Microsoft YaHei', sans-serif;
}
.login-page[data-theme='dark'] {
  --login-ink: #fff0ec;
  --login-muted: #d7b9c0;
  --login-accent: #ff9fae;
  --login-border: #ffafbd45;
  --login-field: #1b0e19a8;
  --login-panel: #2c1723e3;
  --login-edge: #ffc2ce36;
  --login-glass: #7e3c5849;
  --login-shadow: #10070f99;
  --login-backdrop: #180e18;
  --login-glow: #751c3c89;

  color-scheme: dark;
}
.login-shell {
  width: min(100%, 1060px);
  margin-inline: auto;
}
.login-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 22px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-family: 'Archivo Black', 'Arial Black', sans-serif;
  font-size: 19px;
  font-weight: 900;
  letter-spacing: 0.045em;
}
.brand img,
.crest {
  object-fit: contain;
}
.theme-switch {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border: 1px solid var(--login-edge);
  border-radius: 14px;
  background: var(--login-glass);
  box-shadow:
    inset 0 1px #ffffff26,
    0 5px 16px var(--login-shadow);
  color: inherit;
  cursor: pointer;
}
.theme-switch:focus-visible {
  outline: 2px solid var(--login-accent);
  outline-offset: 3px;
}
.theme-switch:hover {
  color: var(--login-accent);
}
.login-card {
  display: grid;
  grid-template-columns: 1.14fr 1fr;
  min-height: 510px;
  overflow: hidden;
  border: 1px solid var(--login-edge);
  border-radius: 26px;
  background: var(--login-panel);
  box-shadow:
    0 26px 68px var(--login-shadow),
    inset 0 1px #ffffff29;
  backdrop-filter: blur(22px);
  animation: enter 0.5s ease-out both;
}
.login-visual {
  display: flex;
  align-items: end;
  min-width: 0;
  padding: clamp(28px, 4.7vw, 60px);
  color: #fff9f5;
  background:
    linear-gradient(165deg, #97132e32, #55102094 42%, #230912ec),
    url('/images/stadium.webp') 53% center / cover,
    #77142e;
}
.visual-content {
  width: 100%;
}
.crest {
  width: clamp(58px, 8vw, 88px);
  height: auto;
  margin-bottom: 30px;
  filter: drop-shadow(0 10px 17px #22080c76);
}
.visual-title {
  font-family: 'Archivo Black', 'Arial Black', sans-serif;
  font-weight: 950;
  font-size: clamp(44px, 6.5vw, 98px);
  letter-spacing: -0.085em;
  line-height: 0.84;
}
.visual-title span {
  color: #ff667c;
}
.visual-rule {
  height: 5px;
  width: 72px;
  margin-top: 26px;
  background: linear-gradient(90deg, #f74961 0 50%, #fff6f0 50%);
}
.login-panel {
  display: grid;
  align-content: center;
  justify-items: stretch;
  min-width: 0;
  padding: clamp(27px, 5vw, 65px);
}
@keyframes enter {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
@media (max-width: 700px) {
  .login-page {
    align-items: start;
    padding-top: 15px;
  }
  .login-header {
    margin-bottom: 14px;
  }
  .login-card {
    grid-template-columns: 1fr;
    min-height: 0;
    border-radius: 21px;
  }
  .login-visual {
    padding: 21px 23px;
    background-position: 53% 49%;
  }
  .visual-content {
    display: flex;
    align-items: center;
    gap: 15px;
  }
  .crest {
    width: 47px;
    margin: 0;
  }
  .visual-title {
    font-size: clamp(26px, 7vw, 37px);
  }
  .visual-rule {
    display: none;
  }
  .login-panel {
    padding: 25px 22px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .login-card {
    animation: none;
  }
}
</style>
