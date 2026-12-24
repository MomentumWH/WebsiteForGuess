<script setup lang="ts">
/* global Event, HTMLInputElement, ImageBitmap */
import { reactive, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { darkTheme, dateZhCN, zhCN, type GlobalThemeOverrides } from 'naive-ui'
import { changeAccountPassword } from '@/api/modules/user'
import { appConfig } from '@/config/app'
import AppIcon from '@/components/matchday/AppIcon.vue'
import { arsenalAvatar, maxAvatarBytes, type AccountProfile } from '@/data/account'
import { resetSession } from '@/services/session'
import { useAppStore } from '@/stores/modules/app'
import { useUserStore } from '@/stores/modules/user'

const appStore = useAppStore()
const userStore = useUserStore()
const router = useRouter()
const account = userStore.userInfo
const profile = account?.profile
const draft = reactive({
  nickname: account?.nickname ?? '',
  avatar: profile?.avatar ?? null,
  arsenalSince: profile?.arsenalSince ?? null,
  age: (profile?.age ?? '') as number | '',
  gender: (profile?.gender ?? '') as NonNullable<AccountProfile['gender']> | '',
  favoritePlayer: profile?.favoritePlayer ?? '',
})
const password = reactive({ current: '', next: '', confirm: '' })
const processingPhoto = shallowRef(false)
const saving = shallowRef(false)
const changing = shallowRef(false)
const profileError = shallowRef('')
const profileStatus = shallowRef('')
const passwordError = shallowRef('')
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const firstSelectableDate = new Date('1000-01-01T00:00:00').getTime()
const lastSelectableDate = new Date(`${today}T23:59:59.999`).getTime()
const calendarLocale = { ...zhCN, DatePicker: { ...zhCN.DatePicker, now: '今天' } }
const calendarTheme: GlobalThemeOverrides = {
  common: {
    primaryColor: '#b31a39',
    primaryColorHover: '#cc2647',
    primaryColorPressed: '#98152f',
  },
  DatePicker: {
    panelColor: 'var(--calendar-surface)',
    panelTextColor: 'var(--ink)',
    panelBoxShadow: 'inset 0 0 0 1px var(--edge), 0 15px 36px #21081445',
    panelBorderRadius: '16px',
    itemTextColor: 'var(--ink)',
    itemTextColorCurrent: 'var(--accent)',
    itemTextColorActive: '#fff9f8',
    itemColorActive: '#b31a39',
    itemColorHover: 'var(--calendar-hover)',
    itemColorDisabled: 'transparent',
    itemTextColorDisabled: 'var(--calendar-disabled)',
    itemBorderRadius: '8px',
    itemSize: '30px',
    itemCellWidth: 'clamp(31px, 9.5vw, 40px)',
    itemCellHeight: '35px',
    calendarTitleHeight: '38px',
    calendarTitleTextColor: 'var(--ink)',
    calendarTitleColorHover: 'var(--calendar-hover)',
    calendarDaysTextColor: 'var(--muted)',
    calendarDaysDividerColor: 'var(--edge)',
    panelActionDividerColor: 'var(--edge)',
    arrowColor: 'var(--accent)',
    iconColor: 'var(--muted)',
  },
  Input: {
    heightMedium: '44px',
    fontSizeMedium: '16px',
    borderRadius: '11px',
    textColor: 'var(--ink)',
    placeholderColor: 'var(--muted)',
    color: 'var(--field)',
    colorHover: 'var(--field)',
    colorFocus: 'var(--field)',
    border: '1px solid var(--edge)',
    borderHover: '1px solid var(--accent)',
    borderFocus: '1px solid var(--accent)',
    boxShadowFocus: '0 0 0 2px var(--calendar-hover)',
  },
}

// 创建时间：2026-12-23；调用记录：GPT-20261222-012
// 用途与逻辑：让弹出日历沿用原输入的最早日期，并以北京时间今天作为上限。
function isArsenalDateDisabled(value: number): boolean {
  return value < firstSelectableDate || value > lastSelectableDate
}

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：读取用户选择的照片，按中心裁剪缩小为 JPEG，显示预览并限制存储体积。
async function selectAvatar(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || processingPhoto.value || saving.value) return
  profileError.value = ''
  profileStatus.value = ''
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  ) {
    profileError.value = '请选择不超过 8 MB 的 JPG、PNG 或 WebP 照片。'
    return
  }
  processingPhoto.value = true
  let image: ImageBitmap | undefined
  try {
    image = await window.createImageBitmap(file)
    const side = Math.min(image.width, image.height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = Math.min(side, 256)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('无法读取照片')
    // 用浅色底处理透明照片，并将处理后的缩略图用于上传。
    context.fillStyle = '#fff8f5'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    const maxLength = Math.ceil(maxAvatarBytes / 3) * 4
    let avatar = canvas.toDataURL('image/jpeg', 0.85)
    if (avatar.split(',')[1].length > maxLength) avatar = canvas.toDataURL('image/jpeg', 0.65)
    if (!avatar.startsWith('data:image/jpeg;base64,') || avatar.split(',')[1].length > maxLength)
      throw new Error('照片处理失败')
    draft.avatar = avatar
  } catch {
    profileError.value = '无法处理这张照片，请换一张试试。'
  } finally {
    image?.close()
    processingPhoto.value = false
  }
}

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：清空自定义头像预览，使本次保存后恢复阿森纳默认队徽。
function restoreCrest(): void {
  draft.avatar = null
  profileStatus.value = ''
  profileError.value = ''
}

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：把未填项转换为空值，保存当前用户的资料并同步工作台显示。
async function save(): Promise<void> {
  if (saving.value || processingPhoto.value || changing.value) return
  saving.value = true
  profileError.value = ''
  profileStatus.value = ''
  try {
    await userStore.saveProfile({
      nickname: draft.nickname.trim() || null,
      avatar: draft.avatar,
      arsenalSince: draft.arsenalSince || null,
      age: draft.age === '' ? null : draft.age,
      gender: draft.gender || null,
      favoritePlayer: draft.favoritePlayer.trim() || null,
    })
    profileStatus.value = '个人资料已保存'
  } catch (cause) {
    profileError.value = cause instanceof Error ? cause.message : '暂时无法保存个人资料'
  } finally {
    saving.value = false
  }
}

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：校验两次新密码一致，提交成功后清除本机会话并返回登录页。
async function updatePassword(): Promise<void> {
  if (changing.value || saving.value) return
  passwordError.value = ''
  if (password.next !== password.confirm) {
    passwordError.value = '两次输入的新密码不一致。'
    return
  }
  changing.value = true
  try {
    await changeAccountPassword(password.current, password.next)
    // 后端已撤销旧会话，重新登录时回到个人设置页。
    resetSession()
    await router.replace({ name: 'Login', query: { redirect: '/account', passwordUpdated: '1' } })
  } catch (cause) {
    passwordError.value = cause instanceof Error ? cause.message : '暂时无法更新密码'
  } finally {
    changing.value = false
  }
}
</script>

