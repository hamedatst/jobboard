"""Role-based authorization rules shared by the application use cases."""

from app.db.models import User
from app.domain.enums import UserRole
from app.domain.errors import PermissionDeniedError


def ensure_role(user: User, *allowed_roles: UserRole) -> None:
    """Raise ``PermissionDeniedError`` unless the user has one of ``allowed_roles``.

    For example, only employers may publish jobs and only candidates may apply to them.
    """
    if user.role not in allowed_roles:
        raise PermissionDeniedError
