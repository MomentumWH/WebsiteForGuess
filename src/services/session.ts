import type { Router } from 'vue-router'
import { logoutApi } from '@/api/modules/user'
import { appConfig } from '@/config/app'
import { usePermissionStore } from '@/stores/modules/permission'
import { useUserStore } from '@/stores/modules/user'
import { getToken } from '@/utils/auth'
import { setUnauthorizedHandler } from '@/utils/request'

export function resetSession(): void {
  useUserStore().resetToken()
  usePermissionStore().resetRoutes()
}

export async function logoutSession(): Promise<void> {
  await logoutApi()
  resetSession()
}

export async function verifyWorkspaceSession(): Promise<boolean> {
  const userStore = useUserStore()
  userStore.syncToken()
  const token = userStore.token
  if (!token) return false
  try {
    await userStore.fetchUserInfo()
    return token === userStore.token && token === getToken()
  } catch {
    if (token === userStore.token && token === getToken()) resetSession()
    return false
  } finally {
    userStore.syncToken()
  }
}

export function setupSession(router: Router): void {
  setUnauthorizedHandler(() => {
    const currentRoute = router.currentRoute.value
    resetSession()
    if (
      currentRoute.matched.length &&
      currentRoute.meta.requiresAuth !== false &&
      currentRoute.path !== appConfig.loginPath
    ) {
      void router.replace({
        path: appConfig.loginPath,
        query: { redirect: currentRoute.fullPath },
      })
    }
  })
}
