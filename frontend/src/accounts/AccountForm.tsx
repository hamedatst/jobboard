import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AccountError, login, register, type Role } from './api';
import type { Session } from './useSession';

interface Props {
  mode: 'login' | 'register';
  registeredEmail?: string;
  jobReturn?: { returnToJob: number; listSearch?: string };
  onLogin: (session: Session) => void;
}

export function AccountForm({ mode, registeredEmail, jobReturn, onLogin }: Props) {
  const creating = mode === 'register';
  const [email, setEmail] = useState(registeredEmail ?? '');
  const [role, setRole] = useState<Role | null>(null);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || (creating && !role)) return;
    const controller = new AbortController();
    active.current = controller;
    setError('');
    setPending(true);
    try {
      if (creating && role) {
        await register(email.trim(), password, role, controller.signal);
        if (!controller.signal.aborted) {
          navigate('/login', { state: { ...jobReturn, registeredEmail: email.trim() }, replace: true });
        }
      } else {
        const session = await login(email.trim(), password, controller.signal);
        if (!controller.signal.aborted) onLogin(session);
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(reason instanceof AccountError ? reason.message : 'Unable to connect. Please try again.');
      }
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const title = creating ? 'Create an account' : 'Log in';
  return (
    <section className="account-page" aria-labelledby="account-title">
      <h1 id="account-title">{title}</h1>
      <form className="panel account-form" onSubmit={submit}>
        {registeredEmail && <p className="notice" role="status">Account created. Log in to continue.</p>}
        {creating && (
          <fieldset>
            <legend>Account type</legend>
            <div className="role-options">
              {(['Candidate', 'Employer'] as const).map(option => (
                <label key={option} className="role-option">
                  <input type="radio" name="role" required checked={role === option}
                    value={option} onChange={() => setRole(option)} />
                  <span>{option}<small>{option === 'Candidate' ? 'Apply for jobs' : 'Post jobs'}</small></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="email" autoComplete={creating ? 'email' : 'username'}
            required value={email} onChange={event => setEmail(event.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'}
            required minLength={creating ? 8 : undefined} aria-describedby={creating ? 'password-hint' : undefined}
            value={password} onChange={event => setPassword(event.target.value)} />
          {creating && <small id="password-hint">Use at least 8 characters.</small>}
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button disabled={pending}>{pending ? (creating ? 'Creating account…' : 'Logging in…') : title}</button>
        <p className="form-switch">{creating ? 'Already have an account? ' : 'New to JobBoard? '}
          <Link state={jobReturn} to={creating ? '/login' : '/register'}>{creating ? 'Log in' : 'Create an account'}</Link>
        </p>
      </form>
    </section>
  );
}
