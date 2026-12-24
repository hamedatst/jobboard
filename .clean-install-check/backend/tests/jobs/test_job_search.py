"""Public job browsing: search, filters, ordering, pagination and details.

SRS: Public listings and search; API "Search and pagination".
"""

from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.support import JobBoard

JOBS_URL = "/api/jobs"


def search(client: TestClient, query: str = "", **headers: str) -> dict[str, Any]:
    response = client.get(f"{JOBS_URL}?{query}" if query else JOBS_URL, headers=headers)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


def titles(body: dict[str, Any]) -> list[str]:
    return [job["title"] for job in body["items"]]


@pytest.fixture
def catalogue(employer: dict[str, str], job_board: JobBoard) -> dict[str, dict[str, Any]]:
    """Five published jobs (created in this order) and one closed job."""
    jobs = {
        "python": job_board.create(
            employer,
            title="Python Developer",
            company_name="Snake Systems",
            location="Berlin, Germany",
            work_mode="Remote",
            employment_type="Full-time",
        ),
        "designer": job_board.create(
            employer,
            title="Product Designer",
            company_name="Pixel Works",
            location="Munich, Germany",
            work_mode="On-site",
            employment_type="Part-time",
        ),
        "intern": job_board.create(
            employer,
            title="Data Intern",
            company_name="PYTHONIC Analytics",
            location="Remote (EU)",
            work_mode="Remote",
            employment_type="Internship",
        ),
        "manager": job_board.create(
            employer,
            title="Engineering Manager",
            company_name="Acme",
            location="berlin",
            work_mode="Hybrid",
            employment_type="Full-time",
        ),
        "discount": job_board.create(
            employer,
            title="Sales 100% commission_based",
            company_name="Deals Inc",
            location="Hamburg",
            work_mode="Hybrid",
            employment_type="Part-time",
        ),
        "closed": job_board.create(
            employer,
            title="Python Architect (closed)",
            company_name="Snake Systems",
            location="Berlin",
            work_mode="Remote",
            employment_type="Full-time",
        ),
    }
    job_board.close(employer, jobs["closed"]["id"])
    return jobs


# --- Listing and ordering ----------------------------------------------------


def test_lists_only_published_jobs_newest_first_with_pagination_info(
    client: TestClient, catalogue: dict[str, dict[str, Any]]
) -> None:
    body = search(client)

    assert (body["page"], body["page_size"], body["total"]) == (1, 10, 5)
    assert titles(body) == [
        "Sales 100% commission_based",
        "Engineering Manager",
        "Data Intern",
        "Product Designer",
        "Python Developer",
    ]
    assert body["items"][0] == catalogue["discount"]


def test_order_follows_creation_time_not_the_identifier(
    client: TestClient, catalogue: dict[str, dict[str, Any]], engine: Engine
) -> None:
    with engine.begin() as connection:
        connection.execute(
            text("UPDATE jobs SET created_at = '2030-01-01 00:00:00' WHERE id = :id"),
            {"id": catalogue["python"]["id"]},
        )

    assert titles(search(client))[0] == "Python Developer"


def test_closing_a_job_removes_it_from_public_results(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer, title="Short-lived opening")
    assert titles(search(client)) == ["Short-lived opening"]

    job_board.close(employer, job["id"])

    assert search(client) == {"items": [], "page": 1, "page_size": 10, "total": 0}
    assert search(client, "q=short-lived")["total"] == 0


def test_listing_is_public_and_identical_for_all_users(
    client: TestClient,
    catalogue: dict[str, dict[str, Any]],
    employer: dict[str, str],
    candidate: dict[str, str],
) -> None:
    anonymous = search(client)

    assert search(client, **candidate) == anonymous
    assert search(client, **employer) == anonymous  # the owner's closed job is not listed


# --- Search and filters ------------------------------------------------------


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("q=python", ["Data Intern", "Python Developer"]),  # title or company, any case
        ("q=PYTHON", ["Data Intern", "Python Developer"]),
        ("q=pixel", ["Product Designer"]),  # company only
        ("q=  designer  ", ["Product Designer"]),  # surrounding spaces ignored
        ("q=engineer", ["Engineering Manager"]),  # substring
        ("q=100%25", ["Sales 100% commission_based"]),  # % is literal
        ("q=_based", ["Sales 100% commission_based"]),  # _ is literal
        ("q=Sales_100", []),  # an unescaped _ would match the space
        ("q=1%25c", []),  # an unescaped % would match "00% c"
        ("q=architect", []),  # closed jobs are never found
        ("q=no-such-job", []),
    ],
)
def test_text_search_matches_title_or_company_case_insensitively(
    client: TestClient, catalogue: dict[str, dict[str, Any]], query: str, expected: list[str]
) -> None:
    body = search(client, query)

    assert titles(body) == expected
    assert body["total"] == len(expected)


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("location=BERLIN", ["Engineering Manager", "Python Developer"]),
        ("location=germany", ["Product Designer", "Python Developer"]),
        ("work_mode=Remote", ["Data Intern", "Python Developer"]),
        ("work_mode=On-site", ["Product Designer"]),
        ("employment_type=Part-time", ["Sales 100% commission_based", "Product Designer"]),
        ("employment_type=Internship", ["Data Intern"]),
    ],
)
def test_filters_restrict_the_results(
    client: TestClient, catalogue: dict[str, dict[str, Any]], query: str, expected: list[str]
) -> None:
    assert titles(search(client, query)) == expected


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("q=python&location=berlin", ["Python Developer"]),
        ("q=python&work_mode=Remote&employment_type=Internship", ["Data Intern"]),
        ("location=berlin&work_mode=Hybrid&employment_type=Full-time", ["Engineering Manager"]),
        ("q=python&work_mode=On-site", []),
    ],
)
def test_all_supplied_conditions_must_match(
    client: TestClient, catalogue: dict[str, dict[str, Any]], query: str, expected: list[str]
) -> None:
    assert titles(search(client, query)) == expected


