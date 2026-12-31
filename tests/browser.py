"""Run against the bundled Physics and Chemistry demos."""
import argparse
import os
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
    page.select_option("#set", label="Physics")
    page.fill("#password", "invalid")
    page.click("#unlock")
    expect(page.locator("#unlockError")).to_be_visible()
    page.click("#demo")
    expect(page.locator("#workspace")).to_be_visible()
    expect(page.locator("#course")).to_have_text("Physics")
    expect(page.locator("html")).to_have_attribute("lang", "en")
    expect(page.locator("#count")).to_have_attribute("placeholder", "3")
    expect(page.locator("#spread")).to_be_checked()
    page.fill("#min", "4")
    page.fill("#max", "2")
    expect(page.locator("#generate")).to_be_disabled()
    page.uncheck("#spread")
    page.click("button[type=reset]")
    expect(page.locator("#spread")).to_be_checked()
    # Six problems share three topics.
    page.fill("#count", "4")
    expect(page.locator("#generate")).to_be_disabled()
    page.fill("#count", "")
    page.fill("#seed", "2026")
    page.click("#generate")
    questions = page.locator(".question")
    headings = page.locator("#problems .topic")
    expect(questions).to_have_count(3)
    titles = ["Cyclist", "Thin lens", "Ballistics", "Equivalent resistance",
              "Discharging a capacitor", "Sun"]
    topics = dict(zip(titles, ["kinematics", "optics", "kinematics", "circuits", "circuits", "optics"]))
    assert {topics[t] for t in headings.all_text_contents()} == set(topics.values())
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

    page.fill("#min", "5")
    page.click("#listAll")
    expect(page.locator("#examTitle")).to_have_text("The set contains 6 problems")
    expect(headings).to_have_text(titles)
    expect(questions).to_have_count(6)
    expect(page.locator(".answer img")).to_have_count(0)
    for button in page.locator(".reveal").all():
        button.click()
    expect(page.locator(".answer:visible")).to_have_count(6)
    expect(page.locator(".answer").nth(4).locator("math").first).to_be_visible()
    expect(page.locator(".answer").nth(5).locator("sup").first).to_be_visible()
    for width in [390, 768, 960, 1280]:
        page.set_viewport_size({"width":width, "height":850})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    diagram = page.locator(".question img")
    diagram.evaluate("img => img.decode()")
    assert diagram.evaluate("img => ['left','right'].includes(getComputedStyle(img).float)")
    solution = page.locator(".answer img")
    solution.evaluate("img => img.decode()")
    assert diagram.evaluate("img => img.style.width") in ("15.5em", "45%")
    assert solution.evaluate("img => img.style.width") == "20rem"
    for width in [320, 1280]:
        page.set_viewport_size({"width":width, "height":850})
        assert solution.evaluate("""img => {
            const a = img.getBoundingClientRect(), b = img.parentElement.getBoundingClientRect();
            return a.width <= b.width && Math.abs(a.left + a.right - b.left - b.right) < 2;
        }""")
    page.emulate_media(media="print")
    expect(solution).to_be_hidden()
    expect(diagram).to_be_visible()
    page.emulate_media(media="screen")
    page.click("#clearResults")
    expect(questions).to_have_count(0)
    expect(page.locator("#empty")).to_be_visible()
    expect(page.locator("#seed")).to_have_value("2026")
    page.click("#relock")
    expect(page.locator("#password")).to_have_value("")

    expect(diagram).to_have_count(0)
    page.select_option("#set", label="Chemistry")
    page.click("#demo")
    expect(page.locator("#course")).to_have_text("Chemistry")
    page.click("#generate")
    expect(questions).to_have_count(3)
    page.click("#listAll")
    expect(headings).to_have_text(["Amount of substance", "Molarity of a solution",
                                   "Ideal gas pressure", "pH of a strong acid", "Electrolysis of copper"])
    page.click("#relock")
    page.select_option("#set", label="Physics")

    # Exercise localization and untitled problems without a second demo file.
    page.evaluate("""() => {
        const open = window.decryptSet;
        window.decryptSet = async (...args) => {
            const data = await open(...args);
            Object.assign(data.config, {language:"et", max_difficulty:2, spread_evenly:false, default_count:1});
            for (const problem of data.problems) delete problem.title;
            return data;
        };
    }""")
    page.click("#demo")
    expect(page.locator("html")).to_have_attribute("lang", "et")
    expect(page.locator("#generate")).to_have_text("Genereeri")
    expect(page.locator("#spread")).not_to_be_checked()
    page.check("#spread")
    page.click("button[type=reset]")
    expect(page.locator("#spread")).not_to_be_checked()
    page.fill("#max", "10")
    expect(page.locator("#generate")).to_be_enabled()
    page.click("#generate")
    expect(page.locator("#examTitle")).to_have_text("Eksam · 1 ülesanne")
    expect(headings).to_have_text([""])
    expect(headings).to_be_hidden()
    page.click(".reveal")
    expect(page.locator(".reveal")).to_have_text("Peida vastus")
    page.click("#relock")
    expect(page.locator("html")).to_have_attribute("lang", "en")
    expect(page.locator("#guideButton")).to_have_text("User guide")
    expect(page.locator("#guideTitle")).to_have_text("Quick guide")
    assert not errors, errors
    print(f"Passed {path.name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("paths", type=Path, nargs="*", default=[Path("web/index.html")])
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        for item in args.paths:
            page = browser.new_page()
            exercise(page, item)
            page.close()
        browser.close()
