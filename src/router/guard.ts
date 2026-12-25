import type { Router } from 'vue-router'
import { appConfig } from '@/config/app'
import type { createAdminGuard } from './adminGuard'

export function setupRouterGuard(router: Router): void {
  let adminGuard: Promise<ReturnType<typeof createAdminGuard>> | undefined
  let session: Promise<typeof import('@/services/session')> | undefined
  router.beforeEach(async (to) => {
    if (to.meta.minimalLayout && to.meta.requiresAuth === false) return true
    session ??= import('@/services/session').then((module) => {
      module.setupSession(router)
      return module
    })
    const { verifyWorkspaceSession } = await session
    if (to.meta.minimalLayout) {
      if (await verifyWorkspaceSession()) return true
      return { name: 'Login', query: { redirect: to.fullPath }, replace: true }
    }
    adminGuard ??= import('./adminGuard').then(({ createAdminGuard }) => createAdminGuard(router))
    return (await adminGuard)(to)
  })
  router.afterEach((to, _from, failure) => {
    if (!failure) {
      document.title =
        to.name === 'Matchday' || to.name === 'ArsenalSquad'
          ? to.path === '/squad'
            ? 'MATCHDAY · 球队阵容'
            : 'MATCHDAY · 赛事预测'
          : to.name === 'Login' || to.name === 'MatchdayAccount' || to.name === 'ArsenalCrest'
            ? (to.meta.title ?? 'MATCHDAY')
            : to.meta.title
              ? `${to.meta.title} - ${appConfig.title}`
              : appConfig.title
    }
  })
}