def test_empty_parameters_are_ignored(
    client: TestClient, catalogue: dict[str, dict[str, Any]]
) -> None:
    assert search(client, "q=&location=%20&work_mode=&employment_type=")["total"] == 5


@pytest.mark.parametrize(
    "query",
    [
        "work_mode=remote",
        "work_mode=Office",
        "employment_type=full-time",
        "q=" + "x" * 201,
        "location=" + "x" * 201,
    ],
)
def test_invalid_filters_return_422(client: TestClient, query: str) -> None:
    assert client.get(f"{JOBS_URL}?{query}").status_code == 422


# --- Pagination ----------------------------------------------------------------


@pytest.fixture
def twenty_five_jobs(employer: dict[str, str], job_board: JobBoard) -> list[int]:
    """Ids of 25 published jobs, oldest first."""
    return [job_board.create(employer, title=f"Opening {n:02d}")["id"] for n in range(25)]


def test_pages_contain_ten_jobs_by_default_without_gaps_or_duplicates(
    client: TestClient, twenty_five_jobs: list[int]
) -> None:
    pages = [search(client, f"page={page}") for page in (1, 2, 3)]

    assert [len(page["items"]) for page in pages] == [10, 10, 5]
    assert {(page["page"], page["page_size"], page["total"]) for page in pages} == {
        (1, 10, 25),
        (2, 10, 25),
        (3, 10, 25),
    }
    listed = [job["id"] for page in pages for job in page["items"]]
    assert listed == list(reversed(twenty_five_jobs))


def test_page_size_can_be_chosen(client: TestClient, twenty_five_jobs: list[int]) -> None:
    body = search(client, "page=2&page_size=7")

    assert (body["page"], body["page_size"], body["total"], len(body["items"])) == (2, 7, 25, 7)
    assert [job["id"] for job in body["items"]] == list(reversed(twenty_five_jobs))[7:14]
    assert len(search(client, "page_size=100")["items"]) == 25


def test_pagination_applies_to_filtered_results(
    client: TestClient, twenty_five_jobs: list[int]
) -> None:
    body = search(client, "q=opening 1&page=2&page_size=4")

    assert body["total"] == 10  # "Opening 10" ... "Opening 19"
    assert titles(body) == ["Opening 15", "Opening 14", "Opening 13", "Opening 12"]


@pytest.mark.parametrize("page", [4, 1000, 10**20])
def test_pages_after_the_last_one_are_empty(
    client: TestClient, twenty_five_jobs: list[int], page: int
) -> None:
    body = search(client, f"page={page}")

    assert (body["items"], body["page"], body["total"]) == ([], page, 25)


@pytest.mark.parametrize(
    "query",
    [
        "page=0",
        "page=-1",
        "page=abc",
        "page=1.5",
        "page_size=0",
        "page_size=-5",
        "page_size=x",
        "page_size=101",
    ],
)
def test_invalid_pagination_values_return_422(client: TestClient, query: str) -> None:
    response = client.get(f"{JOBS_URL}?{query}")

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][0] == "query"


# --- Job details ----------------------------------------------------------------


def test_anyone_can_open_a_published_job_with_its_full_description(
    client: TestClient, employer: dict[str, str], candidate: dict[str, str], job_board: JobBoard
) -> None:
    description = "Line one of a long description.\n\n" + "Details " * 600
    job = job_board.create(employer, description=description.strip())

    for headers in ({}, candidate, employer):
        response = client.get(f"{JOBS_URL}/{job['id']}", headers=headers)
        assert response.status_code == 200
        assert response.json() == job
    assert job["description"] == description.strip()


def test_closed_jobs_are_visible_only_to_their_employer(
    client: TestClient,
    employer: dict[str, str],
    other_employer: dict[str, str],
    candidate: dict[str, str],
    job_board: JobBoard,
) -> None:
    job = job_board.close(employer, job_board.create(employer)["id"])
    url = f"{JOBS_URL}/{job['id']}"

    owner_view = client.get(url, headers=employer)
    assert (owner_view.status_code, owner_view.json()["status"]) == (200, "Closed")
    for headers in ({}, candidate, other_employer):
        response = client.get(url, headers=headers)
        assert response.status_code == 404
        assert response.json() == {"detail": "The job posting was not found."}


@pytest.mark.parametrize(("job_id", "status"), [("999", 404), ("0", 404), ("abc", 422)])
def test_missing_or_malformed_job_ids(client: TestClient, job_id: str, status: int) -> None:
    assert client.get(f"{JOBS_URL}/{job_id}").status_code == status


def test_an_invalid_token_is_rejected_even_on_public_details(
    client: TestClient, employer: dict[str, str], job_board: JobBoard
) -> None:
    job = job_board.create(employer)

    response = client.get(
        f"{JOBS_URL}/{job['id']}", headers={"Authorization": "Bearer expired-or-forged"}
    )

    assert response.status_code == 401
