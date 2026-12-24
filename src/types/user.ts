import type { AccountProfile } from '@/data/account'

export interface LoginPayload {
  username: string
  password: string
}

export interface LoginResult {
  token: string
}

export interface UserInfo {
  id: string | number
  username: string
  nickname: string
  avatar: string
  roles: string[]
  profile?: AccountProfile | null
}
