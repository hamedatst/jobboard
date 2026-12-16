from datetime import datetime
from typing import Literal

from pydantic import BaseModel

Role = Literal["Candidate", "Employer"]


class User(BaseModel):
    id: int
    email: str
    role: Role
    created_at: datetime


class AccessToken(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: datetime
