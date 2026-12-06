"""Optional browser checks against the disposable Compose project."""

import secrets

from playwright.sync_api import expect, sync_playwright


def check_layout(page):
    for width in (320, 375, 768, 1280):
        page.set_viewport_size({"width": width, "height": 800})
        if not page.evaluate("""() => {
            const controls = [...document.querySelectorAll('a, button, input, h1, dd')];
            return document.documentElement.scrollWidth <= innerWidth &&
                controls.every((el, index) => {
                    const box = el.getBoundingClientRect();
                    if (box.left < 0 || box.right > innerWidth || box.width <= 0) return false;
                    if (!el.matches('input') && el.scrollWidth > el.clientWidth + 1) return false;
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
            page.goto(frontend)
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
        browser.close()
    print("Browser accounts, keyboard focus, logout and four layout widths passed")
