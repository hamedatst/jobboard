export async function checkHealth(signal: AbortSignal): Promise<boolean> {
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  const response = await fetch('/api/health', { signal: requestSignal, cache: 'no-store' });
  if (!response.ok) return false;

  const data: unknown = await response.json();
  return typeof data === 'object' && data !== null && 'status' in data && data.status === 'ok';
}
