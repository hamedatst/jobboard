from enum import StrEnum

from pydantic import BaseModel, ConfigDict


class Role(StrEnum):
    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"


class User(BaseModel):
    model_config = ConfigDict(frozen=True)
    id: int
    email: str
    role: Role
