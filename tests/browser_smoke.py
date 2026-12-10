"""Optional browser checks against the disposable Compose project."""

import secrets

from playwright.sync_api import expect, sync_playwright

WIDTHS = (320, 375, 768, 1280)


def check_layout(page):
    page.evaluate("document.fonts.ready.then(() => true)")
    problems = page.evaluate("""() => {
        const issues = [];
        if (document.querySelectorAll('main').length !== 1 ||
            document.querySelectorAll('h1').length !== 1) issues.push('landmarks or page title');
        const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
        if (new Set(ids).size !== ids.length) issues.push('duplicate ID');
        for (const el of document.querySelectorAll('input, textarea, select')) {
            if (!el.labels?.length) issues.push('missing label on ' + el.name);
            if (el.getAttribute('aria-invalid') === 'true' && !el.hasAttribute('aria-describedby'))
                issues.push('missing validation message on ' + el.name);
        }
        for (const attr of ['aria-labelledby', 'aria-describedby']) {
            for (const el of document.querySelectorAll('[' + attr + ']')) {
                for (const id of el.getAttribute(attr).trim().split(/\\s+/))
                    if (!document.getElementById(id)) issues.push('missing reference ' + id);
            }
        }
        for (const el of document.querySelectorAll('button, a')) {
            if (!el.innerText.trim() && !el.getAttribute('aria-label')) issues.push('unnamed control');
        }
        return issues;
    }""")
    if problems:
        raise AssertionError(problems)
    for width in WIDTHS:
        page.set_viewport_size({"width": width, "height": 800})
        issue = page.evaluate("""() => {
            if (document.documentElement.scrollWidth > innerWidth) return 'page overflows';
            // The skip button is visually hidden until focused. Test it separately.
            const controls = [...document.querySelectorAll(
              'a, button:not(.skip), input, select, textarea, summary, h1, h2, dd, .badge'
            )];
            for (const [index, el] of controls.entries()) {
                const box = el.getBoundingClientRect();
                const name = el.id || el.tagName + ' ' + el.innerText.slice(0, 40);
                if (box.left < -0.5 || box.right > innerWidth + 0.5 || box.width <= 0)
                    return name + ' is outside the viewport';
                if (!el.matches('input, textarea') && el.scrollWidth > el.clientWidth + 1)
                    return name + ' clips its content';
                for (const other of controls.slice(index + 1)) {
                    if (el.contains(other) || other.contains(el)) continue;
                    const b = other.getBoundingClientRect();
                    if (box.right > b.left && b.right > box.left && box.bottom > b.top && b.bottom > box.top)
                        return name + ' overlaps ' + other.tagName;
                }
            }
        }""")
        if issue:
            raise AssertionError(f"{issue} at {width}px")


def check_guest(page, frontend):
    page.goto(frontend)
    expect(page.get_by_role("link", name="Next", exact=True)).to_be_visible()
    page.keyboard.press("Tab")
    skip = page.get_by_role("button", name="Skip to main content")
    expect(skip).to_be_focused()
    expect(skip).to_be_in_viewport()
    skip.press("Enter")
    expect(page.get_by_role("main")).to_be_focused()
    page.keyboard.press("Tab")
    expect(page.get_by_label("Job title or company")).to_be_focused()
    check_layout(page)
    # Exercise the actual fetch failure and retry controls while retaining the page.
    page.context.set_offline(True)
    try:
        page.get_by_role("button", name="Search", exact=True).click()
        expect(page.get_by_role("alert")).to_contain_text("Couldn’t reach JobBoard")
        check_layout(page)
    finally:
        page.context.set_offline(False)
    page.get_by_role("button", name="Try again").click()
    expect(page.get_by_role("link", name="Next", exact=True)).to_be_visible()
    page.get_by_role("article").first.get_by_role("link").click()
    expect(
        page.get_by_role("link", name="Log in as a candidate to apply")
    ).to_be_visible()
    check_layout(page)


