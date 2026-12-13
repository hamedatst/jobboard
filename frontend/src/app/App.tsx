import type { ComponentProps } from 'react';
import { RouterProvider } from 'react-router/dom';
import { AuthProvider } from '../features/auth/AuthProvider';

type AppRouter = ComponentProps<typeof RouterProvider>['router'];

/** Application-wide providers around the router; shared by the browser entry point and tests. */
export function App({ router }: { router: AppRouter }) {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
