#!/usr/bin/env python3
"""Touch layout regression checks. Run with python3 tests/mobile_test.py."""

from playwright.sync_api import expect, sync_playwright
from smoke_test import mk_test, start_server


def fits(page, selector, *, vertically=False):
    box = page.locator(selector).bounding_box()
    assert box, selector
    assert box["x"] >= -1 and box["x"] + box["width"] <= page.viewport_size["width"] + 1, (selector, box)
    if vertically:
        assert box["y"] >= -1 and box["y"] + box["height"] <= page.viewport_size["height"] + 1, (selector, box)


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth === document.documentElement.clientWidth"), page.url


def mobile_checks(page, url, width, height):
    # Render a real table with long content while keeping the layout check independent of Firebase.
    page.route("**/src/firebase-client.js*", lambda route: route.fulfill(
        content_type="text/javascript", body="""export function connectFirebase(_, onAccount) {
          onAccount(null);
          return {stop() {}, listenLeaderboard(duration, update) {
            update([{uid: 'fixture', roundId: 'fixture', displayName: 'LongName'.repeat(10),
              score: 60, accuracy: 99, ts: Date.now(), duration, qpm: 30}], false);
            return () => {};
          }};
        }""",
    ))
    page.clock.install(time="2026-12-07T10:00:00+13:00")
    page.goto(url)
    page.locator("#view-setup").wait_for()
    for selector in [".brand", "[data-nav=setup]", "[data-nav=leaderboard]",
                     "[data-nav=settings]", "[data-nav=stats]", "#add_right_max"]:
        fits(page, selector)
        assert page.locator(selector).bounding_box()["height"] >= 44
    assert page.locator("#add_right_max").evaluate("e => parseFloat(getComputedStyle(e).fontSize)") >= 16
    no_overflow(page)

    page.evaluate("Math.random = () => 0.999999")
    page.select_option("#opt-duration", "30")
    page.locator("#setup-form button[type=submit]").tap()
    answer = page.locator("#game-answer")
    expect(answer).to_be_focused()
    expect(answer).to_have_attribute("inputmode", "numeric")
    # Emulate the room left by an on-screen keyboard.
    page.set_viewport_size({"width": width, "height": 250})
    for selector in [".game-hud", "#game-problem", "#game-answer"]:
        fits(page, selector, vertically=True)
    no_overflow(page)
    page.set_viewport_size({"width": width, "height": height})
    page.clock.run_for(31_000)
    expect(page.locator("#game-over")).to_be_visible()
    for selector in ["#try-again", "#change-settings"]:
        assert page.locator(selector).bounding_box()["height"] >= 44
    page.locator("#try-again").tap()
    expect(answer).to_be_focused()
    page.locator(".brand").tap()
    page.locator("#view-setup").wait_for()

    for name in ["add", "mul", "div"]:
        page.locator(f"input[name={name}]").uncheck()
    page.fill("#add_right_min", "-5")
    page.fill("#add_right_max", "-5")
    page.locator("#setup-form button[type=submit]").tap()
    expect(answer).to_have_attribute("inputmode", "text")
    answer.press_sequentially("-5")
    expect(page.locator("#game-score")).to_have_text("1")
    page.clock.run_for(31_000)

    page.locator("[data-nav=leaderboard]").tap()
    expect(page.locator(".leaderboard-scroll table")).to_be_visible()
    page.get_by_role("button", name="60s").tap()
    expect(page.get_by_role("button", name="60s")).to_have_attribute("aria-pressed", "true")
    fits(page, ".leaderboard-scroll")
    assert page.locator(".leaderboard-scroll").evaluate("""e => {
        e.scrollLeft = e.scrollWidth;
        const cell = e.querySelector('td:last-child').getBoundingClientRect();
        return cell.right <= e.getBoundingClientRect().right + 1;
    }""")
    no_overflow(page)

    timestamp = page.evaluate("Date.now()")
    problems = [{"problem": "7 + 1", "answer": 8, "op": "add", "timeMs": 400,
                 "keystrokes": 2, "errors": 1, "solved": True}]
    rounds = [mk_test(timestamp - 90000, 40), mk_test(timestamp - 60000, 45, problems=problems)]
    page.evaluate("""rounds => {
      const key = 'zetamac-tracker:v1';
      localStorage.setItem(key, JSON.stringify({version: 1, tests: rounds,
        settings: {targets: {120: 42}}}));
    }""", rounds)
    page.locator("[data-nav=stats]").tap()
    page.reload()
    expect(page.locator("#chart-performance svg")).to_be_visible()
    assert page.locator("#chart-performance").evaluate("""chart => {
        if (chart.querySelector('svg').viewBox.baseVal.width !== chart.clientWidth) return false;
        const edge = chart.getBoundingClientRect().right;
        return [...chart.querySelectorAll('.legend-label')].every(e => e.getBoundingClientRect().right <= edge);
    }""")
    fits(page, "#chart-distribution")
    page.wait_for_function("document.querySelector('#chart-heatmap').scrollLeft > 0")
    page.locator(".heat-cell:not(.heat-0)").last.tap()
    expect(page.locator("#chart-tooltip")).to_be_visible()
    fits(page, "#chart-tooltip", vertically=True)
    page.locator("#history-list .row-click td:first-child").first.tap()
    expect(page.locator("#history-list .detail")).to_be_visible()
    expect(page.locator(".chip-problem")).to_have_text("7 + 1")
    fits(page, "#history-list .detail")
    no_overflow(page)

    page.locator("[data-nav=settings]").tap()
    page.locator("#view-settings").wait_for()
    for selector in ["#s-add_right_max", "#c-avg-hex", "#s-metric", "#btn-clear"]:
        fits(page, selector)
    no_overflow(page)
    page.locator("#btn-clear").tap()
    fits(page, "#confirm-modal .modal", vertically=True)
    page.locator("#confirm-cancel").tap()
    page.keyboard.press("?")
    page.set_viewport_size({"width": width, "height": 290})
    fits(page, "#shortcuts-modal .modal", vertically=True)
    page.locator("#shortcuts-close").tap()
    expect(page.locator("#shortcuts-modal")).to_be_hidden()


if __name__ == "__main__":
    port = 8766
    server = start_server(port)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for width, height in [(360, 740), (390, 844), (430, 932), (768, 1024)]:
                page = browser.new_page(viewport={"width": width, "height": height},
                                        is_mobile=True, has_touch=True)
                mobile_checks(page, f"http://127.0.0.1:{port}/", width, height)
                page.close()
                print(f"PASS {width}×{height} setup, game, leaderboard, stats/history, settings and dialogs")
    finally:
        server.terminate()