def check_browser(frontend):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        page = browser.new_page()
        page_errors = []
        page.on("pageerror", page_errors.append)
        check_guest(page, frontend)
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
            expect_keyboard_focus(submit)
            submit.press("Enter")
            expect(page.get_by_text(email, exact=True)).to_be_visible()
            expect(page.get_by_text(role, exact=True)).to_be_visible()
            check_layout(page)
            page.reload()
            expect(page.get_by_text(email, exact=True)).to_be_visible()
            if role == "Employer":
                check_employer(page, browser, password)
            else:
                expect(page.get_by_role("link", name="My jobs")).to_have_count(0)
                page.goto(frontend + "/#/employer/jobs")
                expect(
                    page.get_by_role("heading", name="Employer access required")
                ).to_be_visible()
            check_logout(page, frontend, email, password)
            assert not page_errors, [str(error) for error in page_errors]
        page.goto(frontend)
        expect(page.get_by_role("link", name="Next", exact=True)).to_be_visible()
        check_layout(page)
        page.get_by_role("link", name="Next", exact=True).click()
        expect(page.get_by_text("Page 2 of 2")).to_be_visible()
        page.get_by_role("link", name="Previous", exact=True).click()
        expect(page.get_by_text("Page 1 of 2")).to_be_visible()
        browser.close()
    print("Browser account, job, application, keyboard and four-width checks passed")


def expect_login(page, email):
    expect(page.get_by_role("heading", name="Welcome back")).to_be_visible()
    expect(page.get_by_label("Email address")).to_be_editable()
    expect(page.get_by_label("Password")).to_be_editable()
    expect(page.get_by_role("button", name="Log in")).to_be_enabled()
    expect(page.get_by_role("link", name="My account")).to_have_count(0)
    expect(page.get_by_text(email, exact=True)).to_have_count(0)
    expect(page.get_by_role("article")).to_have_count(0)


def check_logout(page, frontend, email, password):
    page.get_by_role("link", name="My account").click()
    expect(page.get_by_text(email, exact=True)).to_be_visible()
    token = page.evaluate(
        "JSON.parse(sessionStorage.getItem('jobboard.session')).token"
    )
    page.get_by_role("button", name="Log out").click()
    if page.evaluate("sessionStorage.getItem('jobboard.session')") is not None:
        raise AssertionError("Logout retained the token")
    # Check the live application before a reload could hide a render failure.
    expect_login(page, email)
    expect(page.get_by_role("status")).to_have_text("You’ve logged out.")
    page.go_back()
    expect_login(page, email)
    # Sign back in without reloading, then go straight to a protected route on logout.
    page.get_by_label("Email address").fill(email)
    page.get_by_label("Password").fill(password)
    page.get_by_role("button", name="Log in").click()
    expect(page.get_by_text(email, exact=True)).to_be_visible()
    page.get_by_role("button", name="Log out").click()
    for path in [
        "account",
        "employer/jobs",
        "employer/jobs/1/applications",
        "me/applications",
    ]:
        page.goto(frontend + "/#/" + path)
        expect_login(page, email)
        page.reload()
        expect_login(page, email)
    # Client logout must leave a separately retained token usable until expiry.
    response = page.request.get(
        frontend + "/api/auth/me", headers={"Authorization": "Bearer " + token}
    )
    assert response.status == 200 and response.json()["email"] == email


def check_action_target(page, control):
    """Probe the visible target, then click its center without locator retries."""
    expect(control).to_be_visible()
    expect(control).to_be_enabled()
    control.scroll_into_view_if_needed()
    box = control.bounding_box()
    assert box and box["height"] >= 44
    for dx, dy in [(0.15, 0.5), (0.85, 0.5), (0.5, 0.15), (0.5, 0.85), (0.5, 0.5)]:
        x = box["x"] + dx * box["width"]
        y = box["y"] + dy * box["height"]
        page.mouse.move(x, y)
        problem = control.evaluate(
            """(el, [x, y]) => {
                const hit = document.elementFromPoint(x, y);
                if (!el.contains(hit)) return 'intercepted by ' + (hit?.outerHTML.slice(0, 100) ?? 'nothing');
                if (!el.matches(':hover') || getComputedStyle(hit).cursor !== 'pointer')
                    return 'missing hover or pointer cursor';
            }""",
            [x, y],
        )
        if problem:
            raise AssertionError(
                f"{control.inner_text()} at {page.viewport_size}, ({x}, {y}): {problem}"
            )
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


def expect_keyboard_focus(control):
    expect(control).to_be_focused()
    expect(control).to_be_in_viewport()
    if not control.evaluate("""el => {
        const style = getComputedStyle(el);
        return el.matches(':focus-visible') && style.outlineStyle !== 'none'
            && parseFloat(style.outlineWidth) >= 2;
    }"""):
        raise AssertionError(f"Missing visible focus on {control.inner_text()}")


