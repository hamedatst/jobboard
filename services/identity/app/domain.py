"""Domain vocabulary shared by the layers of the Identity service."""

from enum import StrEnum


class Role(StrEnum):
    CANDIDATE = "Candidate"
    EMPLOYER = "Employer"
