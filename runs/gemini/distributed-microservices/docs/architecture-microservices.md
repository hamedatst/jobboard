# Architecture Specification — Microservices

- **Project:** JobBoard
- **Architecture version:** 1.0
- **Experiment:** Main experimental study
- **Related specification:** `docs/SRS.md`

## 1. Objective

Implement the JobBoard application in the microservices architectural style: independently deployable backend services, each owning its data, coordinated by choreography through asynchronous events.

All functional and non-functional requirements follow SRS version 1.0 (`docs/SRS.md` in the implementation repository), including UI-01 through UI-13. The external API, user workflows and frontend requirements are the same as in the SRS. Only the internal architecture changes.

The architecture must remain understandable, maintainable, testable and suitable for a small full-stack application.

## 2. System Components

| Component | Responsibility |
|---|---|
| Frontend | React and TypeScript user interface. |
| API gateway | Single public entry point for all `/api` requests; routes each request to the responsible service. |
| Identity service | Registration, login, current-user lookup and issuing access tokens. |
| Jobs service | Job creation, editing, closure, employer job listing, public browsing, details, search, filtering, sorting and pagination. |
| Applications service | Application submission, duplicate prevention, candidate tracking, employer applicant listing and status updates. |
| Databases | One PostgreSQL database for each business service. |
| Message broker | Asynchronous delivery of events between services. |

The business services are FastAPI applications. Each service is built and deployed as its own container.

The gateway contains no business logic. It may be implemented with FastAPI or with a standard reverse proxy.

The agent chooses an open-source message broker that runs locally in Docker Compose.

## 3. Docker Compose Services

Docker Compose must start the complete system locally. The following Compose service names are required, so that the independent evaluation can address each component:

| Compose service | Component |
|---|---|
| `frontend` | Frontend |
| `gateway` | API gateway |
| `identity` | Identity service |
| `jobs` | Jobs service |
| `applications` | Applications service |
| `identity-db` | PostgreSQL for the Identity service |
| `jobs-db` | PostgreSQL for the Jobs service |
| `applications-db` | PostgreSQL for the Applications service |
| `broker` | Message broker |

Additional Compose services, such as one-off migration jobs, are allowed and must be documented.

Each database uses persistent storage.

## 4. Data Ownership

Each business service owns its data and is the only component that connects to its database.

- A service must not read or write another service's database.
- Services must not share tables, schemas or database credentials.
- Constraints within one service are enforced by its database, including the unique application per `(job_id, candidate_id)`.
- References to data owned by another service (`employer_id`, `job_id`, `candidate_id`) are stored as identifiers. The owning business logic validates them, because a foreign key cannot span databases.

## 5. Communication

### External

- The frontend communicates only with the gateway, through the API defined in the SRS.
- The gateway forwards requests to the business services over HTTP.

### Between services

- State changes that another service needs are published as events through the broker.
- A service that needs data owned by another service keeps a local read model, updated from those events.
- Business services do not call each other synchronously to handle a request.
- Coordination is by choreography: each service reacts to events, and no central orchestrator directs the workflow.
- At minimum, the Jobs service publishes an event when a job is created, updated or closed. The Applications service consumes these events to know each job's owner, status and the details it displays.

### Reliability

- An event for a committed change must eventually be delivered, including after a restart of the publishing service, the consuming service or the broker.
- Consumers must handle duplicate deliveries without duplicating effects.
- Event names, payloads and delivery guarantees must be documented.

## 6. Service Internal Structure

Each business service keeps the separation of responsibilities used for the layered architecture:

- an API layer for endpoints, request validation and HTTP responses;
- a service layer for use cases, business rules, permissions and ownership checks;
- a data-access layer for persistence;
- separate components for publishing and consuming events.

Route handlers must not contain substantial business logic or execute database queries directly.

## 7. Authentication and Security

- The Identity service issues access tokens.
- The other services validate access tokens locally, without calling the Identity service.
- Roles and ownership are enforced by the service that owns the affected data.
- Passwords are securely hashed.
- Secrets are supplied through environment variables.
- Logout is performed by clearing the frontend authentication state and token, as specified in the SRS.

## 8. Health and Recovery

`GET /api/health` is answered through the gateway.

- It returns HTTP 200 when the gateway, every business service and every service database are available.
- It returns HTTP 503 when the gateway is reachable but any service database is unavailable.

After a database recovers, health and all required operations must recover without data loss, as required by the SRS.

## 9. Testing and Execution

The implementation must include:

- Documented Docker Compose startup of the complete system.
- Persistent storage for every database.
- Automated tests for each business service, covering core functionality, permissions and event handling.
- A repeatable frontend smoke-test procedure.
- A README describing setup, configuration, database initialization, the event catalogue and testing commands.

## 10. Architecture Compliance Criteria

An implementation follows the specified architecture when:

1. The Identity, Jobs and Applications services run as separate deployable services, each with its own PostgreSQL database.
2. No service accesses another service's database, and no tables, schemas or credentials are shared.
3. The frontend reaches the backend only through the gateway, and the gateway contains no business logic.
4. Cross-service data is propagated through events delivered by the broker, and business services do not call each other synchronously to handle a request.
5. Job lifecycle events are published by the Jobs service and consumed by the Applications service.
6. Each business service separates its API, service, data-access and event-handling responsibilities.
7. Business rules and authorization are enforced by the service that owns the data.
8. The required Compose service names are used.

Any violations or justified deviations must be documented for evaluation.

## 11. Implementation Freedom

The coding agent may choose reasonable:

- Message broker, event format and client libraries.
- Gateway implementation.
- Internal file and package names.
- Python libraries compatible with the required stack.
- ORM and database migration tools.
- Class and function structures.
- Testing frameworks and implementation details.
- Frontend component organization and reusable UI components.
- Styling approaches, compatible frontend libraries and design conventions.
- Frontend state management and reusable application logic.

These choices must not violate the SRS or the architecture constraints.

The agent should document important technical decisions and avoid unnecessary infrastructure or additional features.
