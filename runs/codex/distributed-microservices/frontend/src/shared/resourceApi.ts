export class ResourceError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export function createClient(
  messages: Record<number, string>,
  unavailable: string,
  conflicts: readonly string[] = [],
) {
  return async function request<T>(
    path: string,
    token: string | null,
    signal: AbortSignal,
    init: RequestInit = {},
  ): Promise<T> {
    const headers = new Headers()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    if (init.body) headers.set('Content-Type', 'application/json')
    const response = await fetch(`/api${path}`, {
      ...init,
      headers,
      cache: 'no-store',
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    })
    if (!response.ok) {
      let message = messages[response.status] ?? unavailable
      if (response.status === 409 && conflicts.length) {
        const body: unknown = await response.json().catch(() => null)
        if (
          typeof body === 'object' &&
          body &&
          'detail' in body &&
          typeof body.detail === 'string' &&
          conflicts.includes(body.detail)
        ) {
          message = body.detail + '.'
        }
      }
      throw new ResourceError(response.status, message)
    }
    return response.json()
  }
}

export type ResourceClient = ReturnType<typeof createClient>

export function failureMessage(cause: unknown) {
  return cause instanceof ResourceError
    ? cause.message
    : 'Unable to reach JobBoard. Please try again.'
}
