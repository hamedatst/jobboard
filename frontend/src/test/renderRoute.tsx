import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';

import { routes as appRoutes } from '../app/routes';

/** Renders the application routes (or custom ones) at `path` in memory. */
export function renderRoute(path: string, routes: RouteObject[] = appRoutes) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const user = userEvent.setup();
  return { router, user, ...render(<RouterProvider router={router} />) };
}
