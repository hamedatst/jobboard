import type { RouteObject } from 'react-router';

import { RequireAuth } from '../auth/RequireAuth';
import { AppLayout } from '../components/layout/AppLayout';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { CreateJobPage } from '../pages/employer/CreateJobPage';
import { EditJobPage } from '../pages/employer/EditJobPage';
import { EmployerJobsPage } from '../pages/employer/EmployerJobsPage';
import { HomePage } from '../pages/HomePage';
import { JobDetailsPage } from '../pages/jobs/JobDetailsPage';
import { JobSearchPage } from '../pages/jobs/JobSearchPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import type { Role } from '../types/user';

const EMPLOYERS: readonly Role[] = ['Employer'];

/**
 * Route table of the application. The pathless child route places the error
 * boundary inside the layout, so the header stays usable if a page fails.
 * Protected pages are wrapped in `RequireAuth` (see src/auth/RequireAuth.tsx).
 */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      {
        errorElement: <RouteErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'jobs', element: <JobSearchPage /> },
          { path: 'jobs/:jobId', element: <JobDetailsPage /> },
          {
            path: 'employer/jobs',
            element: <RequireAuth allowedRoles={EMPLOYERS} />,
            children: [
              { index: true, element: <EmployerJobsPage /> },
              { path: 'new', element: <CreateJobPage /> },
              { path: ':jobId/edit', element: <EditJobPage /> },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
