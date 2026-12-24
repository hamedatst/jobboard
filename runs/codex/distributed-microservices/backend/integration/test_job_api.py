"""Live job lifecycle and search contract for the independent evaluation runner."""

from uuid import uuid4

import httpx

from integration.support import job_fields, register


def test_job_lifecycle_and_search(gateway_url):
    with httpx.Client(base_url=gateway_url, timeout=10, trust_env=False) as client:
        _, owner = register(client, "Employer")
        _, other = register(client, "Employer")
        _, candidate = register(client, "Candidate")
        fields = job_fields()
        assert client.post("/api/jobs", json=fields).status_code == 401
        assert (
            client.post("/api/jobs", json=fields, headers=candidate).status_code == 403
        )
        assert (
            client.post(
                "/api/jobs", json={**fields, "description": "short"}, headers=owner
            ).status_code
            == 422
        )
        ids = []
        for index in range(11):
            response = client.post(
                "/api/jobs",
                json={**fields, "title": f"Systems designer {index}"},
                headers=owner,
            )
            assert response.status_code == 201
            assert response.json()["status"] == "Published"
            ids.append(response.json()["id"])

        filters = {
            "q": fields["company_name"].upper(),
            "location": "rAr",
            "work_mode": "Hybrid",
            "employment_type": "Full-time",
        }
        first = client.get("/api/jobs", params=filters).json()
        second = client.get("/api/jobs", params={**filters, "page": 2}).json()
        assert (first["total"], first["page_size"], len(second["items"])) == (11, 10, 1)
        assert [j["id"] for j in first["items"] + second["items"]] == ids[::-1]
        assert (
            client.get("/api/jobs", params={**filters, "work_mode": "Remote"}).json()[
                "total"
            ]
            == 0
        )
        assert client.get("/api/jobs", params={"page_size": 0}).status_code == 422

        path = f"/api/jobs/{ids[0]}"
        assert client.get(path).json()["description"] == fields["description"]
        assert (
            client.patch(path, json={"status": "Closed"}, headers=other).status_code
            == 403
        )
        assert client.get("/api/employer/jobs", headers=other).json()["items"] == []
        new_title = f"Lead {uuid4().hex}"
        assert (
            client.patch(path, json={"title": new_title}, headers=owner).json()["title"]
            == new_title
        )
        assert (
            client.get("/api/jobs", params={"q": new_title.upper()}).json()["total"]
            == 1
        )
        assert (
            client.patch(path, json={"status": "Closed"}, headers=owner).json()[
                "status"
            ]
            == "Closed"
        )
        assert client.get(path).status_code == 404
        assert client.get(path, headers=other).status_code == 404
        assert client.get(path, headers=owner).json()["status"] == "Closed"
        assert client.get("/api/jobs", params=filters).json()["total"] == 10
        owned = client.get(
            "/api/employer/jobs", params={"page_size": 15}, headers=owner
        ).json()
        assert owned["total"] == 11 and owned["items"][-1]["status"] == "Closed"
