import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, parsePath, RouterProvider, type RouteObject } from 'react-router';

import { routes as appRoutes } from '../app/routes';
import { AuthProvider } from '../auth/AuthProvider';

interface RenderRouteOptions {
  routes?: RouteObject[];
  /** Location state of the initial entry, e.g. `{ from: '/jobs' }`. */
  state?: unknown;
}

/**
 * Renders the application routes (or custom ones) at `path` in memory, inside
 * the same providers as the real application.
 */
export function renderRoute(path: string, { routes = appRoutes, state }: RenderRouteOptions = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [{ ...parsePath(path), state }] });
  const user = userEvent.setup();
  return {
    router,
    user,
    ...render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  };
}
