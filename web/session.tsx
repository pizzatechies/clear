import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, type ApiError, clearCache, forgetToken } from './api.ts'
import type { Config, User } from './types.ts'

type Session = {
  /** undefined while it is not known yet, null for a visitor. */
  user: User | null | undefined
  config: Config | undefined
  error: ApiError | undefined
  setUser(user: User | null): void
  refresh(): Promise<void>
  signOut(): Promise<void>
}

const Context = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null | undefined>()
  const [config, setConfig] = useState<Config>()
  const [error, setError] = useState<ApiError>()

  const setUser = useCallback((next: User | null) => {
    // What a person may see depends on who they are, so nothing remembered from before is reused.
    clearCache()
    setUserState(next)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const [me, settings] = await Promise.all([api<{ user: User | null }>('/api/me'), api<Config>('/api/config')])
      setUserState((old) => {
        if (old !== undefined && (old?.id !== me.user?.id || old?.hasAccess !== me.user?.hasAccess)) queueMicrotask(clearCache)
        return me.user
      })
      setConfig(settings)
      setError(undefined)
    } catch (problem) {
      setError(problem as ApiError)
    }
  }, [])

  const signOut = useCallback(async () => {
    await api('/api/logout', { method: 'POST' })
    forgetToken()
    setUser(null)
  }, [setUser])

  useEffect(() => {
    void refresh()
    // People leave to enter a PIN or answer a message, and their access may have changed when they come back.
    const back = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [refresh])

  const value = useMemo(() => ({ user, config, error, setUser, refresh, signOut }), [user, config, error, setUser, refresh, signOut])
  return <Context value={value}>{children}</Context>
}

export function useSession(): Session {
  const session = useContext(Context)
  if (!session) throw new Error('useSession needs a SessionProvider')
  return session
}
