export function LoadingMessage({ children }: { children: string }) {
  return (
    <p className="loading-message" role="status">
      {children}
    </p>
  )
}

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="job-message">
      <p role="alert">{message}</p>
      <button className="secondary" onClick={retry}>
        Try again
      </button>
    </div>
  )
}
