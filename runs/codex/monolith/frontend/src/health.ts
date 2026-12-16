export type Health = "ready" | "unavailable" | "unreachable";

export async function getHealth(signal: AbortSignal): Promise<Health> {
  try {
    const response = await fetch("/api/health", {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    });
    if (response.status === 503) return "unavailable";
    if (response.status !== 200) return "unreachable";

    const body: unknown = await response.json();
    return typeof body === "object" && body !== null && "status" in body && body.status === "ok"
      ? "ready"
      : "unreachable";
  } catch {
    return "unreachable";
  }
}
