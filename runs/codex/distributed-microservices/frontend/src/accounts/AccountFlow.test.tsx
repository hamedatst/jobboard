// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { App } from '../App'

const user = { id: '8749e064-0cf9-4ad3-9366-133814a734ef', email: 'account@example.test', role: 'Employer' }
function token(exp = Date.now() / 1000 + 1800) {
  return `header.${btoa(JSON.stringify({ exp }))}.signature`
}
function HistoryBack() {
  const navigate = useNavigate()
  return <button onClick={() => navigate(-1)}>History back</button>
}
function open(path: string) {
  render(<MemoryRouter initialEntries={['/account', path]}><App /><HistoryBack /></MemoryRouter>)
}

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('marks both invalid registration fields and focuses the first remaining error', async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json(user, { status: 201 }))
  vi.stubGlobal('fetch', fetcher)
  open('/register')
  const email = screen.getByLabelText<HTMLInputElement>('Email address')
  const password = screen.getByLabelText<HTMLInputElement>('Password')
  const submit = screen.getByRole('button', { name: 'Create account' })
  fireEvent.change(email, { target: { value: 'invalid' } })
  fireEvent.change(password, { target: { value: 'short' } })
  fireEvent.click(submit)
  expect(document.activeElement).toBe(email)
  const emailError = screen.getByText('Enter a valid email address.')
  const passwordError = screen.getByText('Enter a password with at least 8 characters.')
  for (const [field, error] of [[email, emailError], [password, passwordError]]) {
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(field.getAttribute('aria-describedby')?.split(' ')).toContain(error.id)
  }
  fireEvent.change(email, { target: { value: user.email } })
  expect(email.getAttribute('aria-invalid')).toBeNull()
  expect(emailError.isConnected).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))
  expect(password.getAttribute('aria-invalid')).toBe('true')
  fireEvent.click(submit)
  expect(document.activeElement).toBe(password)
  expect(fetcher).not.toHaveBeenCalled()
  fireEvent.change(password, { target: { value: 'corrected password' } })
  expect(password.getAttribute('aria-describedby')).toBe('password-hint')
  expect(passwordError.isConnected).toBe(false)
  fireEvent.click(submit)
  expect(await screen.findByText('Account created. Log in with your password.')).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it.each(['Candidate', 'Employer'])('registers a %s, logs in, and clears access on logout and back navigation', async role => {
  const account = { ...user, role }
  const accessToken = token()
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json(account, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ access_token: accessToken }))
    .mockResolvedValueOnce(Response.json(account))
  vi.stubGlobal('fetch', fetch)
  open('/register')
  fireEvent.click(screen.getByLabelText(role))
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret pw' } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
  expect(await screen.findByText('Account created. Log in with your password.')).toBeTruthy()
  expect(fetch.mock.calls[0][0]).toBe('/api/auth/register')
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
    email: account.email, password: 'secret pw', role,
  })
  expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('')
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret pw' } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
  expect(await screen.findByText(user.email)).toBeTruthy()
  expect(screen.getByText(role)).toBeTruthy()
  expect(fetch.mock.calls[1][0]).toBe('/api/auth/login')
  expect(fetch.mock.calls[2][0]).toBe('/api/auth/me')
  expect(fetch.mock.calls[2][1]?.headers).toEqual({ Authorization: `Bearer ${accessToken}` })
  expect(sessionStorage.getItem('jobboard.accessToken')).toBe(accessToken)
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'History back' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy())
  expect(screen.queryByText(user.email)).toBeNull()
  expect(sessionStorage.getItem('jobboard.accessToken')).toBeNull()
  expect(fetch).toHaveBeenCalledTimes(3)
})

it.each([
  ['/login', 401, 'Log in', 'The email or password is incorrect.'],
  ['/register', 409, 'Create account', 'This email is already registered. Log in to your account.'],
  ['/register', 422, 'Create account', 'Check the email, password and account details and try again.'],
] as const)('reports HTTP errors on %s (%i)', async (path, status, action, message) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ detail: 'private' }, { status })))
  open(path)
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
  fireEvent.click(screen.getByRole('button', { name: action }))
  expect((await screen.findByRole('alert')).textContent).toBe(message)
  expect(sessionStorage.length).toBe(0)
})

it('clears a saved token when Identity rejects it', async () => {
  sessionStorage.setItem('jobboard.accessToken', 'invalid')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 401 })))
  open('/account')
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
  expect(sessionStorage.length).toBe(0)
})

it('recovers current-user lookup after an outage without losing the session', async () => {
  sessionStorage.setItem('jobboard.accessToken', token())
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json(user)))
  open('/account')
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText(user.email)).toBeTruthy()
})

it('discards a late current-user response after logout', async () => {
  sessionStorage.setItem('jobboard.accessToken', token())
  let complete!: (result: Response) => void
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { complete = resolve })))
  open('/account')
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  await act(() => complete(Response.json(user)))
  expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
  expect(screen.queryByText(user.email)).toBeNull()
  expect(sessionStorage.length).toBe(0)
})

it('requires login when a verified session reaches expiry', async () => {
  vi.useFakeTimers()
  try {
    sessionStorage.setItem('jobboard.accessToken', token(Math.floor(Date.now() / 1000) + 60))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(user)))
    await act(async () => open('/account'))
    expect(screen.getByText(user.email)).toBeTruthy()
    await act(() => vi.advanceTimersByTimeAsync(60000))
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy()
    expect(sessionStorage.length).toBe(0)
  } finally {
    vi.useRealTimers()
  }
})

it('checks tab storage again when a cached document is restored', async () => {
  sessionStorage.setItem('jobboard.accessToken', token())
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(user)))
  open('/account')
  expect(await screen.findByText(user.email)).toBeTruthy()
  sessionStorage.clear()
  act(() => { window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })) })
  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeTruthy()
  expect(screen.queryByText(user.email)).toBeNull()
})
