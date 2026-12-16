import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';

function formatTimestamp(isoValue: string): string {
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return isoValue;
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AccountPage() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ variant: 'success' | 'error'; text: string } | null>(
    null,
  );

  if (!user) {
    return null;
  }

  async function handleRefresh() {
    setIsRefreshing(true);
    setFeedback(null);
    try {
      await refreshUser();
      setFeedback({ variant: 'success', text: 'Account session verified with Identity service.' });
    } catch (error) {
      setFeedback({
        variant: 'error',
        text:
          error instanceof ApiError
            ? error.message
            : 'Unable to refresh account details right now.',
      });
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleLogout() {
    logout();
    navigate('/login', {
      replace: true,
      state: { statusMessage: 'You have been signed out.' },
    });
  }

  const roleDescription =
    user.role === 'Employer'
      ? 'Employer accounts can publish, edit, and close their own job postings, view applicants, and update application statuses.'
      : 'Candidate accounts can browse published jobs, submit applications, and track the status of their submitted applications.';

  return (
    <div className="form-stack">
      <section className="hero" aria-labelledby="account-heading" style={{ marginBottom: 0 }}>
        <h1 id="account-heading" className="hero__title">
          Your Account
        </h1>
        <p className="hero__subtitle">{roleDescription}</p>
      </section>

      <Card>
        <div className="section-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h2 className="section-title">Account Profile</h2>
            <Badge variant="success" label={user.role} />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Button
              variant="secondary"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
            >
              {isRefreshing ? 'Verifying…' : 'Verify session'}
            </Button>
            <Button variant="primary" onClick={handleLogout}>
              Sign out
            </Button>
          </div>
        </div>

        {feedback ? (
          <div style={{ marginBottom: '1rem' }}>
            <Alert variant={feedback.variant}>{feedback.text}</Alert>
          </div>
        ) : null}

        <dl className="detail-list">
          <div className="detail-item">
            <dt>Email address</dt>
            <dd>{user.email}</dd>
          </div>
          <div className="detail-item">
            <dt>Role</dt>
            <dd>{user.role}</dd>
          </div>
          <div className="detail-item">
            <dt>Account ID</dt>
            <dd className="mono-text">{user.id}</dd>
          </div>
          <div className="detail-item">
            <dt>Registered</dt>
            <dd>
              <time dateTime={user.created_at}>{formatTimestamp(user.created_at)}</time>
            </dd>
          </div>
        </dl>

        <div className="filter-actions" style={{ marginTop: '1.25rem' }}>
          {user.role === 'Employer' ? (
            <>
              <Link to="/employer/jobs" className="btn btn--primary">
                Manage job postings
              </Link>
              <Link to="/employer/jobs/new" className="btn btn--secondary">
                Post a new job
              </Link>
            </>
          ) : (
            <>
              <Link to="/applications" className="btn btn--primary">
                View my applications
              </Link>
              <Link to="/" className="btn btn--secondary">
                Browse published jobs
              </Link>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
