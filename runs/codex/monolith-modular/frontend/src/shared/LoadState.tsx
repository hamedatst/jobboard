export function LoadState({ error, retry, loading = "Loading postings…" }: { error?: string; loading?: string; retry: () => void }) {
  return error ? <div className="panel load-state"><p role="alert">{error}</p><button onClick={retry}>Try again</button></div>
    : <p className="loading-state" role="status">{loading}</p>;
}
