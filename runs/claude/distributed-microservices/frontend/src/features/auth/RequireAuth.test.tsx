import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it } from 'vitest';

import { CANDIDATE, EMPLOYER, storeSession } from '../../test/authFixtures';
import { jsonResponse, mockApi } from '../../test/fetchMocks';
import type { User } from '../../types/auth';
import { AuthProvider } from './AuthProvider';
import { RequireAuth } from './RequireAuth';

function renderEmployerOnlyPage(signedInAs: User | null) {
  if (signedInAs) {
    storeSession(signedInAs);
  }
  mockApi({ 'GET /api/auth/me': () => jsonResponse(200, signedInAs) });
  const router = createMemoryRouter(
    [
      {
        path: '/employer',
        element: (
          <RequireAuth roles={['Employer']}>
            <h1>Employer dashboard</h1>
          </RequireAuth>
        ),
      },
      { path: '/login', element: <h1>Sign in</h1> },
    ],
    { initialEntries: ['/employer'] },
  );
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
  return router;
}

describe('RequireAuth', () => {
  it('lets users with an allowed role through', () => {
    renderEmployerOnlyPage(EMPLOYER);

    expect(screen.getByRole('heading', { name: 'Employer dashboard' })).toBeInTheDocument();
  });

  it('explains when the role is not allowed', () => {
    renderEmployerOnlyPage(CANDIDATE);

    expect(
      screen.getByRole('heading', { name: 'This page isn’t available to your account' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'It is only available to employer accounts, and you’re signed in with a candidate account.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Employer dashboard')).not.toBeInTheDocument();
  });

  it('redirects guests to sign in, remembering the page', () => {
    const router = renderEmployerOnlyPage(null);

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.state).toEqual({ from: '/employer' });
  });
});
