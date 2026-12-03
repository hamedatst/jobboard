# /// script
# requires-python = ">=3.12"
# dependencies = ["playwright==1.56.0"]
# ///
"""Run from the repository with uv run --script tests/evaluate.py."""

import os
from pathlib import Path
import re
import secrets
import subprocess
from uuid import uuid4

from playwright.sync_api import Browser, Page, expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
TITLE = "Platform Engineer"
DESCRIPTION = "Build and maintain deployment tools for our engineering team."
LETTER = "I have maintained deployment tools for six years."
RESUME = "https://example.test/resume"
CANDIDATE = "candidate@example.test"
PASSWORD = secrets.token_urlsafe(16)


class Stack:
    """Only operate on a new project, with its own volume and ephemeral host ports."""

    def __init__(self):
        self.project = f"jobboard-m5-{uuid4().hex[:12]}"
        self.env = dict(os.environ, POSTGRES_PASSWORD=secrets.token_hex(24),
                        POSTGRES_USER="jobboard", POSTGRES_DB="jobboard", FRONTEND_PORT="0", BACKEND_PORT="0")

    def compose(self, *args, capture=False):
        return subprocess.run(
            ["docker", "compose", "--env-file", ".env.example", "-f", "compose.yaml", "-p", self.project, *args],
            cwd=ROOT, env=self.env, check=True, text=True, stdout=subprocess.PIPE if capture else None,
        ).stdout

    def url(self, service="frontend", port=5173):
        return "http://" + self.compose("port", service, str(port), capture=True).strip()


def button(page: Page, name: str):
    page.get_by_role("button", name=name, exact=True).click()


def follow(page: Page, name: str):
    page.get_by_role("link", name=name, exact=True).click()


def check_layout(page: Page):
    """Check a loaded page at desktop and narrow phone widths, then restore it."""
    original = page.viewport_size
    for width in (1280, 320):
        page.set_viewport_size({"width": width, "height": 800})
        actual = page.evaluate("document.documentElement.scrollWidth")
        assert actual <= width, f"{page.url} needs {actual}px at {width}px"
    page.set_viewport_size(original)


def login(page: Page, email: str):
    page.get_by_label("Email address").fill(email.upper())
    page.get_by_label("Password").fill(PASSWORD)
    button(page, "Log in")


def register(page: Page, email: str, role: str, *, from_job=False):
    if from_job:
        follow(page, "Log in to apply")
        page.locator("main").get_by_role("link", name="Create account").click()
    else:
        page.goto("/register")
    page.get_by_label("Email address").fill(email)
    page.get_by_label("Account role").select_option(role)
    password = page.get_by_label("Password")
    password.fill("short")
    button(page, "Create account")
    expect(page.locator("input:invalid")).to_have_count(1)
    password.fill(PASSWORD)
    check_layout(page)
    button(page, "Create account")
    expect(page.get_by_role("status")).to_contain_text("Account created")
    check_layout(page)
    page.get_by_label("Email address").fill(email)
    password.fill("incorrect")
    button(page, "Log in")
    expect(page.get_by_role("alert")).to_have_text("Incorrect email or password.")
    login(page, email)
    if not from_job:
        expect(page.locator("dd")).to_have_text([email, role])
        check_layout(page)


def fill_posting(owner: Page, title: str):
    owner.get_by_label("Title").fill(title)
    owner.get_by_label("Company name").fill("Example Labs")
    owner.get_by_label("Location").fill("Ferrara")
    owner.get_by_label("Work mode").select_option("Hybrid")
    owner.get_by_label("Employment type").select_option("Full-time")
    owner.get_by_label("Description").fill(DESCRIPTION)


def publish(owner: Page) -> str:
    register(owner, "owner@example.test", "Employer")
    follow(owner, "Manage jobs")
    follow(owner, "Create job")
    fill_posting(owner, "Engineer")
    check_layout(owner)
    button(owner, "Publish job")
    expect(owner.locator("article strong")).to_have_text("Published")
    follow(owner, "Edit job")
    owner.get_by_label("Title").fill(TITLE)
    check_layout(owner)
    button(owner, "Save changes")
    link = owner.get_by_role("link", name=TITLE)
    expect(link).to_be_visible()
    check_layout(owner)
    return link.get_attribute("href")


