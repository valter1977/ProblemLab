"""Optional smoke test using an installed Playwright Chromium browser."""
import argparse
from pathlib import Path
from playwright.sync_api import sync_playwright, expect


def exercise(page, path):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(path.resolve().as_uri())
    page.evaluate("document.fonts.ready")
    for width in [320, 390, 768, 940, 1280, 1440]:
        page.set_viewport_size({"width":width, "height":850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.click("#guideButton")
    expect(page.locator("dialog")).to_be_visible()
    page.click("#closeGuide")
    page.fill("#password","invalid")
    page.click("#unlock")
    expect(page.locator("#unlockError")).to_be_visible()
    for name, count in [("General Physics",8), ("General Chemistry",7)]:
        page.select_option("#set",label=name)
        page.click("#demo")
        page.click("#unlock")
        expect(page.locator("#workspace")).to_be_visible()
        expect(page.locator("#course")).to_have_text(name)
        page.fill("#min","4")
        page.fill("#max","2")
        expect(page.locator("#generate")).to_be_disabled()
        page.click("button[type=reset]")
        page.fill("#count",str(count + 1))
        expect(page.locator("#generate")).to_be_disabled()
        page.fill("#count",str(count))
        page.fill("#seed","2026")
        page.click("#generate")
        questions = page.locator(".question")
        expect(questions).to_have_count(count)
        # The bundled examples have no titles. Never fall back to their topics.
        expect(page.locator(".problem .topic:visible")).to_have_count(0)
        assert not any(page.locator(".problem .topic").all_text_contents())
        initial = questions.all_text_contents()
        page.click("#generate")
        assert questions.all_text_contents() == initial
        page.locator(".reveal").first.click()
        expect(page.locator(".answer").first).to_be_visible()
        page.emulate_media(media="print")
        expect(page.locator(".answer").first).to_be_hidden()
        page.emulate_media(media="screen")
        page.locator(".reveal").first.click()
        expect(page.locator(".answer").first).to_be_hidden()
        for button in page.locator(".reveal").all():
            button.click()
        assert page.locator("math").count()
        if count == 8:
            assert page.locator("mfrac").count()
            assert any("photodiode" in q for q in initial)
        else:
            assert page.locator("sub").count()
        for width in [390, 768, 960, 1280]:
            page.set_viewport_size({"width":width, "height":850})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.click("#relock")
        expect(page.locator("#problems li")).to_have_count(0)
        expect(page.locator("#password")).to_have_value("")
    assert not errors, errors
    print(f"Passed {path.name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paths", type=Path, nargs="*", default=[Path("web/index.html")])
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for item in args.paths:
            page = browser.new_page()
            exercise(page, item)
            page.close()
        browser.close()
