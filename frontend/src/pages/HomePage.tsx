import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { fetchPlatformHealth, type HealthCheckResult } from '../api/health';
import { Alert } from '../components/ui/Alert';
import { Badge, type BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import type { HealthState } from '../types/health';

const SERVICE_LABELS: Array<{ key: 'identity' | 'jobs' | 'applications'; label: string }> = [
  { key: 'identity', label: 'Identity Service' },
  { key: 'jobs', label: 'Jobs Service' },
  { key: 'applications', label: 'Applications Service' },
];

function stateToBadge(state: HealthState): { variant: BadgeVariant; label: string } {
  if (state === 'ok') {
    return { variant: 'success', label: 'Operational' };
  }
  if (state === 'degraded') {
    return { variant: 'warning', label: 'Degraded' };
  }
  return { variant: 'error', label: 'Unavailable' };
}

export function HomePage() {
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const loadHealth = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await fetchPlatformHealth(signal);
      setHealth(result);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      setHealth(null);
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Unable to check platform availability right now. Please try again.',
      );
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadHealth(controller.signal);
    return () => controller.abort();
  }, [loadHealth]);

  const overallBadge = health
    ? stateToBadge(health.healthy ? 'ok' : health.payload.status)
    : null;

  return (
    <div>
      <section className="hero" aria-labelledby="hero-heading">
        <h1 id="hero-heading" className="hero__title">
          JobBoard Recruitment Platform
        </h1>
        <p className="hero__subtitle">
          Connecting employers and candidates through independently deployed services for
          accounts, job listings, and applications.
        </p>
      </section>

      <Card>
        <div className="section-header">
          <div>
            <h2 className="section-title">Platform Availability</h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {overallBadge ? (
              <Badge variant={overallBadge.variant} label={overallBadge.label} />
            ) : null}
            <Button
              variant="secondary"
              onClick={() => void loadHealth()}
              disabled={isLoading}
              aria-label="Refresh platform availability status"
            >
              {isLoading ? 'Checking…' : 'Refresh status'}
            </Button>
          </div>
        </div>

        {isLoading ? (
          <Spinner label="Checking API gateway and backend service health…" />
        ) : null}

        {!isLoading && errorMessage ? (
          <Alert variant="error" title="Service connection unavailable">
            {errorMessage}
          </Alert>
        ) : null}

        {!isLoading && health && !health.healthy ? (
          <div style={{ marginBottom: '1rem' }}>
            <Alert variant="warning" title="One or more services are currently unavailable">
              The API gateway is reachable, but at least one backend service or PostgreSQL database
              is temporarily unavailable. Services recover automatically once connectivity is
              restored.
            </Alert>
          </div>
        ) : null}

        {!isLoading && health ? (
          <div className="service-grid" role="list" aria-label="Backend service health">
            {SERVICE_LABELS.map(({ key, label }) => {
              const serviceStatus = health.payload.services[key];
              const badge = stateToBadge(serviceStatus.status);
              return (
                <article key={key} className="service-item" role="listitem">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <h3 className="service-item__name">{label}</h3>
                    <Badge variant={badge.variant} label={badge.label} />
                  </div>
                  <p className="service-item__meta">
                    Database: <strong>{serviceStatus.database === 'ok' ? 'Connected' : 'Unavailable'}</strong>
                  </p>
                </article>
              );
            })}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