def pagination(peer: Page, guest: Page):
    peer.goto("/employer/jobs")
    expect(peer.locator("main")).to_contain_text("No postings")
    for index in range(11):
        follow(peer, "Create job")
        fill_posting(peer, f"Test engineer {index}")
        button(peer, "Publish job")
        expect(peer.locator("article h2").first).to_have_text(f"Test engineer {index}")

    guest.goto("/jobs")
    guest.get_by_label("Title or company").fill("tEsT enGinEer")
    button(guest, "Search")
    titles = guest.locator("article h2")
    expect(titles).to_have_count(10)
    expect(titles.first).to_have_text("Test engineer 10")
    follow(guest, "Next")
    expect(titles).to_have_text(["Test engineer 0"])
    expect(guest.get_by_label("Title or company")).to_have_value("tEsT enGinEer")
    follow(guest, "Previous")
    expect(titles).to_have_count(10)
    guest.get_by_label("Sort by").select_option("oldest")
    button(guest, "Search")
    expect(titles.first).to_have_text("Test engineer 0")
    check_layout(guest)


def search(page: Page, job: str):
    page.goto("/jobs")
    page.get_by_label("Title or company").fill("eXamPle LABS")
    page.get_by_label("Location").fill("ferRARA")
    page.get_by_label("Work mode").select_option("Hybrid")
    page.get_by_label("Employment type").select_option("Full-time")
    button(page, "Search")
    expect(page.locator("article h2")).to_have_text(TITLE)
    check_layout(page)
    follow(page, TITLE)
    expect(page).to_have_url(job)
    expect(page.locator(".description")).to_have_text(DESCRIPTION)
    check_layout(page)


def tracked(page: Page, status: str):
    page.goto("/me/applications")
    expect(page.locator("article h2")).to_have_text(TITLE)
    expect(page.locator("article time")).to_have_attribute("datetime", re.compile(r"^\d{4}-"))
    expect(page.locator("article strong")).to_have_text(status)
    check_layout(page)


def apply(page: Page, job: str):
    search(page, job)
    register(page, CANDIDATE, "Candidate", from_job=True)
    expect(page).to_have_url(job)
    page.get_by_label("Cover letter").fill("Too short")
    button(page, "Submit application")
    expect(page.locator("textarea:invalid")).to_be_visible()
    page.get_by_label("Cover letter").fill(LETTER)
    page.get_by_label("Résumé URL").fill(RESUME)
    check_layout(page)
    button(page, "Submit application")
    expect(page.get_by_role("status")).to_have_text("Application submitted.")
    follow(page, "My applications")
    expect(page.locator("article strong")).to_have_text("Submitted")
    follow(page, TITLE)
    page.get_by_label("Cover letter").fill(LETTER)
    button(page, "Submit application")
    expect(page.get_by_role("alert")).to_contain_text("already applied")
    page.goto("/employer/jobs/new")
    expect(page.locator("h1")).to_have_text("Employer access required")


def review(owner: Page, status: str):
    follow(owner, "View applicants")
    expect(owner.locator("article h2")).to_have_text(CANDIDATE)
    expect(owner.locator("article .description")).to_have_text(LETTER)
    expect(owner.get_by_role("link", name="Open résumé")).to_have_attribute("href", RESUME)
    check_layout(owner)
    owner.get_by_label("Application status").select_option(status)
    button(owner, "Save status")
    expect(owner.locator("article strong")).to_have_text(status)


