/** Availability of a part of the service, as last observed by the frontend. */
export type Availability = 'available' | 'unavailable' | 'unknown';

/** Result of a health check of the backend and its database. */
export interface ServiceHealth {
  backend: Availability;
  database: Availability;
}
