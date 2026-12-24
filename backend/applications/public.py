"""Public interface of the applications module.

Other modules and the composition root import only from this file.

* ``ApplicationStatus``: the statuses of an application (plain enumeration).
* ``router``: HTTP routes, registered by the composition root under ``/api``:
  ``POST/GET /jobs/{job_id}/applications``, ``GET /me/applications``,
  ``PATCH /applications/{application_id}/status``.

Dependencies: ``identity.public`` (authenticated user, roles and account
lookup) and ``jobs.public`` (job lookup). No module depends on this one.
"""

from applications.api import router
from applications.domain import ApplicationStatus

__all__ = ["ApplicationStatus", "router"]
