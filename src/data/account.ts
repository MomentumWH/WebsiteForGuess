export interface AccountProfile {
  nickname: string | null
  avatar: string | null
  arsenalSince: string | null
  age: number | null
  gender: 'female' | 'male' | 'other' | null
  favoritePlayer: string | null
}

export const arsenalAvatar = '/images/arsenal.png'
export const maxAvatarBytes = 64 * 1024
