import { render } from '@testing-library/react';
import { createMemoryRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { routes as applicationRoutes } from '../app/routes';

/** Renders the application (or the given routes) at `path` using an in-memory router. */
export function renderRoute(path: string, routes: RouteObject[] = applicationRoutes) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return { router, ...render(<RouterProvider router={router} />) };
}
