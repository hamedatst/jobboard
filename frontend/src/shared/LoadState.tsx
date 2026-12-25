export function LoadState({ error, retry, loading = "Loading postings…" }: { error?: string; loading?: string; retry: () => void }) {
  return error ? <div className="panel"><p role="alert">{error}</p><button onClick={retry}>Try again</button></div>
    : <p role="status">{loading}</p>;
}

