/** Shape of `GET /api/health` as returned by the API gateway. */
export type ComponentStatus = 'ok' | 'unavailable';
export type DatabaseStatus = ComponentStatus | 'unknown';

export interface ServiceHealth {
  name: string;
  status: ComponentStatus;
  database: DatabaseStatus;
}

export interface PlatformHealth {
  status: ComponentStatus;
  services: ServiceHealth[];
}
