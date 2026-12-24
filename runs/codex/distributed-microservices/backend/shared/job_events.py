"""Wire contract shared by the Jobs publisher and Applications consumer."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, PositiveInt

WorkMode = Literal["Remote", "Hybrid", "On-site"]
EmploymentType = Literal["Full-time", "Part-time", "Internship"]
JobStatus = Literal["Published", "Closed"]
EventName = Literal["job.created", "job.updated", "job.closed"]


class Job(BaseModel):
    id: UUID
    employer_id: UUID
    title: str
    company_name: str
    description: str
    location: str
    work_mode: WorkMode
    employment_type: EmploymentType
    status: JobStatus
    created_at: datetime
    updated_at: datetime


class JobEvent(BaseModel):
    event_id: UUID
    name: EventName
    revision: PositiveInt
    job: Job