<template>
  <main id="account-settings" class="account-page" :data-theme="appStore.theme">
    <div class="shell">
      <header class="top">
        <RouterLink to="/" class="back"><AppIcon name="arrow" :size="18" />赛事工作台</RouterLink>
        <button
          type="button"
          class="theme"
          aria-label="深色模式"
          :aria-pressed="appStore.theme === 'dark'"
          @click="appStore.toggleTheme()"
        >
          <AppIcon :name="appStore.theme === 'dark' ? 'sun' : 'moon'" :size="19" />
        </button>
      </header>

      <h1>个人设置</h1>
      <p v-if="!appConfig.useMatchdayAuth">连接 MATCHDAY 后端后可编辑个人资料。</p>
      <div v-else class="layout">
        <aside class="identity" aria-label="账号预览">
          <div class="identity-cover"></div>
          <div class="identity-copy">
            <img
              class="identity-avatar"
              :class="{ crest: !draft.avatar }"
              :src="draft.avatar || arsenalAvatar"
              alt="账号头像预览"
              width="104"
              height="104"
            />
            <h2>{{ draft.nickname.trim() || '阿森纳球迷' }}</h2>
            <p>{{ account?.username }}</p>
          </div>
        </aside>

        <div class="cards">
          <form class="panel" :aria-busy="saving || processingPhoto" @submit.prevent="save">
            <div class="section-heading">
              <h2>个人资料</h2>
              <p>所有资料均可选，可随时清空。</p>
            </div>
            <div class="photo-row">
              <div>
                <strong>头像照片</strong>
                <p id="avatar-guide">支持 JPG、PNG、WebP，最大 8 MB。</p>
              </div>
              <div class="photo-actions">
                <input
                  id="account-avatar"
                  class="visually-hidden"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-describedby="avatar-guide"
                  :disabled="processingPhoto || saving"
                  @change="selectAvatar"
                />
                <label class="secondary file-label" for="account-avatar">{{
                  processingPhoto ? '正在处理…' : '选择照片'
                }}</label>
                <button
                  v-if="draft.avatar"
                  class="secondary"
                  type="button"
                  :disabled="saving || processingPhoto"
                  @click="restoreCrest"
                >
                  恢复队徽
                </button>
              </div>
            </div>

            <fieldset class="field-grid" :disabled="saving || changing" aria-label="个人资料字段">
              <label
                ><span>昵称</span
                ><input v-model="draft.nickname" maxlength="30" autocomplete="nickname"
              /></label>
              <div class="date-field">
                <span id="arsenal-date-label">入坑阿森纳的日期</span>
                <n-config-provider
                  :theme="appStore.theme === 'dark' ? darkTheme : null"
                  :locale="calendarLocale"
                  :date-locale="dateZhCN"
                  :theme-overrides="calendarTheme"
                >
                  <n-date-picker
                    v-model:formatted-value="draft.arsenalSince"
                    aria-labelledby="arsenal-date-label"
                    type="date"
                    format="yyyy/MM/dd"
                    value-format="yyyy-MM-dd"
                    placeholder="选择入坑日期"
                    to="#account-settings"
                    :first-day-of-week="0"
                    :is-date-disabled="isArsenalDateDisabled"
                    :disabled="saving || changing"
                    clearable
                    fast-year-select
                    fast-month-select
                    close-on-select
                    :actions="['clear', 'now']"
                  >
                    <template #date-icon><AppIcon name="calendar" :size="18" /></template>
                  </n-date-picker>
                </n-config-provider>
              </div>
              <label
                ><span>年龄</span
                ><input v-model.number="draft.age" type="number" min="0" max="130" step="1"
              /></label>
              <label
                ><span>性别</span
                ><select v-model="draft.gender">
                  <option value="">不填写</option>
                  <option value="female">女</option>
                  <option value="male">男</option>
                  <option value="other">其他</option>
                </select></label
              >
              <label class="wide"
                ><span>最喜欢的球员</span
                ><input v-model="draft.favoritePlayer" maxlength="80" placeholder="输入球员姓名"
              /></label>
            </fieldset>

            <div class="actions">
              <button
                class="primary"
                type="submit"
                :disabled="saving || processingPhoto || changing"
              >
                {{ saving ? '正在保存…' : '保存资料' }}
              </button>
              <p v-if="profileError" class="error" role="alert">{{ profileError }}</p>
              <p v-else-if="profileStatus" role="status">{{ profileStatus }}</p>
            </div>
          </form>

          <details class="panel security">
            <summary>
              <span><AppIcon name="shield" :size="20" />修改登录密码</span
              ><AppIcon name="down" :size="19" />
            </summary>
            <form class="password-form" :aria-busy="changing" @submit.prevent="updatePassword">
              <p>改密后需使用新密码重新登录。</p>
              <fieldset class="field-grid" :disabled="changing" aria-label="密码字段">
                <label class="wide"
                  ><span>当前密码</span
                  ><input
                    v-model="password.current"
                    type="password"
                    autocomplete="current-password"
                    maxlength="200"
                    required
                /></label>
                <label
                  ><span>新密码</span
                  ><input
                    v-model="password.next"
                    type="password"
                    autocomplete="new-password"
                    minlength="8"
                    maxlength="200"
                    required
                /></label>
                <label
                  ><span>确认新密码</span
                  ><input
                    v-model="password.confirm"
                    type="password"
                    autocomplete="new-password"
                    minlength="8"
                    maxlength="200"
                    required
                /></label>
              </fieldset>
              <div class="actions">
                <button
                  class="primary"
                  type="submit"
                  :disabled="changing || saving || processingPhoto"
                >
                  {{ changing ? '正在更新…' : '更新密码' }}
                </button>
                <p v-if="passwordError" class="error" role="alert">{{ passwordError }}</p>
              </div>
            </form>
          </details>
          <RouterLink class="account-link" to="/login"
            >账号与退出登录 <AppIcon name="chevron" :size="15"
          /></RouterLink>
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
.account-page {
  --ink: #30202a;
  --muted: #755e67;
  --accent: #9f1532;
  --surface: #fffafaed;
  --edge: #79304a33;
  --field: #ffffffc4;
  --backdrop: #f7eae9;
  --glow: #e5a0ad72;
  --calendar-surface: #fff8f6;
  --calendar-hover: #f6dce2;
  --calendar-disabled: #a18d94;
  min-height: 100dvh;
  padding: clamp(18px, 4vw, 48px) clamp(16px, 4vw, 50px) 56px;
  background: radial-gradient(ellipse at 13% 0%, var(--glow), transparent 52%), var(--backdrop);
  color: var(--ink);
  color-scheme: light;
  font-size: 16px;
}
.account-page[data-theme='dark'] {
  --ink: #fff0ed;
  --muted: #dec3c7;
  --accent: #ffa7b5;
  --surface: #301c29dc;
  --edge: #efadc03b;
  --field: #1a111cd9;
  --backdrop: #180e19;
  --glow: #741b3c9c;
  --calendar-surface: #2e1b28;
  --calendar-hover: #543044;
  --calendar-disabled: #8e7481;
  color-scheme: dark;
}
.shell {
  max-width: 1090px;
  margin-inline: auto;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}
