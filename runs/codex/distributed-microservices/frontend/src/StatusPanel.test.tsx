import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { StatusPanel } from './StatusPanel'
import type { HealthState } from './health'

it.each<[HealthState, string]>([
  ['checking', 'Checking connection'],
  ['ready', 'Connected'],
  ['unavailable', 'Service unavailable'],
  ['unreachable', 'Connection interrupted'],
])('renders the %s state with a text status and check control', (state, label) => {
  const html = renderToStaticMarkup(<StatusPanel state={state} onCheck={vi.fn()} />)
  expect(html).toContain(label)
  expect(html).toContain('role="status"')
  expect(html).toContain(state === 'checking' ? 'Checking…' : 'Check again')
  expect(html.includes('disabled=""')).toBe(state === 'checking')
})
