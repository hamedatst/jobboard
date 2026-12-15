"""Domain-level exceptions raised by the application service layer."""


class AppError(Exception):
    """Base application exception with a user-safe message."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class ConflictError(AppError):
    """Raised when an operation conflicts with existing persisted state (HTTP 409)."""


class EmailAlreadyExistsError(ConflictError):
    """Raised when attempting to register an already registered email address."""


class DuplicateApplicationError(ConflictError):
    """Raised when a candidate attempts to apply twice to the same job."""


class JobClosedError(ConflictError):
    """Raised when a candidate attempts to apply to a closed job posting."""


class AuthenticationError(AppError):
    """Raised when credentials or access tokens are missing or invalid (HTTP 401)."""


class InvalidCredentialsError(AuthenticationError):
    """Raised when login credentials do not match any active account."""


class InvalidTokenError(AuthenticationError):
    """Raised when a bearer access token is invalid, malformed, or expired."""


class AuthorizationError(AppError):
    """Raised when an authenticated user lacks required permissions (HTTP 403)."""


class InsufficientPermissionsError(AuthorizationError):
    """Raised when role or resource ownership checks fail."""


class NotFoundError(AppError):
    """Raised when a requested resource does not exist (HTTP 404)."""
