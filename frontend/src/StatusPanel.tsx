import type { HealthState } from './health'

const messages = {
  checking: ['Checking connection', 'Contacting the JobBoard services…'],
  ready: ['Connected', 'All three services and their databases are responding.'],
  unavailable: ['Service unavailable', 'A service or its database is unavailable. Try again in a moment.'],
  unreachable: ['Connection interrupted', 'JobBoard could not confirm service status. Try checking again.'],
} satisfies Record<HealthState, [string, string]>

type Props = { state: HealthState; onCheck: () => void }

export function StatusPanel({ state, onCheck }: Props) {
  const [title, detail] = messages[state]
  return (
    <section className="panel" aria-labelledby="status-heading">
      <h1 id="status-heading">Service status</h1>
      <div className="result" role="status" aria-live="polite" aria-atomic="true">
        <h2><span className={`indicator ${state}`} aria-hidden="true" />{title}</h2>
        <p>{detail}</p>
      </div>
      <button type="button" onClick={onCheck} disabled={state === 'checking'}>
        {state === 'checking' ? 'Checking…' : 'Check again'}
      </button>
    </section>
  )
}
