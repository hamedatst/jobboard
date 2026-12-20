import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useFieldValidation } from '../shared/useFieldValidation'
import { AccountError, login, register, type Role } from './api'

type Props = { mode: 'login' | 'register'; startSession: (token: string) => void }

export function AccountForm({ mode, startSession }: Props) {
  const creating = mode === 'register'
  const navigate = useNavigate()
  const location = useLocation()
  const jobReturn =
    typeof location.state?.jobId === 'string'
      ? { jobId: location.state.jobId, search: location.state.search }
      : undefined
  const registeredEmail =
    !creating && typeof location.state?.registeredEmail === 'string'
      ? location.state.registeredEmail
      : ''
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [role, setRole] = useState<Role>('Candidate')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const validation = useFieldValidation(field => {
    if (field.name === 'email' && (field.validity.valueMissing || field.validity.typeMismatch))
      return 'Enter a valid email address.'
    if (field.name === 'password') {
      if (creating && Array.from(field.value).length < 8)
        return 'Enter a password with at least 8 characters.'
      if (field.validity.valueMissing) return 'Enter your password.'
    }
    return ''
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    if (!validation.validate(event.currentTarget)) return
    const data = new FormData(event.currentTarget)
    const details = {
      email: String(data.get('email')).trim(),
      password: String(data.get('password')),
    }
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    try {
      if (creating) {
        const user = await register({ ...details, role }, controller.signal)
        if (!controller.signal.aborted) {
          navigate('/login', {
            replace: true,
            state: { ...jobReturn, registeredEmail: user.email },
          })
        }
      } else {
        const token = await login(details, controller.signal)
        if (!controller.signal.aborted) {
          startSession(token)
        }
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          cause instanceof AccountError
            ? cause.message
            : 'Unable to reach your account. Try again.',
        )
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="account-layout">
      <section className="panel account-panel" aria-labelledby="account-heading">
        <h1 id="account-heading">{creating ? 'Create an account' : 'Log in'}</h1>
        {registeredEmail && (
          <p className="notice" role="status">
            Account created. Log in with your password.
          </p>
        )}
        <form noValidate onSubmit={submit} aria-busy={busy}>
          {creating && (
            <fieldset>
              <legend>Account type</legend>
              <div className="role-options">
                {(['Candidate', 'Employer'] as const).map((option) => (
                  <label key={option}>
                    <input
                      type="radio"
                      name="role"
                      value={option}
                      checked={role === option}
                      onChange={() => setRole(option)}
                    />
                    {option}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input
              {...validation.fieldProps('email')}
              name="email"
              type="email"
              autoComplete="email"
              required
              defaultValue={registeredEmail}
            />
            {validation.errorFor('email')}
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password-control">
              <input
                {...validation.fieldProps('password', creating ? 'password-hint' : undefined)}
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={creating ? 8 : undefined}
                autoComplete={creating ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                className="password-toggle"
                aria-controls="password"
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? 'Hide' : 'Show'}
                <span className="sr-only"> password</span>
              </button>
            </div>
            {creating && <small id="password-hint">Use at least 8 characters.</small>}
            {validation.errorFor('password')}
          </div>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy}>
            {creating
              ? busy
                ? 'Creating account…'
                : 'Create account'
              : busy
                ? 'Logging in…'
                : 'Log in'}
          </button>
        </form>
        <p className="alternate">
          {creating ? 'Already registered? ' : 'New to JobBoard? '}
          <Link to={creating ? '/login' : '/register'} state={jobReturn}>
            {creating ? 'Log in' : 'Create an account'}
          </Link>
        </p>
      </section>
    </div>
  )
}