def check_employer_actions(page, title, description):
    card = page.get_by_role("article", name=title, exact=True)
    edit = card.get_by_role("button", name="Edit job")
    applicants = card.get_by_role("link", name="View applicants")
    back = page.get_by_role("link", name="Back to my jobs")
    cancel = page.get_by_role("button", name="Cancel")
    # Repeat on a short viewport so the action row must scroll into view.
    sizes = [(width, 800) for width in WIDTHS] + [(1280, 360)]
    for width, height in sizes:
        page.set_viewport_size({"width": width, "height": height})
        check_action_target(page, edit)
        expect(page.get_by_label("Job title")).to_have_value(title)
        expect(page.get_by_label("Work mode")).to_have_value("Remote")
        cancel.click()
        expect(edit).to_be_focused()
        check_action_target(page, applicants)
        expect(page.get_by_text(title, exact=True)).to_be_visible()
        expect(page.get_by_text("No applications yet")).to_be_visible()
        back.click()

        # Traverse the real tab order from the newly opened dashboard.
        expect(card).to_be_visible()
        page.keyboard.press("Tab")
        expect_keyboard_focus(page.get_by_role("button", name="Post a job"))
        page.keyboard.press("Tab")
        expect_keyboard_focus(card.locator("summary"))
        page.keyboard.press("Enter")
        expect(card.get_by_text(description)).to_be_visible()
        page.keyboard.press("Tab")
        expect_keyboard_focus(applicants)
        page.keyboard.press("Tab")
        expect_keyboard_focus(edit)
        page.keyboard.press("Enter")
        expect(page.get_by_label("Job title")).to_have_value(title)
        for label in ("Job title", "Company name", "Location", "Work mode"):
            page.keyboard.press("Tab")
            expect_keyboard_focus(page.get_by_label(label))
        page.get_by_label("Work mode").select_option("Hybrid")
        expect(page.get_by_label("Work mode")).to_have_value("Hybrid")
        cancel.click()
        expect(edit).to_be_focused()
        page.keyboard.press("Shift+Tab")
        expect_keyboard_focus(applicants)
        page.keyboard.press("Enter")
        expect(page.get_by_text(title, exact=True)).to_be_visible()
        back.click()
        expect(card).to_be_visible()


def check_employer(page, browser, password):
    title = "Materials engineer"
    description = "Develop and test sustainable building materials in Ferrara."
    page.get_by_role("link", name="My jobs").click()
    expect(page.get_by_text("You haven’t posted any jobs yet")).to_be_visible()
    check_layout(page)
    page.get_by_role("button", name="Post a job").click()
    page.get_by_role("button", name="Publish job").click()
    expect(page.get_by_label("Job title")).to_be_focused()
    expect(page.get_by_role("alert")).to_have_count(6)
    check_layout(page)
    description_field = page.get_by_label("Job description")
    description_field.fill("a" * 5001)
    expect(description_field).to_have_attribute("aria-invalid", "true")
    expect(page.get_by_text("over limit")).to_be_visible()
    check_layout(page)
    page.get_by_label("Job title").fill(title)
    page.get_by_label("Company name").fill("North Studio")
    page.get_by_label("Location").fill("Ferrara")
    page.get_by_label("Work mode").select_option("Remote")
    page.get_by_label("Employment type").select_option("Full-time")
    description_field.fill(description)
    expect(description_field).to_have_attribute("aria-invalid", "false")
    page.get_by_role("button", name="Publish job").click()
    expect(page.get_by_text("Published", exact=True)).to_be_visible()
    check_layout(page)
    check_employer_actions(page, title, description)
    page.get_by_role("link", name="View applicants").click()
    expect(page.get_by_text("No applications yet")).to_be_visible()
    check_layout(page)
    page.get_by_role("link", name="Back to my jobs").click()
    page.get_by_role("button", name="Edit job").click()
    expect(page.get_by_label("Job title")).to_have_value(title)
    expect(page.get_by_label("Work mode")).to_have_value("Remote")
    check_layout(page)
    page.get_by_label("Job title").fill("Senior " + title)
    page.get_by_role("button", name="Save changes").click()
    expect(page.get_by_role("heading", name="Senior " + title)).to_be_visible()
    page.get_by_role("link", name="Find jobs").click()
    page.get_by_label("Job title or company").fill("NORTH")
    page.get_by_label("Location").fill("rra")
    page.get_by_label("Work mode").select_option("Remote")
    page.get_by_label("Employment type").select_option("Full-time")
    page.get_by_role("button", name="Search").click()
    expect(page.get_by_role("status")).to_contain_text("1 job")
    expect(page.get_by_text("Newest first")).to_be_visible()
    check_layout(page)
    page.get_by_role("link", name="Senior " + title).click()
    expect(page.get_by_text(description)).to_be_visible()
    expect(page.get_by_label("Cover letter")).to_have_count(0)
    check_layout(page)
    candidate = browser.new_page()
    check_submission(candidate, page.url, password, "Senior " + title)
    page.get_by_role("link", name="Back to jobs").click()
    expect(page.get_by_label("Location")).to_have_value("rra")
    page.get_by_role("link", name="My jobs").click()
    page.get_by_role("button", name="Close job").click()
    expect(page.get_by_role("button", name="Confirm closure")).to_be_focused()
    check_layout(page)
    page.get_by_role("button", name="Cancel").click()
    expect(page.get_by_role("button", name="Close job")).to_be_focused()
    page.get_by_role("button", name="Close job").click()
    page.get_by_role("button", name="Confirm closure").click()
    expect(page.get_by_text("Closed", exact=True)).to_be_visible()
    page.get_by_role("link", name="View applicants").click()
    expect(
        page.get_by_role("heading", name="browser-candidate@example.test")
    ).to_be_visible()
    expect(page.get_by_text(COVER_LETTER)).to_be_visible()
    expect(page.get_by_role("link", name="View résumé")).to_have_attribute(
        "href", RESUME
    )
    check_layout(page)
    page.get_by_label("Application status").select_option("Reviewed")
    page.get_by_role("button", name="Save status").click()
    expect(page.get_by_role("status")).to_contain_text("Status updated to Reviewed")
    candidate.reload()
    expect(candidate.get_by_text("Reviewed", exact=True)).to_be_visible()
    expect(candidate.get_by_role("heading", name="Senior " + title)).to_be_visible()
    candidate.close()
    page.get_by_role("link", name="Find jobs").click()
    page.get_by_label("Job title or company").fill("North Studio")
    page.get_by_role("button", name="Search").click()
    expect(page.get_by_role("heading", name="No matching jobs")).to_be_visible()
    check_layout(page)
    page.get_by_role("link", name="Clear filters").click()
    expect(page.get_by_label("Job title or company")).to_have_value("")


