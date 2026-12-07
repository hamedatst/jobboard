"""Optional browser checks against the disposable Compose project."""

import secrets

from playwright.sync_api import expect, sync_playwright


def check_layout(page):
    for width in (320, 375, 768, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        if not page.evaluate("""() => {
            const controls = [...document.querySelectorAll('a, button, input, select, textarea, summary, h1, dd')];
            return document.documentElement.scrollWidth <= innerWidth &&
                controls.every((el, index) => {
                    const box = el.getBoundingClientRect();
                    if (box.left < 0 || box.right > innerWidth || box.width <= 0) return false;
                    if (!el.matches('input, textarea') && el.scrollWidth > el.clientWidth + 1) return false;
                    return controls.slice(index + 1).every(other => {
                        const b = other.getBoundingClientRect();
                        return box.right <= b.left || b.right <= box.left ||
                            box.bottom <= b.top || b.bottom <= box.top;
                    });
                });
        }"""):
            raise AssertionError(f"Overflow or inaccessible control at {width}px")


def check_browser(frontend):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        page = browser.new_page()
        password = secrets.token_urlsafe(16)
        for role in ("Candidate", "Employer"):
            email = f"browser-{role.lower()}@example.test"
            page.goto(frontend + "/#/status")
            expect(
                page.get_by_role("heading", name="All systems ready")
            ).to_be_visible()
            check_layout(page)
            page.get_by_role("link", name="Create account").click()
            page.get_by_role("radio", name=role).check()
            check_layout(page)
            page.get_by_label("Email address").fill(email)
            page.get_by_label("Password").fill("short")
            page.get_by_role("button", name="Create account").click()
            expect(page.get_by_role("alert")).to_contain_text("at least 8")
            expect(page.get_by_label("Password")).to_be_focused()
            page.get_by_label("Password").fill(password)
            page.get_by_role("button", name="Create account").click()
            expect(page.get_by_role("status")).to_contain_text("Account created")
            expect(page.get_by_label("Email address")).to_have_value(email)
            check_layout(page)
            page.get_by_label("Password").fill("wrong")
            page.get_by_label("Password").press("Enter")
            expect(page.get_by_role("alert")).to_contain_text("incorrect")
            page.get_by_label("Password").fill(password)
            page.keyboard.press("Tab")
            submit = page.get_by_role("button", name="Log in")
            expect(submit).to_be_focused()
            if not submit.evaluate(
                "el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'"
            ):
                raise AssertionError("Missing visible keyboard focus")
            submit.press("Enter")
            expect(page.get_by_text(email, exact=True)).to_be_visible()
            expect(page.get_by_text(role, exact=True)).to_be_visible()
            check_layout(page)
            page.reload()
            expect(page.get_by_text(email, exact=True)).to_be_visible()
            if role == "Employer":
                check_employer(page)
            else:
                expect(page.get_by_role("link", name="My jobs")).to_have_count(0)
                page.goto(frontend + "/#/employer/jobs")
                expect(
                    page.get_by_role("heading", name="Employer access required")
                ).to_be_visible()
            page.get_by_role("link", name="My account").click()
            page.get_by_role("button", name="Log out").click()
            expect(page.get_by_role("status")).to_contain_text("logged out")
            if page.evaluate("sessionStorage.getItem('jobboard.session')") is not None:
                raise AssertionError("Logout retained the token")
            page.go_back()
            expect(page.get_by_role("button", name="Log in")).to_be_visible()
            expect(page.get_by_text(email, exact=True)).to_have_count(0)
            page.goto(frontend + "/#/account")
            page.reload()
            expect(page.get_by_role("button", name="Log in")).to_be_visible()
        page.goto(frontend)
        expect(page.get_by_role("link", name="Next", exact=True)).to_be_visible()
        check_layout(page)
        page.get_by_role("link", name="Next", exact=True).click()
        expect(page.get_by_text("Page 2 of 2")).to_be_visible()
        page.get_by_role("link", name="Previous", exact=True).click()
        expect(page.get_by_text("Page 1 of 2")).to_be_visible()
        browser.close()
    print("Browser account, job, keyboard and four-width checks passed")


def check_employer(page):
    title = "Materials engineer"
    description = "Develop and test sustainable building materials in Ferrara."
    page.get_by_role("link", name="My jobs").click()
    page.get_by_role("button", name="Post a job").click()
    page.get_by_role("button", name="Publish job").click()
    expect(page.get_by_label("Job title")).to_be_focused()
    expect(page.get_by_role("alert")).to_have_count(6)
    check_layout(page)
    page.get_by_label("Job title").fill(title)
    page.get_by_label("Company name").fill("North Studio")
    page.get_by_label("Location").fill("Ferrara")
    page.get_by_label("Work mode").select_option("Remote")
    page.get_by_label("Employment type").select_option("Full-time")
    page.get_by_label("Job description").fill(description)
    page.get_by_role("button", name="Publish job").click()
    expect(page.get_by_text("Published", exact=True)).to_be_visible()
    check_layout(page)
    page.get_by_role("button", name="Edit job").click()
    page.get_by_label("Job title").fill("Senior " + title)
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_role("heading", name="Senior " + title)).to_be_visible()
    page.get_by_role("link", name="Find jobs").click()
    page.get_by_label("Job title or company").fill("NORTH")
    page.get_by_label("Location").fill("rra")
    page.get_by_label("Work mode").select_option("Remote")
    page.get_by_label("Employment type").select_option("Full-time")
    page.get_by_role("button", name="Search").click()
    expect(page.get_by_text("1 job · Newest first")).to_be_visible()
    check_layout(page)
    page.get_by_role("link", name="Senior " + title).click()
    expect(page.get_by_text(description)).to_be_visible()
    check_layout(page)
    page.get_by_role("link", name="Back to jobs").click()
    expect(page.get_by_label("Location")).to_have_value("rra")
    page.get_by_role("link", name="My jobs").click()
    page.get_by_role("button", name="Close job").click()
    page.get_by_role("button", name="Cancel").click()
    page.get_by_role("button", name="Close job").click()
    page.get_by_role("button", name="Confirm closure").click()
    expect(page.get_by_text("Closed", exact=True)).to_be_visible()
    page.get_by_role("link", name="Find jobs").click()
    page.get_by_label("Job title or company").fill("North Studio")
    page.get_by_role("button", name="Search").click()
    expect(page.get_by_role("heading", name="No matching jobs")).to_be_visible()
