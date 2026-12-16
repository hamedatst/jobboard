import { useCallback, useEffect, useState } from 'react'
import { AccountError, currentUser, type User } from './api'

const storageKey = 'jobboard.accessToken'
type Lookup = { status: 'checking' | 'unavailable' } | { status: 'ready'; user: User }

// The expiry is only a UI timer. Identity verifies the token before returning a user.
function tokenExpiry(token: string): number {
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
  const claims: unknown = JSON.parse(atob(payload))
  if (typeof claims !== 'object' || claims === null || !('exp' in claims) || typeof claims.exp !== 'number') {
    throw new Error('Missing token expiration')
  }
  return claims.exp * 1000
}

export function useSession() {
  const [token, setToken] = useState(() => sessionStorage.getItem(storageKey))
  const [lookup, setLookup] = useState<Lookup>({ status: 'checking' })
  const [attempt, setAttempt] = useState(0)

  const logout = useCallback(() => {
    sessionStorage.removeItem(storageKey)
    setToken(null)
    setLookup({ status: 'checking' })
  }, [])

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function verify(savedToken: string) {
      try {
        const user = await currentUser(savedToken, controller.signal)
        if (controller.signal.aborted) return
        const remaining = tokenExpiry(savedToken) - Date.now()
        if (!Number.isFinite(remaining) || remaining <= 0) {
          logout()
          return
        }
        timer = setTimeout(logout, remaining)
        setLookup({ status: 'ready', user })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof AccountError && error.status === 401) logout()
        else setLookup({ status: 'unavailable' })
      }
    }
    void verify(token)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [token, attempt, logout])

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (!event.persisted) return
      setLookup({ status: 'checking' })
      setToken(sessionStorage.getItem(storageKey))
      setAttempt(value => value + 1)
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [])

  function start(accessToken: string) {
    sessionStorage.setItem(storageKey, accessToken)
    setLookup({ status: 'checking' })
    setToken(accessToken)
  }

  function retry() {
    setLookup({ status: 'checking' })
    setAttempt(value => value + 1)
  }

  return { token, signedIn: token !== null, lookup, start, retry, logout }
}

export type Session = ReturnType<typeof useSession>
