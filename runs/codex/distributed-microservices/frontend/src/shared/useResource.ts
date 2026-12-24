import { useEffect, useRef, useState } from 'react'
import { failureMessage, ResourceError, type ResourceClient } from './resourceApi'

type Result<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'error'; message: string }

export function useResource<T>(
  request: ResourceClient,
  path: string,
  token: string | null = null,
  logout?: () => void,
) {
  const [attempt, setAttempt] = useState(0)
  const [response, setResponse] = useState<{
    path: string
    token: string | null
    attempt: number
    result: Result<T>
  }>()
  useEffect(() => {
    const controller = new AbortController()
    function finish(result: Result<T>) {
      if (!controller.signal.aborted) setResponse({ path, token, attempt, result })
    }
    request<T>(path, token, controller.signal)
      .then((data) => finish({ state: 'ready', data }))
      .catch((cause) => {
        if (controller.signal.aborted) return
        if (cause instanceof ResourceError && cause.status === 401) logout?.()
        finish({ state: 'error', message: failureMessage(cause) })
      })
    return () => controller.abort()
  }, [path, token, attempt, logout, request])
  const result: Result<T> =
    response?.path === path && response.token === token && response.attempt === attempt
      ? response.result
      : { state: 'loading' }
  return { result, reload: () => setAttempt((n) => n + 1) }
}

export function useMutation(request: ResourceClient, token: string, logout: () => void) {
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => active.current?.abort(), [])
  async function save<T = unknown>(
    path: string,
    method: 'POST' | 'PATCH',
    fields: object,
    onSuccess: (value: T) => void,
  ) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      const result = await request<T>(path, token, controller.signal, {
        method,
        body: JSON.stringify(fields),
      })
      if (!controller.signal.aborted) onSuccess(result)
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof ResourceError && cause.status === 401) logout()
        setError(failureMessage(cause))
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      active.current = null
    }
  }
  return { save, busy, error }
}
