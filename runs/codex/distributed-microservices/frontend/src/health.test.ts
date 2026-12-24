import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkHealth } from './health'

describe('gateway health', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each<[number, string, string]>([
    [200, '{"status":"ok"}', 'ready'],
    [503, '{"status":"unavailable"}', 'unavailable'],
    [502, 'Bad gateway', 'unreachable'],
    [200, '<html></html>', 'unreachable'],
    [200, '{}', 'unreachable'],
  ])('handles HTTP %i with body %s', async (status, body, expected) => {
    const fetch = vi.fn().mockResolvedValue(new Response(body, { status }))
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    expect(await checkHealth(signal)).toBe(expected)
    expect(fetch).toHaveBeenCalledWith('/api/health', { signal, cache: 'no-store' })
  })

  it('handles a failed request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    expect(await checkHealth(new AbortController().signal)).toBe('unreachable')
  })
})
