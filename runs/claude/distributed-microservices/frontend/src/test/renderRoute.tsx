import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';

import { routes } from '../app/routes';
import { AuthProvider } from '../features/auth/AuthProvider';

/**
 * Renders the real route table at `path` with the app's providers, as `main.tsx` does.
 * `previousPaths` are earlier history entries (reachable with the Back action).
 */
export function renderRoute(path: string, previousPaths: string[] = []) {
  const router = createMemoryRouter(routes, { initialEntries: [...previousPaths, path] });
  return {
    router,
    ...render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  };
}
