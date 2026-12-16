import { render } from '@testing-library/react';
import { createMemoryRouter, type InitialEntry, type RouteObject } from 'react-router';
import { App } from '../app/App';
import { routes as applicationRoutes } from '../app/routes';

/**
 * Renders the application (or the given routes) at `path` with an in-memory router and the
 * same providers as in the browser. `path` may carry router state, e.g. `{ pathname, state }`.
 */
export function renderRoute(path: InitialEntry, routes: RouteObject[] = applicationRoutes) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return { router, ...render(<App router={router} />) };
}
