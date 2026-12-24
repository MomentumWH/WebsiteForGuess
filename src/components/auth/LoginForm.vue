<script setup lang="ts">
import { onMounted, reactive, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { useLogin } from '@/composables/useLogin'
import { appConfig } from '@/config/app'
import { arsenalAvatar } from '@/data/account'
import AppIcon from '@/components/matchday/AppIcon.vue'

const { userStore, destinationHref, restoring, loading, error, login, restore, logout } = useLogin()
const registering = shallowRef(false)
const showPassword = shallowRef(false)
const model = reactive({ username: '', password: '', nickname: '' })
const route = useRoute()

// 创建时间：2026-12-22；调用记录：GPT-20261222-008
// 用途与逻辑：读取本机保存的会话并核验账号资料，使已登录用户可以继续或退出。
onMounted(restore)

// 创建时间：2026-12-22；调用记录：GPT-20261222-008
// 用途与逻辑：切换登录和注册表单，保留邮箱并清理密码及上一轮错误。
function toggleMode(): void {
  registering.value = !registering.value
  showPassword.value = false
  model.password = ''
  error.value = ''
}

// 创建时间：2026-12-22；修改时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：阻止重复提交并校验登录标识；注册昵称可以留空。
async function handleSubmit(): Promise<void> {
  if (loading.value || restoring.value) return
  const username = model.username.trim()
  const nickname = model.nickname.trim()
  if (!username) {
    error.value = `请输入${appConfig.useMatchdayAuth ? '邮箱' : '用户名'}`
    return
  }

  // 正式账号复用后端注册与会话接口，注册成功后继续进行登录。
  const payload = { username, password: model.password }
  if (await login(payload, registering.value ? nickname : undefined)) {
    model.password = ''
  }
}
</script>

<template>
  <div class="login-form">
    <template v-if="restoring">
      <h1>正在恢复会话</h1>
      <p role="status">正在验证账号…</p>
    </template>
    <template v-else-if="userStore.userInfo">
      <h1>我的账号</h1>
      <div class="account-details">
        <img
          class="account-mark"
          :class="{ 'default-mark': !userStore.userInfo.avatar }"
          :src="userStore.userInfo.avatar || arsenalAvatar"
          alt="账号头像"
          width="44"
          height="44"
        />
        <div>
          <strong>{{ userStore.userInfo.nickname || '阿森纳球迷' }}</strong>
          <p>{{ userStore.userInfo.username }}</p>
        </div>
      </div>
      <a :href="destinationHref" class="primary-action">
        进入工作台 <AppIcon name="arrow" :size="19" />
      </a>
      <RouterLink
        v-if="appConfig.useMatchdayAuth"
        class="text-action"
        :to="{ name: 'MatchdayAccount' }"
        >个人设置</RouterLink
      >
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <button type="button" class="text-action" :disabled="loading" @click="logout">
        {{ loading ? '正在退出…' : '退出登录' }}
      </button>
    </template>
    <template v-else>
      <h1>{{ registering ? '创建账号' : '登录 MATCHDAY' }}</h1>
      <p v-if="route.query.passwordUpdated === '1'" class="form-hint" role="status">
        密码已更新，请用新密码登录。
      </p>
      <p v-if="appConfig.useMock" class="form-hint">演示账号 admin 或 user，密码 123456。</p>
      <form :aria-busy="loading" @submit.prevent="handleSubmit">
        <label v-if="registering" class="field">
          <span>昵称（选填）</span>
          <input
            v-model="model.nickname"
            name="nickname"
            autocomplete="nickname"
            placeholder="你的昵称"
            maxlength="30"
            :disabled="loading"
          />
        </label>
        <label class="field">
          <span>{{ appConfig.useMatchdayAuth ? '邮箱' : '用户名' }}</span>
          <input
            v-model="model.username"
            name="username"
            :type="appConfig.useMatchdayAuth ? 'email' : 'text'"
            autocomplete="username"
            :placeholder="appConfig.useMatchdayAuth ? 'name@example.com' : '输入用户名'"
            maxlength="200"
            required
            :disabled="loading"
          />
        </label>
        <div class="field">
          <label for="login-password">密码</label>
          <div class="password-field">
            <input
              id="login-password"
              v-model="model.password"
              name="password"
              :type="showPassword ? 'text' : 'password'"
              :autocomplete="registering ? 'new-password' : 'current-password'"
              :placeholder="registering ? '至少 8 个字符' : '输入密码'"
              :minlength="registering ? 8 : undefined"
              maxlength="200"
              required
              :disabled="loading"
            />
            <button
              type="button"
              class="text-action"
              :aria-pressed="showPassword"
              aria-label="显示密码"
              :disabled="loading"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? '隐藏' : '显示' }}
            </button>
          </div>
        </div>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
        <button class="primary-action" type="submit" :disabled="loading">
          {{
            loading ? (registering ? '正在创建…' : '正在登录…') : registering ? '创建账号' : '登录'
          }}
          <AppIcon v-if="!loading" name="arrow" :size="19" />
          <span v-else class="progress" aria-hidden="true"></span>
        </button>
      </form>
      <p v-if="appConfig.useMatchdayAuth" class="mode-switch">
        {{ registering ? '已有账号？' : '第一次来？' }}
        <button type="button" class="text-action" :disabled="loading" @click="toggleMode">
          {{ registering ? '返回登录' : '创建账号' }}
        </button>
      </p>
    </template>
  </div>
