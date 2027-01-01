import { type ReactNode, useEffect } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { ApiError } from '../api.ts'
import { useSession } from '../session.tsx'
import type { User } from '../types.ts'

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} | Clear`
  }, [title])
}

export function Loading() {
  return <p className="loading" role="status">Loading</p>
}

export function Problem({ error, retry }: { error: ApiError; retry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <p>{error.message}</p>
      {retry && error.status !== 404 && <button className="button" onClick={retry}>Try again</button>}
    </div>
  )
}

/** Shows a page only to someone signed in, and brings them back to it after they sign in. */
export function SignedIn({ children }: { children: (user: User) => ReactNode }) {
  const { user, error, refresh } = useSession()
  const { pathname, search } = useLocation()
  if (user === undefined) return error ? <Problem error={error} retry={refresh} /> : <Loading />
  if (!user) return <Navigate to={`/signin?next=${encodeURIComponent(pathname + search)}`} replace />
  return children(user)
}
