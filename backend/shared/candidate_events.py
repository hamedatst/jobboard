from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class CandidateRegistered(BaseModel):
    name: Literal["candidate.registered"]
    candidate_id: UUID
    email: str
