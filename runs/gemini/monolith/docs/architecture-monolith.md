# Architecture Specification — Layered Monolith

- **Project:** JobBoard
- **Architecture version:** 1.0
- **Experiment:** Main experimental study
- **Related specification:** `docs/SRS.md`

## 1. Objective

Implement the JobBoard application using a simple layered monolithic backend architecture.

All functional and non-functional requirements must follow SRS version 1.0 (`docs/SRS.md` in the implementation repository), including UI-01 through UI-13.

The architecture must remain understandable, maintainable, testable, and suitable for a small full-stack application.

## 2. System Components

The application consists of three main components:

- **Frontend:** React with TypeScript.
- **Backend:** One Python application built with FastAPI.
- **Database:** One PostgreSQL database.

Docker Compose must support local startup of the application.

The frontend and database may run as separate containers, but all backend business functionality must be implemented within one deployable backend application.

## 3. Backend Layers

### API Layer

Responsibilities:

- Define HTTP endpoints.
- Validate incoming request structures.
- Handle authentication dependencies.
- Return appropriate HTTP responses and error codes.
- Delegate business operations to the application layer.

HTTP route handlers should not contain substantial business logic or execute database queries directly.

### Application / Service Layer

Responsibilities:

- Implement application use cases.
- Enforce business rules.
- Check role-based permissions and resource ownership.
- Coordinate operations involving users, jobs, and applications.
- Interact with the data access layer.

### Data Access Layer

Responsibilities:

- Manage database access.
- Query and persist application data.
- Provide database operations needed by the service layer.
- Respect transactional and relational integrity.

## 4. Functional Organization

The backend must support these functional areas:

- Authentication and user management.
- Job posting and search.
- Job application submission and review.
- Application health checking.

These areas remain part of the same backend application.

They must not be deployed as independent microservices.

## 5. Data Architecture

Use PostgreSQL to persist users, jobs, and applications.

Implement the entities, relationships, and constraints defined in the SRS, including foreign keys and uniqueness of applications per candidate and job.

Database initialization and schema management must be documented and repeatable.

## 6. Communication

- The frontend communicates with the backend through HTTP APIs.
- API routes and response conventions follow the SRS.
- Backend layers communicate through in-process function or method calls.
- The backend accesses the shared PostgreSQL database.

Message brokers, distributed event systems, and independently deployed backend microservices must not be introduced in this architectural style.

## 7. Authentication and Security

Enforce authentication, roles, and ownership restrictions on the backend.

Passwords must be securely hashed.

Application secrets must be supplied through environment variables.

Logout is performed by clearing the frontend authentication state and token, as specified in the SRS.

## 8. Testing and Execution

The implementation must include:

- Documented Docker Compose startup.
- Persistent database storage.
- Automated backend tests for core functionality and permissions.
- A repeatable frontend smoke-test procedure.
- A README describing setup and execution.

## 9. Architecture Compliance Criteria

An implementation follows the specified architecture when:

1. All backend business functionality runs within one backend application.
2. HTTP route handlers delegate substantial business operations to a distinct service/application layer.
3. Database access is organized in a distinct data access layer.
4. Business rules and authorization checks are enforced by the backend.
5. The frontend communicates with the backend through the documented APIs.
6. The application uses one shared PostgreSQL database.
7. No independently deployed backend microservices or event brokers are introduced.

Any violations or justified deviations must be documented for evaluation.

## 10. Implementation Freedom

The coding agent may choose reasonable:

- Internal file and package names.
- Python libraries compatible with the required stack.
- ORM and database migration tools.
- Class and function structures.
- Testing frameworks and implementation details.
- Frontend component organization and reusable UI components.
- Styling approaches, compatible frontend libraries, and design conventions.
- Frontend state management and reusable application logic.

These choices must not violate the SRS or the architecture constraints.

The agent should document important technical decisions and avoid unnecessary infrastructure or additional features.
