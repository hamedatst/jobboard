export type HealthState = 'ok' | 'degraded' | 'unavailable';

export interface ServiceHealth {
  status: HealthState;
  database: HealthState;
}

export interface PlatformHealthResponse {
  status: HealthState;
  services: {
    identity: ServiceHealth;
    jobs: ServiceHealth;
    applications: ServiceHealth;
  };
}
