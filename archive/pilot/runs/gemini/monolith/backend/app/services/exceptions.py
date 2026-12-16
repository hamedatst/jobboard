"""Application service-layer domain exceptions."""


class DuplicateEmailError(Exception):
    """Raised when attempting to register with an email already in use."""


class InvalidCredentialsError(Exception):
    """Raised when email or password verification fails during login."""


class AuthenticationError(Exception):
    """Raised when a bearer token is missing, invalid, or expired."""


class AuthorizationError(Exception):
    """Raised when an authenticated user lacks permission for an action."""


class ResourceNotFoundError(Exception):
    """Raised when a requested domain entity does not exist."""


class DuplicateApplicationError(Exception):
    """Raised when a candidate attempts to apply twice to the same job."""


class JobClosedError(Exception):
    """Raised when attempting to apply to a closed job posting."""
