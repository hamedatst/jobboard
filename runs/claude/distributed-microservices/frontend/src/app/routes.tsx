import type { RouteObject } from 'react-router';

import { AppLayout } from '../components/layout/AppLayout';
import { RequireAuth } from '../features/auth/RequireAuth';
import { AccountPage } from '../pages/AccountPage';
import { CreateJobPage } from '../pages/CreateJobPage';
import { EditJobPage } from '../pages/EditJobPage';
import { EmployerJobsPage } from '../pages/EmployerJobsPage';
import { JobApplicantsPage } from '../pages/JobApplicantsPage';
import { JobDetailsPage } from '../pages/JobDetailsPage';
import { JobSearchPage } from '../pages/JobSearchPage';
import { LoginPage } from '../pages/LoginPage';
import { MyApplicationsPage } from '../pages/MyApplicationsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RegisterPage } from '../pages/RegisterPage';
import { RouteErrorPage } from '../pages/RouteErrorPage';
import { StatusPage } from '../pages/StatusPage';

const EMPLOYER_ONLY = ['Employer'] as const;
const CANDIDATE_ONLY = ['Candidate'] as const;

/** Route table shared by the browser router and the tests. */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      {
        // Pathless boundary: errors render inside the layout, keeping navigation available.
        errorElement: <RouteErrorPage />,
        children: [
          { index: true, element: <JobSearchPage /> },
          { path: 'jobs/:jobId', element: <JobDetailsPage /> },
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'status', element: <StatusPage /> },
          {
            path: 'account',
            element: (
              <RequireAuth>
                <AccountPage />
              </RequireAuth>
            ),
          },
          {
            path: 'applications',
            element: (
              <RequireAuth roles={CANDIDATE_ONLY}>
                <MyApplicationsPage />
              </RequireAuth>
            ),
          },
          {
            path: 'employer/jobs',
            children: [
              {
                index: true,
                element: (
                  <RequireAuth roles={EMPLOYER_ONLY}>
                    <EmployerJobsPage />
                  </RequireAuth>
                ),
              },
              {
                path: 'new',
                element: (
                  <RequireAuth roles={EMPLOYER_ONLY}>
                    <CreateJobPage />
                  </RequireAuth>
                ),
              },
              {
                path: ':jobId/edit',
                element: (
                  <RequireAuth roles={EMPLOYER_ONLY}>
                    <EditJobPage />
                  </RequireAuth>
                ),
              },
              {
                path: ':jobId/applications',
                element: (
                  <RequireAuth roles={EMPLOYER_ONLY}>
                    <JobApplicantsPage />
                  </RequireAuth>
                ),
              },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
