"""Business-rule violations raised by the service layer.

They carry no HTTP details; the API layer translates them into status codes and safe,
user-facing messages (see ``app.api.errors``).
"""


class DomainError(Exception):
    """Base class for expected failures of an application use case."""


class EmailAlreadyRegisteredError(DomainError):
    """An account with the same email address (ignoring case) already exists."""


class InvalidCredentialsError(DomainError):
    """The email address and password do not identify an account."""


class AuthenticationRequiredError(DomainError):
    """The request carries no access token, or the token is invalid or expired."""


class PermissionDeniedError(DomainError):
    """The authenticated user's role or ownership does not allow the operation."""


class JobNotFoundError(DomainError):
    """The job does not exist, or it is closed and the requester does not own it."""


class JobClosedError(DomainError):
    """The job is closed and does not accept applications."""


class ApplicationAlreadyExistsError(DomainError):
    """The candidate has already applied for this job."""


class ApplicationNotFoundError(DomainError):
    """No application exists with the requested id."""