def close_job(owner: Page, candidate: Page, other: Page, job: str):
    register(other, "second@example.test", "Candidate")
    follow(other, "My applications")
    expect(other.locator("main")).to_contain_text("No applications")
    other.goto(job)
    other.get_by_label("Cover letter").fill(LETTER)
    follow(owner, "Manage jobs")
    button(owner, "Close job")
    expect(owner.locator("article strong")).to_have_text("Closed")
    button(other, "Submit application")
    expect(other.get_by_role("alert")).to_contain_text("This job is closed")
    review(owner, "Rejected")
    tracked(candidate, "Rejected")
    expect(candidate.locator("article")).to_contain_text("Job closed")
    other.goto("/account")
    button(other, "Log out")
    expect(other).to_have_url("/login")
    assert other.evaluate("sessionStorage.getItem('jobboard.session')") is None
    other.goto("/me/applications")
    expect(other).to_have_url("/login")
    other.goto("/jobs")
    expect(other.locator("main")).to_contain_text("No matching jobs")
    other.goto(job)
    expect(other.get_by_role("alert")).to_have_text("Job not found.")


def outage(stack: Stack, guest: Page, candidate: Page):
    guest.goto("/")
    expect(guest.get_by_role("status")).to_have_text("Operational")
    check_layout(guest)
    stack.compose("stop", "db")
    button(guest, "Check again")
    expect(guest.get_by_role("status")).to_have_text("Unavailable")
    for origin in (stack.url(), stack.url("backend", 8000)):
        health = guest.request.get(origin + "/api/health")
        assert health.status == 503 and health.json() == {"status": "unavailable"}
        jobs = guest.request.get(origin + "/api/jobs")
        assert jobs.status == 503 and "Database unavailable" in jobs.json()["detail"]
        login_response = guest.request.post(origin + "/api/auth/login", data={"email": CANDIDATE, "password": PASSWORD})
        assert login_response.status == 503 and "Database unavailable" in login_response.json()["detail"]
    candidate.reload()
    expect(candidate.get_by_role("alert")).to_contain_text("Database unavailable")
    stack.compose("up", "--wait")
    button(guest, "Check again")
    expect(guest.get_by_role("status")).to_have_text("Operational")
    follow(candidate, "Try again")
    expect(candidate.locator("article strong")).to_have_text("Rejected")


def evaluate(stack: Stack, browser: Browser):
    url = stack.url()
    owner = browser.new_page(base_url=url)
    candidate = browser.new_page(base_url=url, viewport={"width": 375, "height": 812}, is_mobile=True, has_touch=True)
    peer = browser.new_page(base_url=url)
    other = browser.new_page(base_url=url)
    job = publish(owner)
    apply(candidate, job)
    print("Registration, login, posting, search and application passed.", flush=True)
    stack.compose("restart", "backend")
    stack.compose("up", "--wait")
    tracked(candidate, "Submitted")
    review(owner, "Reviewed")
    tracked(candidate, "Reviewed")
    register(peer, "peer@example.test", "Employer")
    peer.goto(f"/employer{job}/edit")
    expect(peer.get_by_role("alert")).to_contain_text("owns this job")
    peer.goto(owner.url)
    expect(peer.get_by_role("alert")).to_contain_text("owns this job")
    close_job(owner, candidate, other, job)
    pagination(peer, other)
    print("Restart, ownership, review, closure, logout, sorting and pagination passed.", flush=True)
    outage(stack, other, candidate)
    stack.compose("down")
    stack.compose("up", "--wait")
    restored = browser.new_page(base_url=stack.url())
    restored.goto("/login")
    login(restored, CANDIDATE)
    expect(restored.locator("dd").first).to_have_text(CANDIDATE)
    tracked(restored, "Rejected")
    expect(restored.locator("article")).to_contain_text("Job closed")
    print("Outage recovery, volume reuse and responsive layout checks passed.", flush=True)


if __name__ == "__main__":
    stack = Stack()
    print("Isolated Compose project", stack.project, flush=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        try:
            stack.compose("up", "--build", "--wait")
            evaluate(stack, browser)
        finally:
            browser.close()
            stack.compose("down", "--volumes", "--rmi", "local")
