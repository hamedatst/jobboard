import type { HealthState } from './health'

const messages = {
  checking: ['Checking connection', 'Contacting the JobBoard services…'],
  ready: ['Connected', 'All three services and their databases are responding.'],
  unavailable: [
    'Service unavailable',
    'A service or its database is unavailable. Try again in a moment.',
  ],
  unreachable: [
    'Connection interrupted',
    'JobBoard could not confirm service status. Try checking again.',
  ],
} satisfies Record<HealthState, [string, string]>

type Props = { embedded?: boolean; state: HealthState; onCheck: () => void }

export function StatusPanel({ state, onCheck, embedded = false }: Props) {
  const [title, detail] = messages[state]
  const Heading = embedded ? 'h2' : 'h1'
  return (
    <section className="panel status-panel" aria-labelledby="status-heading">
      <Heading id="status-heading">Service status</Heading>
      <div className="result" role="status" aria-live="polite" aria-atomic="true">
        <strong className="connection">
          <span className={`indicator ${state}`} aria-hidden="true" />
          {title}
        </strong>
        <p>{detail}</p>
      </div>
      <button className="secondary" type="button" onClick={onCheck} disabled={state === 'checking'}>
        {state === 'checking' ? 'Checking…' : 'Check again'}
      </button>
    </section>
  )
}
