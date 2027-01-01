import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

/** Set only when building the Android app, whose screens are not served by the server they talk to. */
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
export const IS_APP = API_URL !== ''
export const SITE_URL = API_URL || location.origin

const TOKEN = 'clear-token'

export class ApiError extends Error {
  status: number
  field?: string
  constructor(status: number, message: string, field?: string) {
    super(message)
    this.status = status
    this.field = field
  }
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown }

export async function api<T = unknown>(path: string, { method = 'GET', body }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {}
  let payload: BodyInit | undefined
  if (body instanceof Blob) {
    headers['content-type'] = body.type.startsWith('image/') ? body.type : 'image/jpeg'
    payload = body
  } else if (method !== 'GET') {
    headers['content-type'] = 'application/json'
    payload = JSON.stringify(body ?? {})
  }
  if (IS_APP) {
    headers['x-clear-app'] = '1'
    const token = localStorage.getItem(TOKEN)
    if (token) headers.authorization = `Bearer ${token}`
  }

  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: payload })
  } catch {
    throw new ApiError(0, 'No connection. Check your internet and try again.')
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Clear is not answering right now. Try again in a minute.', data?.field)
  if (IS_APP && data?.token) localStorage.setItem(TOKEN, data.token)
  return data as T
}

export const forgetToken = () => localStorage.removeItem(TOKEN)

/** The address of a listing, for sharing. */
export const listingUrl = (id: string) => `${SITE_URL}/p/${id}`

export const photoUrl = (id: string, size: 'full' | 'thumb' = 'full') => `${API_URL}/photos/${id}${size === 'thumb' ? '/thumb' : ''}`

// Keeps the last answer for each address, so going back to a list shows it at once and keeps its place.
const cache = new Map<string, unknown>()
let era = 0
const watchers = new Set<() => void>()
const watchEra = (watcher: () => void) => {
  watchers.add(watcher)
  return () => void watchers.delete(watcher)
}

/** Call when who is looking, or what they may see, has changed: forgets everything and asks again for what is on screen. */
export function clearCache() {
  cache.clear()
  era++
  for (const watcher of watchers) watcher()
}

export function useData<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data?: T; error?: ApiError }>({ path, data: path ? (cache.get(path) as T) : undefined })
  const [round, setRound] = useState(0)
  const now = useSyncExternalStore(watchEra, () => era)

  useEffect(() => {
    if (!path) return
    let current = true
    api<T>(path).then(
      (data) => {
        cache.set(path, data)
        if (current) setState({ path, data })
      },
      (error: ApiError) => {
        if (current) setState({ path, data: error.status === 0 ? (cache.get(path) as T) : undefined, error })
      },
    )
    return () => void (current = false)
  }, [path, round, now])

  const reload = useCallback(() => setRound((n) => n + 1), [])
  // Between asking for a new address and its answer, show what is already known about it, never the previous address's data.
  const fresh = state.path === path ? state : { data: path ? (cache.get(path) as T | undefined) : undefined, error: undefined }
  return { data: fresh.data, error: fresh.error, reload }
}
