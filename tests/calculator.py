"""Run with the bundled Physics demo and Playwright, optionally passing portable HTML paths."""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect


def exercise(page, path):
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.goto(Path(path).resolve().as_uri())
    page.set_default_timeout(4000)
    panel = page.locator("#calculator")
    toggle = page.locator("#calcToggle")
    script = page.locator("#calcScript")
    results = page.locator("#calcResults")
    error = page.locator("#calcError")
    expect(toggle).to_be_hidden()
    page.select_option("#set", label="Physics")
    page.click("#demo")
    toggle.click()
    expect(script).to_be_focused()
    script.fill("a = 2 * pi")
    script.press("Shift+Enter")
    script.press_sequentially("a / 2")
    script.press("Enter")
    expect(results).to_have_value("a = 6.2831853\n3.1415927")
    assert results.evaluate("el => el.readOnly")
    assert script.bounding_box()["height"] == results.bounding_box()["height"]
    script.fill("-2^2\n2**3^2\n2^-3\nsqrt(1e-4)\nlog(8,2)\nsin(pi/2)\na - 2*pi\nc")
    script.press("Enter")
    expect(results).to_have_value("-4\n512\n0.125\n0.01\n3\n1\n0\n2.9979246e+08")
    for bad in ["sqrt(-1)", "1/0", "(3+2", "1 +", "sin(2,3)", "constructor(2)", "2 4"]:
        script.fill(f"b = 3\n{bad}\nlate = 9")
        script.press("Enter")
        expect(results).to_have_value("b = 3")
        expect(error).to_contain_text("Line 2")
    page.click("#calcList")
    listing = results.input_value().splitlines()
    assert "pi = 3.1415927" in listing and "b = 3" in listing and "late = 9" not in listing
    page.click("#calcReset")
    page.click("#calcList")
    assert "b = 3" not in results.input_value()
    toggle.click()
    page.click("#listAll")
    page.click("#calcToggle:has(+ #print)")
    for selector, dx, dy in [("#calcBar", -260, -80), ("#calcGrip", 60, 42)]:
        before = panel.bounding_box()
        box = page.locator(selector).bounding_box()
        x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=6)
        page.mouse.up()
        after = panel.bounding_box()
        a, b = ("x", "y") if dx < 0 else ("width", "height")
        assert after[a] == before[a]+dx and after[b] == before[b]+dy, (before, after)
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    assert page.evaluate("scrollY") > 0 and panel.bounding_box() == after
    page.emulate_media(media="print")
    expect(panel).to_be_hidden()
    page.emulate_media(media="screen")
    page.set_viewport_size({"width":320, "height":460})
    page.wait_for_function("document.querySelector('#calculator').getBoundingClientRect().right <= innerWidth")
    page.click("#calcClose")
    page.click("#clearResults")
    toggle.click()
    expect(script).not_to_have_value("")
    page.evaluate("document.querySelector('#relock').click()")
    expect(panel).to_be_hidden()
    expect(script).to_have_value("")
    assert not errors, errors
    print("Passed", path)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        for path in sys.argv[1:] or ["web/index.html"]:
            exercise(browser.new_page(viewport={"width":1280, "height":850}), path)
        browser.close()
