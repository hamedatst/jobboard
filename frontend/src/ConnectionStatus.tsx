import { useEffect, useState } from 'react';
import { checkHealth } from './health';

type State = 'checking' | 'ready' | 'unavailable';

const messages: Record<State, { title: string; detail: string }> = {
  checking: { title: 'Checking connection…', detail: 'Contacting the JobBoard service.' },
  ready: { title: 'Connected', detail: 'The service can reach the JobBoard database.' },
  unavailable: { title: 'Service unavailable', detail: 'Wait a moment, then check the connection again.' },
};

export function ConnectionStatus() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      let available = false;
      try {
        available = await checkHealth(controller.signal);
      } catch {
        // Network errors and timeouts use the same retry action.
      }
      if (!controller.signal.aborted) setState(available ? 'ready' : 'unavailable');
    }
    void check();
    return () => controller.abort();
  }, [attempt]);

  function checkAgain() {
    setState('checking');
    setAttempt(value => value + 1);
  }

  return (
    <section className="connection" aria-labelledby="connection-heading">
      <h1 id="connection-heading">Connection status</h1>
      <div className="panel">
        <div role="status" aria-atomic="true">
          <h2><span className={`indicator ${state}`} aria-hidden="true" />{messages[state].title}</h2>
          <p>{messages[state].detail}</p>
        </div>
        <button type="button" onClick={checkAgain} disabled={state === 'checking'}>Check again</button>
      </div>
    </section>
  );
}
