import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'
import { appConfig } from '@/config/app'
import type { ApiResponse } from '@/types/api'
import { getToken } from './auth'

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: number,
    public readonly status?: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

let unauthorizedHandler: (() => void) | undefined

export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler
}

const service = axios.create({
  baseURL: appConfig.apiBaseUrl,
  timeout: 15000,
})

service.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

function handleUnauthorized(config?: AxiosRequestConfig): void {
  const token = getToken()
  if (token && config?.headers?.Authorization === `Bearer ${token}`) {
    unauthorizedHandler?.()
  }
}

service.interceptors.response.use(undefined, (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401) {
    // 会话查询由导航守卫或登录页处理，避免验证期间发起竞争导航。
    if (error.config?.url !== '/users/me') handleUnauthorized(error.config)
    if (!appConfig.useMatchdayAuth || error.config?.url !== '/auth/login') {
      return Promise.reject(new ApiError('登录已过期，请重新登录', 401, 401))
    }
  }
  return Promise.reject(error)
})

export async function fetchFootball(path: string, init: RequestInit): Promise<Response> {
  const token = getToken()
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(path, { ...init, headers })
  if (response.status === 401) {
    // 旧会话的迟到响应不得清除用户新建立的会话。
    if (token === getToken()) unauthorizedHandler?.()
    throw new ApiError('登录已过期，请重新登录', 401, 401)
  }
  return response
}

export async function request<T = unknown>(config: AxiosRequestConfig): Promise<T> {
  const response = await service.request<ApiResponse<T>>(config)
  const result = response.data
  if (!result || typeof result.code !== 'number') {
    throw new ApiError('接口响应格式错误', -1, response.status)
  }
  if (result.code !== 0) {
    if (result.code === 401) handleUnauthorized(response.config)
    throw new ApiError(result.message || '请求失败', result.code, response.status)
  }
  return result.data
}

export async function requestMatchday<T = unknown>(config: AxiosRequestConfig): Promise<T> {
  try {
    return (await service.request<T>(config)).data
  } catch (error) {
    if (!axios.isAxiosError<{ error?: unknown }>(error)) throw error
    const status = error.response?.status
    const message = error.response?.data?.error
    throw new ApiError(
      status && status < 500 && typeof message === 'string'
        ? message
        : '账号服务暂时不可用，请稍后重试',
      status ?? -1,
      status,
    )
  }
}