COVER_LETTER = "My experience includes designing energy-efficient materials."
RESUME = "https://example.test/resume.pdf"


def check_submission(page, detail, password, title):
    page.goto(detail)
    page.get_by_role("link", name="Log in as a candidate to apply").click()
    page.get_by_role("link", name="Create an account", exact=True).click()
    page.get_by_role("main").get_by_role("link", name="Log in", exact=True).click()
    page.get_by_label("Email address").fill("browser-candidate@example.test")
    page.get_by_label("Password").fill(password)
    page.get_by_role("button", name="Log in").click()
    expect(page.get_by_role("heading", name=title)).to_be_visible()
    page.get_by_role("link", name="Back to jobs").click()
    expect(page.get_by_label("Job title or company")).to_have_value("NORTH")
    expect(page.get_by_label("Location")).to_have_value("rra")
    expect(page.get_by_label("Work mode")).to_have_value("Remote")
    expect(page.get_by_label("Employment type")).to_have_value("Full-time")
    page.get_by_role("link", name="My applications", exact=True).click()
    expect(page.get_by_text("You haven’t applied for any jobs yet")).to_be_visible()
    check_layout(page)
    page.goto(detail)
    letter = page.get_by_label("Cover letter")
    resume = page.get_by_label("Résumé URL")
    submit = page.get_by_role("button", name="Submit application")
    letter.fill("Short")
    resume.fill("ftp://example.test")
    submit.click()
    expect(letter).to_be_focused()
    expect(page.get_by_role("alert")).to_have_count(2)
    check_layout(page)
    letter.fill("  " + "é" * 999 + "🌍  ")
    expect(page.get_by_text("1000 / 1000")).to_be_visible()
    expect(letter).to_have_attribute("aria-invalid", "false")
    letter.fill(COVER_LETTER)
    resume.fill(RESUME)
    resume.press("Tab")
    expect(submit).to_be_focused()
    submit.press("Enter")
    expect(page.get_by_role("status")).to_contain_text("Application submitted")
    check_layout(page)
    page.reload()
    letter.fill(COVER_LETTER)
    submit.click()
    expect(page.get_by_role("status")).to_contain_text("already applied")
    check_layout(page)
    page.get_by_role("link", name="View my applications").click()
    expect(page.get_by_role("heading", name=title)).to_be_visible()
    expect(page.get_by_text("Submitted", exact=True)).to_be_visible()
    expect(page.locator("time")).to_contain_text("Applied on")
    expect(page.get_by_label("Application status")).to_have_count(0)
    check_layout(page)
