import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { PageLayout } from './components/layout/PageLayout';
import { AccountPage } from './pages/AccountPage';
import { CandidateApplicationsPage } from './pages/CandidateApplicationsPage';
import { EmployerApplicantsPage } from './pages/EmployerApplicantsPage';
import { EmployerJobsPage } from './pages/EmployerJobsPage';
import { JobDetailsPage } from './pages/JobDetailsPage';
import { JobFormPage } from './pages/JobFormPage';
import { JobsListPage } from './pages/JobsListPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

export function App() {
  return (
    <PageLayout>
      <Routes>
        <Route path="/" element={<JobsListPage />} />
        <Route path="/jobs/:id" element={<JobDetailsPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/account"
          element={
            <ProtectedRoute>
              <AccountPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/applications"
          element={
            <ProtectedRoute allowedRoles={['Candidate']}>
              <CandidateApplicationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/employer/jobs"
          element={
            <ProtectedRoute allowedRoles={['Employer']}>
              <EmployerJobsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/employer/jobs/new"
          element={
            <ProtectedRoute allowedRoles={['Employer']}>
              <JobFormPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/employer/jobs/:id/edit"
          element={
            <ProtectedRoute allowedRoles={['Employer']}>
              <JobFormPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/employer/jobs/:id/applications"
          element={
            <ProtectedRoute allowedRoles={['Employer']}>
              <EmployerApplicantsPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </PageLayout>
  );
}
