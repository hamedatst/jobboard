"""Exercise the jobs API on the disposable Compose database after M1 and M2."""


def check_jobs(base, api, sql, password, candidate):
    def call(path, expected=200, body=None, token=None, method=None):
        return api(base, path, expected, body, token, method)

    def login(email):
        return call("auth/login", body={"email": email, "password": password})[
            "access_token"
        ]

    owner = login("employer@example.test")
    call(
        "auth/register",
        201,
        {"role": "Employer", "email": "second@example.test", "password": password},
    )
    other = login("second@example.test")
    fields = {
        "title": "Engineering lead",
        "company_name": "Studio 100%_Lab",
        "location": "Ferrara",
        "description": "Lead a team building local services for residents.",
        "work_mode": "Remote",
        "employment_type": "Full-time",
    }
    original = call("employer/jobs", token=owner)["items"][0]
    original_path = f"jobs/{original['id']}"
    for token, expected in [(None, 401), (candidate, 403)]:
        call("jobs", expected, fields, token)
        call("employer/jobs", expected, token=token)
        call(original_path, expected, {"status": "Closed"}, token, "PATCH")

    for change in [
        {"employer_id": 1},
        {"status": "Closed"},
        {"title": " x "},
        {"location": " "},
        {"company_name": "A"},
        {"description": "x" * 29},
        {"work_mode": "Office"},
        {"employment_type": "Contract"},
    ]:
        call("jobs", 422, fields | change, owner)
    for query in ["page=0", "page_size=-1", "page=abc", "work_mode=Office"]:
        call("jobs?" + query, 422)
    call(original_path, 403, {"title": "Hijacked"}, other, "PATCH")
    call(original_path, 403, {"status": "Closed"}, other, "PATCH")
    call(original_path, 422, {"employer_id": 5}, owner, "PATCH")
    call(original_path, 422, {"title": None}, owner, "PATCH")
    call("jobs/999999", 404, {"status": "Closed"}, owner, "PATCH")
    assert call(original_path) == original
    updated = call(original_path, 200, {"title": "Senior engineer"}, owner, "PATCH")
    assert (
        updated["title"] == "Senior engineer"
        and updated["created_at"] == original["created_at"]
    )
    assert updated["updated_at"] > original["updated_at"]
    closed = call(original_path, 200, {"status": "Closed"}, owner, "PATCH")
    assert closed["status"] == "Closed" and call("jobs")["total"] == 0
    call(original_path, 404)
    assert call("employer/jobs", token=owner)["items"] == [closed]
    assert call("employer/jobs", token=other)["total"] == 0
    assert (
        sql("""SELECT j.title, j.status, c.email, a.status
            FROM applications a JOIN jobs j ON j.id = a.job_id
            JOIN users c ON c.id = a.candidate_id""")
        == "Senior engineer|Closed|candidate@example.test|Reviewed"
    )

    created = []
    for number in range(12):
        body = fields | {"title": f"Engineering lead {number}"}
        job = call("jobs", 201, body, other)
        assert (
            job["status"] == "Published"
            and job["employer_id"] != original["employer_id"]
        )
        assert call(f"jobs/{job['id']}") == job
        created.append(job["id"])
    variant = fields | {"company_name": "Studio 100x_Lab", "work_mode": "Hybrid"}
    newest = call("jobs", 201, variant, owner)
    assert call("jobs")["items"][0] == newest
    # Force a timestamp tie across both pages and verify the ID tie breaker.
    sql("UPDATE jobs SET created_at = now() WHERE status = 'Published'")
    first = call("jobs")
    second = call("jobs?page=2")
    assert first["page"] == 1 and first["page_size"] == 10 and first["total"] == 13
    assert len(first["items"]) == 10 and len(second["items"]) == 3
    assert [j["id"] for j in first["items"] + second["items"]] == [
        newest["id"],
        *reversed(created),
    ]
    assert call("jobs?page=5") == {"page": 5, "page_size": 10, "total": 13, "items": []}
    assert (
        call("jobs?q=GINeer&location=rrA&work_mode=Remote&employment_type=Full-time")[
            "total"
        ]
        == 12
    )
    assert (
        call("jobs?q=stUDio&work_mode=Remote&employment_type=Part-time")["total"] == 0
    )
    assert call("jobs?q=100%25_&page_size=20")["total"] == 12
    assert call("jobs?location=Rome")["total"] == 0
    assert call("employer/jobs?page=2&page_size=5", token=other)["total"] == 12
    assert {j["id"] for j in call("employer/jobs", token=owner)["items"]} == {
        original["id"],
        newest["id"],
    }
    print(
        "Job validation, ownership, retention, search, ordering and pagination passed"
    )
