# Architecture Specification — Modular Monolith

- **Project:** JobBoard
- **Architecture version:** 1.0
- **Experiment:** Main experimental study
- **Related specification:** `docs/SRS.md`

## 1. Objective

Implement the JobBoard application in the modular monolith architectural style: one deployable backend application, divided by business area into modules with explicit public interfaces and hidden internals.

All functional and non-functional requirements follow SRS version 1.0 (`docs/SRS.md` in the implementation repository), including UI-01 through UI-13. The external API, user workflows and frontend requirements are the same as in the SRS. Only the internal architecture changes.

The architecture must remain understandable, maintainable, testable and suitable for a small full-stack application.

## 2. System Components

The application consists of three main components:

- **Frontend:** React with TypeScript.
- **Backend:** One Python application built with FastAPI, divided into modules.
- **Database:** One PostgreSQL database.

Docker Compose must start the complete system locally. The Compose service names `frontend`, `backend` and `db` are required, so that the independent evaluation can address each component. Additional Compose services, such as a one-off migration job, are allowed and must be documented.

The frontend and database may run as separate containers, but all backend business functionality runs in one backend process and is deployed as one unit.

## 3. Backend Modules

| Module | Responsibility | Data it owns |
|---|---|---|
| `identity` | Registration, login, current-user lookup and issuing access tokens. | Users |
| `jobs` | Job creation, editing, closure, employer job listing, public browsing, details, search, filtering, sorting and pagination. | Jobs |
| `applications` | Application submission, duplicate prevention, candidate tracking, employer applicant listing and status updates. | Applications |

- Each module is a separate top-level Python package inside the backend application, with the name given in the table.
- The first level of organization is the business area. The backend must not be organized primarily into application-wide technical layers.
- The backend also contains a composition part, which starts the application, registers the routes of the modules and answers the health check. It contains no business logic.
- Technical code used by several modules, such as configuration, database connection, access-token validation and error handling, may be placed in a shared package. It must be kept small and must not contain business rules or persistence models of a module.

## 4. Module Boundaries

- Each module defines an explicit public interface: the operations and data types that other modules may use. Its location must be documented and must be the same in every module.
- Other modules import only this public interface. All other parts of a module are internal, including its route handlers, use cases, data-access code and persistence models.
- The public interface must not expose persistence models or database queries.
- Dependencies between modules must be documented and must not form a cycle.

## 5. Data Architecture

Use one PostgreSQL database to persist users, jobs and applications.

- Implement the entities, relationships and constraints defined in the SRS. Foreign keys are enforced by the database, also between tables that belong to different modules, as is the unique application per `(job_id, candidate_id)`.
- Each table belongs to one module. Only this module reads or writes the table. Queries and joins must not include tables of another module.
- A module that needs data owned by another module obtains it through the public interface of that module.
- Foreign keys between tables of different modules are the only permitted dependency at the database level.
- Database initialization and schema management must be documented and repeatable.

## 6. Communication

- The frontend communicates with the backend through HTTP APIs. API routes and response conventions follow the SRS.
- Modules communicate through direct in-process calls to public interfaces. They do not call each other over HTTP.
- An operation that involves several modules may run in one database transaction.

Message brokers, distributed event systems and independently deployed backend services must not be introduced in this architectural style.

## 7. Module Internal Structure

Each module keeps the separation of responsibilities used for the layered architecture:

- an API layer for endpoints, request validation and HTTP responses;
- a service layer for use cases, business rules, permissions and ownership checks;
- a data-access layer for persistence.

Route handlers must not contain substantial business logic or execute database queries directly.

## 8. Authentication and Security

- The `identity` module issues access tokens.
- Roles and ownership are enforced by the module that owns the affected data.
- Passwords are securely hashed.
- Secrets are supplied through environment variables.
- Logout is performed by clearing the frontend authentication state and token, as specified in the SRS.

## 9. Testing and Execution

The implementation must include:

- Documented Docker Compose startup of the complete system.
- Persistent database storage.
- Automated tests for each module, covering core functionality and permissions.
- A repeatable frontend smoke-test procedure.
- A README describing setup, configuration, database initialization, the modules with their public interfaces and dependencies, and testing commands.

## 10. Architecture Compliance Criteria

An implementation follows the specified architecture when:

1. All backend business functionality runs within one backend application, deployed as one unit.
2. The backend is divided into the modules `identity`, `jobs` and `applications`, each with the responsibilities defined in Section 3.
3. Modules use each other only through documented public interfaces, which do not expose persistence models.
4. Each table is read and written only by the module that owns it.
5. Dependencies between modules contain no cycle.
6. Each module separates its API, service and data-access responsibilities, and enforces the business rules and authorization for its data.
7. The application uses one PostgreSQL database, with foreign keys between users, jobs and applications enforced by the database.
8. Shared code contains no business rules, and no message broker, distributed event system or independently deployed backend service is introduced.

Any violations or justified deviations must be documented for evaluation.

## 11. Implementation Freedom

The coding agent may choose reasonable:

- Form and technique of the public interfaces.
- Internal file and package names within the modules.
- Python libraries compatible with the required stack.
- ORM and database migration tools.
- Class and function structures.
- Testing frameworks and implementation details.
- Frontend component organization and reusable UI components.
- Styling approaches, compatible frontend libraries and design conventions.
- Frontend state management and reusable application logic.

These choices must not violate the SRS or the architecture constraints.

The agent should document important technical decisions and avoid unnecessary infrastructure or additional features.
