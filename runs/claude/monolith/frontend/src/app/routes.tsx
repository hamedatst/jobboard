import type { RouteObject } from 'react-router';
import { AppLayout } from '../components/layout/AppLayout';
import { RequireAuth } from '../features/auth/RequireAuth';
import { RequireRole } from '../features/auth/RequireRole';
import { AccountPage } from '../pages/AccountPage';
import { EmployerJobsPage } from '../pages/EmployerJobsPage';
import { HomePage } from '../pages/HomePage';
import { JobApplicantsPage } from '../pages/JobApplicantsPage';
import { JobDetailsPage } from '../pages/JobDetailsPage';
import { EditJobPage, NewJobPage } from '../pages/JobFormPages';
import { JobsPage } from '../pages/JobsPage';
import { LoginPage } from '../pages/LoginPage';
import { MyApplicationsPage } from '../pages/MyApplicationsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RegisterPage } from '../pages/RegisterPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';

/**
 * Application route table. The inner error boundary sits inside the layout so that the
 * header and footer stay available when a page fails to render; the outer one is a last
 * resort should the layout itself fail. Pages below `RequireAuth` need a logged-in user.
 */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: <RouteErrorPage standalone />,
    children: [
      {
        errorElement: <RouteErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'jobs', element: <JobsPage /> },
          { path: 'jobs/:jobId', element: <JobDetailsPage /> },
          {
            element: <RequireAuth />,
            children: [
              { path: 'account', element: <AccountPage /> },
              {
                element: <RequireRole allowedRole="Employer" />,
                children: [
                  { path: 'employer/jobs', element: <EmployerJobsPage /> },
                  { path: 'employer/jobs/new', element: <NewJobPage /> },
                  { path: 'employer/jobs/:jobId/edit', element: <EditJobPage /> },
                  { path: 'employer/jobs/:jobId/applications', element: <JobApplicantsPage /> },
                ],
              },
              {
                element: <RequireRole allowedRole="Candidate" />,
                children: [{ path: 'applications', element: <MyApplicationsPage /> }],
              },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
