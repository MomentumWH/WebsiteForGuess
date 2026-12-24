import { computed, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { registerAccount } from '@/api/modules/user'
import { appConfig } from '@/config/app'
import { logoutSession, resetSession } from '@/services/session'
import { useUserStore } from '@/stores/modules/user'
import type { LoginPayload } from '@/types/user'
import { ApiError } from '@/utils/request'
import { getLoginRedirect } from '@/utils/route'

export function useLogin() {
  const router = useRouter()
  const route = useRoute()
  const userStore = useUserStore()
  const loading = shallowRef(false)
  const restoring = shallowRef(false)
  const error = shallowRef('')
  const destination = computed(() => getLoginRedirect(route.query.redirect, '/'))
  const destinationHref = computed(() => router.resolve(destination.value).href)

  async function login(payload: LoginPayload, nickname?: string): Promise<boolean> {
    if (loading.value || restoring.value) return false
    loading.value = true
    error.value = ''
    resetSession()
    try {
      if (nickname !== undefined) await registerAccount(payload, nickname)
      await userStore.login(payload)
      // 加载目标文档以获取当前构建，避免旧登录页引用已替换的工作台资源。
      window.location.replace(destinationHref.value)
      return true
    } catch (cause) {
      if (userStore.userInfo) {
        error.value = '已登录，请再次点击「进入工作台」。'
      } else {
        resetSession()
        error.value = cause instanceof Error ? cause.message : '登录失败，请稍后重试'
      }
      return false
    } finally {
      loading.value = false
    }
  }

  async function restore(): Promise<void> {
    userStore.syncToken()
    if (!userStore.token || userStore.userInfo) return
    restoring.value = true
    error.value = ''
    try {
      await userStore.fetchUserInfo()
    } catch (cause) {
      if (appConfig.useMock || (cause instanceof ApiError && cause.status === 401)) resetSession()
      else error.value = '暂时无法验证账号，请稍后重试或重新登录'
    } finally {
      restoring.value = false
    }
  }

  async function logout(): Promise<void> {
    if (loading.value) return
    loading.value = true
    error.value = ''
    try {
      await logoutSession()
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : '退出失败，请稍后重试'
    } finally {
      loading.value = false
    }
  }

  return { userStore, destinationHref, restoring, loading, error, login, restore, logout }
}
