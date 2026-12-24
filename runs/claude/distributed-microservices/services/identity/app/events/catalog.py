"""Events produced by the Identity service (see the README event catalogue)."""

from app.domain import Role
from app.events.envelope import EventEnvelope

USER_REGISTERED = "user.registered"


def user_registered(*, user_id: int, email: str, role: Role, producer: str) -> EventEnvelope:
    return EventEnvelope.new(
        USER_REGISTERED,
        {"user_id": user_id, "email": email, "role": role.value},
        producer=producer,
    )
