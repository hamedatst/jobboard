import { useEffect, useState } from 'react'
import { checkHealth, type HealthState } from './health'
import { StatusPanel } from './StatusPanel'

export function App() {
  const [state, setState] = useState<HealthState>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    void checkHealth(controller.signal).then(result => {
      window.clearTimeout(timeout)
      if (active) setState(result)
    })
    return () => {
      active = false
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [attempt])

  function recheck() {
    setState('checking')
    setAttempt(value => value + 1)
  }

  return (
    <>
      <header><div className="container brand">JobBoard</div></header>
      <main className="container">
        <StatusPanel state={state} onCheck={recheck} />
      </main>
    </>
  )
}
