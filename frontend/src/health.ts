export type HealthState = 'checking' | 'ready' | 'unavailable' | 'unreachable'

export async function checkHealth(signal: AbortSignal): Promise<Exclude<HealthState, 'checking'>> {
  try {
    const response = await fetch('/api/health', { signal, cache: 'no-store' })
    if (response.status === 503) return 'unavailable'
    if (response.status !== 200) return 'unreachable'

    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null && 'status' in body && body.status === 'ok') {
      return 'ready'
    }
  } catch {
    // Includes request timeouts, an unreachable gateway and invalid JSON.
  }
  return 'unreachable'
}