</template>

<style scoped>
.login-form {
  width: 100%;
  display: grid;
  gap: 20px;
}
.login-form h1 {
  color: var(--login-ink);
  font-size: clamp(27px, 3.2vw, 41px);
  font-weight: 800;
  letter-spacing: -0.035em;
  line-height: 1.14;
}
form {
  display: grid;
  gap: 16px;
}
.field {
  display: grid;
  gap: 7px;
  color: var(--login-ink);
  font-weight: 650;
}
.field input {
  display: block;
  width: 100%;
  min-width: 0;
  height: 49px;
  padding: 0 14px;
  border: 1px solid var(--login-border);
  border-radius: 11px;
  color: var(--login-ink);
  background: var(--login-field);
  font: inherit;
  font-size: 16px;
  font-weight: 450;
  transition:
    border-color 0.2s,
    background 0.2s;
}
.field input::placeholder {
  color: var(--login-muted);
}
.field input:focus,
.text-action:focus-visible,
.primary-action:focus-visible {
  outline: 2px solid var(--login-accent);
  outline-offset: 3px;
}
.password-field {
  position: relative;
  display: flex;
  align-items: center;
}
.password-field input {
  padding-right: 72px;
}
.password-field button {
  position: absolute;
  right: 12px;
  padding: 5px;
}
.primary-action {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 50px;
  padding: 0 16px;
  border: 1px solid #ffffff2e;
  border-radius: 11px;
  background: linear-gradient(114deg, #c71e36, #a50f2b);
  box-shadow:
    0 10px 22px #b41d3433,
    inset 0 1px #ffffff3f;
  color: #fff9f8;
  cursor: pointer;
  font: inherit;
  font-weight: 750;
  transition:
    filter 0.2s,
    box-shadow 0.2s;
}
.primary-action:hover:not(:disabled) {
  filter: brightness(1.13);
  box-shadow:
    0 12px 25px #b41d3452,
    inset 0 1px #ffffff3f;
}
.primary-action:disabled,
button:disabled {
  cursor: wait;
  opacity: 0.78;
}
.text-action {
  width: fit-content;
  border: 0;
  background: none;
  color: var(--login-accent);
  cursor: pointer;
  font: inherit;
  font-weight: 700;
}
.text-action:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.mode-switch,
.form-hint,
.account-details p,
.login-form [role='status'] {
  color: var(--login-muted);
  line-height: 1.5;
}
.mode-switch {
  display: flex;
  justify-content: center;
  gap: 7px;
}
.form-error {
  color: var(--login-accent);
  font-weight: 650;
  line-height: 1.5;
}
.account-details {
  display: flex;
  align-items: center;
  gap: 12px;
}
.account-details div {
  min-width: 0;
  overflow-wrap: anywhere;
}
.account-mark {
  object-fit: cover;
  border: 1px solid var(--login-border);
  border-radius: 12px;
  background: var(--login-field);
  color: var(--login-accent);
}
.default-mark {
  object-fit: contain;
  padding: 5px;
}
.progress {
  width: 17px;
  height: 17px;
  border: 2px solid #ffffff55;
  border-top-color: white;
  border-radius: 50%;
  animation: turn 0.75s linear infinite;
}
@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .progress {
    animation: none;
  }
  .field input,
  .primary-action {
    transition: none;
  }
}
</style>
