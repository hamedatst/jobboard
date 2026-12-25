// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '../App';

const email = 'alex@example.test';
const password = 'an account password';
const token = 'example-session';

function HistoryBack() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>History back</button>;
}

function open(path: string) {
  return render(<MemoryRouter initialEntries={['/account', path]} initialIndex={1}>
    <App /><HistoryBack />
  </MemoryRouter>);
}

function saveToken(expiresAt = Date.now() + 3600000) {
  sessionStorage.setItem('jobboard.session', JSON.stringify({ token, expiresAt }));
}

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

it.each(['Candidate', 'Employer'])('registers a %s, logs in, restores the account and logs out', async role => {
  const user = { id: 1, email, role };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json(user, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ access_token: token, expires_in: 3600 }))
    .mockImplementation(() => Promise.resolve(Response.json(user)));
  vi.stubGlobal('fetch', fetchMock);
  const page = open('/register');
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(role) }));
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));

  await screen.findByText('Account created. Log in to continue.');
  expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/register');
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email, role, password });
  expect(screen.getByLabelText<HTMLInputElement>('Email address').value).toBe(email);
  expect(screen.getByLabelText<HTMLInputElement>('Password').value).toBe('');
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
  await screen.findByText(email);
  expect(screen.getByText(role)).toBeTruthy();
  expect(fetchMock.mock.calls[1][0]).toBe('/api/auth/login');
  expect(fetchMock.mock.calls[2][1].headers).toEqual({ Authorization: 'Bearer ' + token });

  page.unmount();
  open('/account');
  await screen.findByText(email);
  expect(fetchMock.mock.calls[3][0]).toBe('/api/auth/me');
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await screen.findByRole('heading', { name: 'Log in' });
  expect(sessionStorage.length).toBe(0);
  expect(screen.queryByText(email)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'History back' }));
  await screen.findByRole('heading', { name: 'Log in' });
  expect(screen.queryByText(role)).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(4);
});

it.each([['/login', 401, 'The email or password is incorrect.'], ['/register', 409, 'This email is already registered. Log in to continue.']] as const)(
  'reports rejected submissions on %s and permits retry', async (path, status, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status })));
    open(path);
    if (path === '/register') fireEvent.click(screen.getByRole('radio', { name: /Candidate/ }));
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: path === '/login' ? 'Log in' : 'Create an account' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(sessionStorage.length).toBe(0);
  },
);

it('requires valid registration fields before making a request', () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  open('/register');
  fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
  expect(screen.getByLabelText<HTMLInputElement>('Email address').validity.valueMissing).toBe(true);
  expect(screen.getByLabelText<HTMLInputElement>('Password').minLength).toBe(8);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('clears a rejected saved token and prompts for login', async () => {
  saveToken();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 401 })));
  open('/account');
  await screen.findByRole('heading', { name: 'Log in' });
  expect(sessionStorage.length).toBe(0);
});

it('discards an expired session before requesting private content', async () => {
  saveToken(Date.now() - 1);
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  open('/account');
  await screen.findByRole('heading', { name: 'Log in' });
  expect(sessionStorage.length).toBe(0);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('can retry loading a saved session, and logout wins over an in-flight lookup', async () => {
  saveToken();
  let resolve!: (response: Response) => void;
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockReturnValueOnce(new Promise<Response>(done => { resolve = done; })));
  open('/account');
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Loading your account…');
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
  await act(async () => resolve(Response.json({ id: 1, email, role: 'Candidate' })));
  expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy();
  expect(screen.queryByText(email)).toBeNull();
  expect(sessionStorage.length).toBe(0);
});

it('requires login when the session expires on an open account page', async () => {
  vi.useFakeTimers();
  try {
    saveToken(Date.now() + 60_000);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ id: 1, email, role: 'Employer' })));
    await act(async () => { open('/account'); });
    expect(screen.getByText(email)).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeTruthy();
    expect(sessionStorage.length).toBe(0);
    expect(screen.queryByText(email)).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
