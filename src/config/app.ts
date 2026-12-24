const useMatchdayAuth = import.meta.env.VITE_MATCHDAY_AUTH

export const appConfig = {
  title: import.meta.env.VITE_APP_TITLE?.trim() || 'WebsiteForGuess Admin',
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
  useMock: !useMatchdayAuth && import.meta.env.VITE_USE_MOCK === 'true',
  useMatchdayAuth,
  homePath: '/admin/dashboard',
  loginPath: '/login',
} as const
