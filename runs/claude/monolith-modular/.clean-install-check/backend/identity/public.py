"""Public interface of the identity module.

Other modules and the composition root import only from this file.

* ``Role`` and ``User``: plain data types describing an account (no
  persistence model, no credentials).
* ``CurrentUser``: request dependency (``Annotated`` type) that authenticates
  ``Authorization: Bearer <token>`` and yields the ``User``; it responds with
  HTTP 401 when the token is missing, invalid or expired. Modules use it in
  their API layer and enforce roles and ownership in their own service layer.
* ``OptionalCurrentUser``: like ``CurrentUser`` for endpoints that are also
  public; yields ``None`` without an ``Authorization`` header and responds
  with HTTP 401 if a supplied token is invalid or expired.
* ``UserDirectory``: read access to accounts for other modules, constructed
  with the request's database session: ``get_many(user_ids)``.
* ``router``: HTTP routes, registered by the composition root under ``/api``.
"""

from identity.api import CurrentUser, OptionalCurrentUser, router
from identity.domain import Role, User
from identity.service import UserDirectory

__all__ = ["CurrentUser", "OptionalCurrentUser", "Role", "User", "UserDirectory", "router"]
