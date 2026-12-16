import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { fetchPlatformHealth, type HealthCheckResult } from '../../api/health';
import type { HealthState } from '../../types/health';
import { Alert } from '../ui/Alert';
import { Badge, type BadgeVariant } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';

const SERVICE_ITEMS: Array<{ key: 'identity' | 'jobs' | 'applications'; label: string }> = [
  { key: 'identity', label: 'Identity' },
  { key: 'jobs', label: 'Jobs' },
  { key: 'applications', label: 'Applications' },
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

export function PlatformStatusBar() {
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
          : 'Unable to check backend health right now.',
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
    : errorMessage
      ? stateToBadge('unavailable')
      : null;

  return (
    <section className="health-bar" aria-label="Backend platform health">
      <div className="health-bar__top">
        <div className="health-bar__summary">
          <span className="health-bar__title">Platform Health</span>
          {isLoading ? (
            <Spinner label="Checking backend health…" />
          ) : overallBadge ? (
            <Badge variant={overallBadge.variant} label={overallBadge.label} />
          ) : null}
        </div>

        <Button
          variant="secondary"
          onClick={() => void loadHealth()}
          disabled={isLoading}
          aria-label="Refresh backend health status"
        >
          {isLoading ? 'Checking…' : 'Refresh status'}
        </Button>
      </div>

      {!isLoading && errorMessage ? (
        <div style={{ marginTop: '0.75rem' }}>
          <Alert variant="error" title="Backend health unavailable">
            {errorMessage}
          </Alert>
        </div>
      ) : null}

      {!isLoading && health && !health.healthy ? (
        <div style={{ marginTop: '0.75rem' }}>
          <Alert variant="warning" title="One or more backend services are degraded">
            The API gateway is reachable, but at least one service or PostgreSQL database is
            currently unavailable.
          </Alert>
        </div>
      ) : null}

      {!isLoading && health ? (
        <ul className="health-bar__services" aria-label="Service health details">
          {SERVICE_ITEMS.map(({ key, label }) => {
            const service = health.payload.services[key];
            const badge = stateToBadge(service.status);
            return (
              <li key={key} className="health-bar__service">
                <span className="health-bar__service-name">{label}</span>
                <Badge variant={badge.variant} label={badge.label} />
                <span className="health-bar__service-db">
                  DB: {service.database === 'ok' ? 'Connected' : 'Unavailable'}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
