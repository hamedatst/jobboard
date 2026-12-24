"""Public interface of the jobs module.

Other modules and the composition root import only from this file.

* ``Job``, ``JobStatus``, ``WorkMode``, ``EmploymentType``: plain data types
  describing a job posting (no persistence model).
* ``router``: HTTP routes, registered by the composition root under ``/api``:
  ``GET/POST /jobs``, ``GET/PATCH /jobs/{job_id}``, ``GET /employer/jobs``.

Dependencies: ``identity.public`` (authenticated user and roles).
"""

from jobs.api import router
from jobs.domain import EmploymentType, Job, JobStatus, WorkMode

__all__ = ["EmploymentType", "Job", "JobStatus", "WorkMode", "router"]
