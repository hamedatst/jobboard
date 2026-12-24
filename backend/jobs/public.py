"""Public interface of the jobs module.

Other modules and the composition root import only from this file.

* ``Job``, ``JobStatus``, ``WorkMode``, ``EmploymentType``: plain data types
  describing a job posting (no persistence model).
* ``JobDirectory``: read access to jobs for other modules, constructed with the
  request's database session: ``get(job_id)`` (raises ``JobNotFoundError``)
  and ``get_many(job_ids)``. Jobs are returned whatever their status.
* ``JobNotFoundError``: the error (HTTP 404) raised for a missing job.
* ``router``: HTTP routes, registered by the composition root under ``/api``:
  ``GET/POST /jobs``, ``GET/PATCH /jobs/{job_id}``, ``GET /employer/jobs``.

Dependencies: ``identity.public`` (authenticated user and roles).
"""

from jobs.api import router
from jobs.domain import EmploymentType, Job, JobNotFoundError, JobStatus, WorkMode
from jobs.service import JobDirectory

__all__ = [
    "EmploymentType",
    "Job",
    "JobDirectory",
    "JobNotFoundError",
    "JobStatus",
    "WorkMode",
    "router",
]
