import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AccountError, login, register, type Role } from './api';
import type { Session } from './useSession';
import { useFormValidation } from '../shared/useFormValidation';

interface Props {
  mode: 'login' | 'register';
  registeredEmail?: string;
  jobReturn?: { returnToJob: number; listSearch?: string };
  onLogin: (session: Session) => void;
}

function registrationErrors(form: HTMLFormElement) {
  const data = new FormData(form);
  const email = form.elements.namedItem('email');
  return {
    role: data.has('role') ? undefined : 'Select an account type.',
    email: email instanceof HTMLInputElement && email.validity.valid ? undefined : 'Enter a valid email address.',
    password: Array.from(String(data.get('password') ?? '')).length >= 8 ? undefined : 'Use at least 8 characters.',
  };
}

export function AccountForm({ mode, registeredEmail, jobReturn, onLogin }: Props) {
  const creating = mode === 'register';
  const [email, setEmail] = useState(registeredEmail ?? '');
  const [role, setRole] = useState<Role | null>(null);
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const validation = useFormValidation(registrationErrors);
  const errors = validation.errors;
  const active = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  useEffect(() => () => active.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError('');
    if (creating && (!validation.check(event.currentTarget) || !role)) return;
    const controller = new AbortController();
    active.current = controller;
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
      <form className="panel form-stack" noValidate={creating} ref={validation.formRef}
        onChange={creating ? validation.recheck : undefined} onSubmit={submit}>
        {registeredEmail && <p className="notice" role="status">Account created. Log in to continue.</p>}
        {creating && (
          <fieldset>
            <legend>Account type</legend>
            <div className="role-options">
              {(['Candidate', 'Employer'] as const).map(option => (
                <label key={option} className="role-option">
                  <input type="radio" name="role" required checked={role === option}
                    aria-invalid={errors?.role ? true : undefined} aria-describedby={errors?.role ? 'role-error' : undefined}
                    value={option} onChange={() => setRole(option)} />
                  <span>{option}<small>{option === 'Candidate' ? 'Apply for jobs' : 'Post jobs'}</small></span>
                </label>
              ))}
            </div>
            {errors?.role && <p className="form-error" id="role-error" role="alert">{errors.role}</p>}
          </fieldset>
        )}
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="email" autoComplete={creating ? 'email' : 'username'}
            aria-invalid={errors?.email ? true : undefined} aria-describedby={errors?.email ? 'email-error' : undefined}
            required value={email} onChange={event => setEmail(event.target.value)} />
          {errors?.email && <p className="form-error" id="email-error" role="alert">{errors.email}</p>}
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'}
            required minLength={creating ? 8 : undefined} aria-invalid={errors?.password ? true : undefined}
            aria-describedby={errors?.password ? 'password-error' : creating ? 'password-hint' : undefined}
            value={password} onChange={event => setPassword(event.target.value)} />
          {errors?.password ? <p className="form-error" id="password-error" role="alert">{errors.password}</p> :
            creating && <small id="password-hint">Use at least 8 characters.</small>}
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
