"""Exercise M4 against the external runner's disposable Compose project after M3."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime


def check_applications(base, api, sql, password, candidate):
    def call(path, expected=200, body=None, token=None, method=None):
        return api(base, path, expected, body, token, method)

    def login(email):
        return call("auth/login", body={"email": email, "password": password})[
            "access_token"
        ]

    owner = login("employer@example.test")
    other = login("second@example.test")
    second_email = "another-candidate@example.test"
    call(
        "auth/register",
        201,
        {"role": "Candidate", "email": second_email, "password": password},
    )
    second = login(second_email)
    mine = "me/applications"
    retained = call(mine, token=candidate)["items"][0]
    assert retained["job_title"] == "Senior engineer"
    assert call(mine, token=second)["items"] == []
    job = next(
        item
        for item in call("employer/jobs", token=owner)["items"]
        if item["status"] == "Published"
    )
    path = f"jobs/{job['id']}/applications"
    letter = {
        "cover_letter": "I build and maintain public services for local communities."
    }
    body = letter | {"resume_url": "https://example.test/a%20resume"}
    assert call(path, token=owner)["total"] == 0
    for token, expected in [(None, 401), (owner, 403)]:
        call(path, expected, body, token)
        call(mine, expected, token=token)
    for token, expected in [(None, 401), (candidate, 403), (other, 403)]:
        call(path, expected, token=token)
    for endpoint, token in [(mine, candidate), (path, owner)]:
        for query in ["page=0", "page_size=-1", "page=abc"]:
            call(endpoint + "?" + query, 422, token=token)
    for change in [
        {"candidate_id": 1},
        {"job_id": 1},
        {"status": "Reviewed"},
        {"cover_letter": "a" * 19},
        {"cover_letter": "b" * 1001},
        {"resume_url": "/relative"},
        {"resume_url": "javascript:alert(1)"},
    ]:
        call(path, 422, body | change, candidate)
    call("jobs/999999/applications", 404, body, candidate)
    call("jobs/999999/applications", 404, token=owner)

    # Race the same unique key, then retry with a different letter.
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(
            pool.map(lambda _: call(path, (201, 409), body, candidate), range(2))
        )
    assert sum(r.get("detail") == "already_applied" for r in responses) == 1
    entry = next(r for r in responses if "id" in r)
    assert (
        entry["status"] == "Submitted"
        and entry["candidate_id"] == retained["candidate_id"]
    )
    assert entry["job_id"] == job["id"] and entry["resume_url"] == body["resume_url"]
    assert datetime.fromisoformat(entry["created_at"]).tzinfo
    call(path, 409, {"cover_letter": "A different letter for the same job."}, candidate)
    assert call(path, token=owner)["items"] == [
        entry | {"candidate_email": "candidate@example.test"}
    ]
    another = call(path, 201, letter | {"resume_url": None}, second)
    assert another["resume_url"] is None
    assert call(mine + "?candidate_id=" + str(entry["candidate_id"]), token=second)[
        "items"
    ] == [another | {"job_title": job["title"]}]
    for endpoint, token, expected in [
        (mine, candidate, [entry, retained]),
        (path, owner, [another, entry]),
    ]:
        for number in [1, 2, 3]:
            page = call(f"{endpoint}?page_size=1&page={number}", token=token)
            assert (
                page["page"] == number and page["page_size"] == 1 and page["total"] == 2
            )
            assert [item["id"] for item in page["items"]] == [
                item["id"] for item in expected[number - 1 : number]
            ]

    review = f"applications/{entry['id']}/status"
    change = {"status": "Reviewed"}
    for token, expected in [(None, 401), (candidate, 403), (other, 403)]:
        call(review, expected, change, token, "PATCH")
    call("applications/999999/status", 404, change, owner, "PATCH")
    for invalid in [{}, {"status": "Accepted"}, change | letter]:
        call(review, 422, invalid, owner, "PATCH")
    assert call(mine, token=candidate)["items"][0] == entry | {
        "job_title": job["title"]
    }
    call(f"jobs/{job['id']}", 200, {"status": "Closed"}, owner, "PATCH")
    # This candidate has never applied for the older closed posting.
    call(f"jobs/{retained['job_id']}/applications", 409, letter, second)
    assert call(path, 409, letter, candidate)["detail"] == "job_closed"
    assert call(path, token=owner)["total"] == 2
    assert sql("SELECT count(*) FROM applications") == "3"
    for status in ["Reviewed", "Rejected", "Submitted", "Reviewed"]:
        updated = call(review, 200, {"status": status}, owner, "PATCH")
        assert datetime.fromisoformat(updated["updated_at"]) > datetime.fromisoformat(
            entry["updated_at"]
        )
        assert updated == entry | {
            "status": status,
            "updated_at": updated["updated_at"],
        }
        assert call(mine, token=candidate)["items"] == [
            updated | {"job_title": job["title"]},
            retained,
        ]
        assert call(path, token=owner)["items"] == [
            another | {"candidate_email": second_email},
            updated | {"candidate_email": "candidate@example.test"},
        ]
        entry = updated
    print(
        "Application privacy, validation, concurrent duplicates, pagination and post-closure review passed"
    )
