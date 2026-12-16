import { useEffect, useRef, useState } from 'react'
import { failureMessage, JobsError, jobsRequest } from './api'

type Result<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'error'; message: string }

export function useJobs<T>(path: string, token: string | null = null, logout?: () => void) {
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
    jobsRequest<T>(path, token, controller.signal)
      .then((data) => finish({ state: 'ready', data }))
      .catch((cause) => {
        if (controller.signal.aborted) return
        if (cause instanceof JobsError && cause.status === 401) logout?.()
        finish({ state: 'error', message: failureMessage(cause) })
      })
    return () => controller.abort()
  }, [path, token, attempt, logout])
  const result: Result<T> =
    response?.path === path && response.token === token && response.attempt === attempt
      ? response.result
      : { state: 'loading' }
  return { result, reload: () => setAttempt((n) => n + 1) }
}

export function useJobMutation(token: string, logout: () => void) {
  const active = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => active.current?.abort(), [])
  async function save(
    path: string,
    method: 'POST' | 'PATCH',
    fields: object,
    onSuccess: () => void,
  ) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    try {
      await jobsRequest(path, token, controller.signal, { method, body: JSON.stringify(fields) })
      if (!controller.signal.aborted) onSuccess()
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (cause instanceof JobsError && cause.status === 401) logout()
        setError(failureMessage(cause))
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      active.current = null
    }
  }
  return { save, busy, error }
}
