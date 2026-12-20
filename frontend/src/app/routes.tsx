import type { RouteObject } from 'react-router';

import { AppLayout } from '../components/layout/AppLayout';
import { HomePage } from '../pages/HomePage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';

/** Route table shared by the browser router and the tests. */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      {
        // Pathless boundary: errors render inside the layout, keeping navigation available.
        errorElement: <RouteErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
