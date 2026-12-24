import { appConfig } from '@/config/app'
import type { AccountProfile } from '@/data/account'
import { request, requestMatchday } from '@/utils/request'
import type { LoginPayload, LoginResult, UserInfo } from '@/types/user'

interface MatchdayAccount {
  user: { id: string; email: string; nickname: string; role: 'admin' | 'user' }
  profile: AccountProfile | null
}

function toUserInfo({ user, profile }: MatchdayAccount): UserInfo {
  return {
    id: user.id,
    username: user.email,
    nickname: profile ? (profile.nickname ?? '') : user.nickname,
    avatar: profile?.avatar ?? '',
    roles: [user.role],
    profile,
  }
}

export async function loginApi(payload: LoginPayload): Promise<LoginResult> {
  if (appConfig.useMatchdayAuth) {
    return requestMatchday<LoginResult>({
      url: '/auth/login',
      method: 'post',
      data: { email: payload.username, password: payload.password },
    })
  }
  if (appConfig.useMock) {
    const { mockLogin } = await import('@/mock/user')
    return mockLogin(payload)
  }
  return request<LoginResult>({ url: '/auth/login', method: 'post', data: payload })
}

export async function getUserInfoApi(): Promise<UserInfo> {
  if (appConfig.useMatchdayAuth) {
    return toUserInfo(await requestMatchday<MatchdayAccount>({ url: '/users/me', method: 'get' }))
  }
  if (appConfig.useMock) {
    const { mockUserInfo } = await import('@/mock/user')
    return mockUserInfo()
  }
  return request<UserInfo>({ url: '/user/info', method: 'get' })
}

export async function saveAccountProfile(profile: AccountProfile): Promise<UserInfo> {
  return toUserInfo(
    await requestMatchday<MatchdayAccount>({
      url: '/users/me/profile',
      method: 'put',
      data: profile,
    }),
  )
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await requestMatchday({
    url: '/users/me/password',
    method: 'put',
    data: { currentPassword, newPassword },
  })
}

export async function registerAccount(payload: LoginPayload, nickname: string): Promise<void> {
  await requestMatchday({
    url: '/auth/register',
    method: 'post',
    data: { email: payload.username, password: payload.password, nickname },
  })
}

export async function logoutApi(): Promise<void> {
  if (appConfig.useMatchdayAuth) {
    await requestMatchday({ url: '/auth/logout', method: 'post' })
  }
}