.back,
.account-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  color: var(--muted);
  font-weight: 650;
}
.back svg {
  transform: rotate(180deg);
}
.theme,
.secondary,
.primary {
  min-height: 44px;
  border: 1px solid var(--edge);
  border-radius: 11px;
  color: var(--ink);
  background: var(--field);
  padding: 8px 14px;
  cursor: pointer;
  font: inherit;
  font-weight: 650;
}
.theme {
  display: grid;
  place-items: center;
  width: 44px;
  padding: 0;
}
h1 {
  font-size: clamp(30px, 5vw, 44px);
  margin-bottom: 22px;
}
h2 {
  font-size: 22px;
}
p {
  color: var(--muted);
  font-size: 14px;
  line-height: 1.5;
}
.layout {
  display: grid;
  grid-template-columns: minmax(235px, 1fr) minmax(0, 2fr);
  gap: 22px;
  align-items: start;
}
.identity,
.panel {
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: 22px;
  background: var(--surface);
  box-shadow:
    0 12px 36px #36112818,
    inset 0 1px #ffffff25;
}
.identity-cover {
  height: 135px;
  background:
    linear-gradient(135deg, #78152b78, #291225ae),
    url('/images/stadium.webp') center / cover;
}
.identity-copy {
  position: relative;
  display: grid;
  gap: 7px;
  padding: 0 22px 24px;
  overflow-wrap: anywhere;
}
.identity-avatar {
  position: relative;
  margin-top: -43px;
  margin-bottom: 6px;
  border: 3px solid #fff6f2;
  border-radius: 25px;
  background: #fff6f2;
  object-fit: cover;
}
.identity-avatar.crest {
  object-fit: contain;
  padding: 13px;
}
.cards {
  display: grid;
  gap: 16px;
  min-width: 0;
}
.panel {
  display: grid;
  gap: 18px;
  padding: clamp(17px, 3vw, 28px);
}
.section-heading {
  display: grid;
  gap: 4px;
}
.photo-row,
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.photo-row {
  justify-content: space-between;
  padding: 12px 0 16px;
  border-bottom: 1px solid var(--edge);
}
.photo-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.file-label {
  display: inline-flex;
  align-items: center;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.field-grid {
  display: grid;
  min-width: 0;
  border: 0;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.field-grid label,
.date-field {
  display: grid;
  min-width: 0;
  gap: 5px;
  font-weight: 650;
}
.field-grid input,
.field-grid select {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  border: 1px solid var(--edge);
  border-radius: 11px;
  padding: 8px 11px;
  background: var(--field);
  color: var(--ink);
  font: inherit;
  font-weight: 450;
}
.wide {
  grid-column: 1 / -1;
}
.primary {
  color: #fff9f8;
  background: linear-gradient(115deg, #bb1c37, #92102b);
}
button:disabled,
input:disabled + label {
  opacity: 0.62;
  cursor: not-allowed;
}
.back:hover,
.account-link:hover,
.secondary:hover,
.theme:hover {
  color: var(--accent);
}
.primary:hover:enabled {
  filter: brightness(1.12);
}
:where(a, button, input, select, summary):focus-visible,
.visually-hidden:focus-visible + label {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.error {
  color: var(--accent);
  font-weight: 650;
}
.security {
  display: block;
  padding-block: 13px;
}
summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  min-height: 44px;
  cursor: pointer;
  list-style: none;
  font-weight: 700;
}
summary::-webkit-details-marker {
  display: none;
}
summary span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
details[open] summary > svg {
  transform: rotate(180deg);
}
.password-form {
  display: grid;
  gap: 14px;
  padding-block: 8px 12px;
}
@media (max-width: 720px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .identity-cover {
    height: 72px;
  }
}
@media (max-width: 460px) {
  .field-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
