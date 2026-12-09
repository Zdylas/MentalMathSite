#!/usr/bin/env python3
"""
Smoke + fidelity test for the zetamac tracker.

Checks
  1. the start screen reproduces zetamac's defaults and labels
  2. problem generation matches zetamac's algorithm exactly
     (operand ranges, reverse subtraction / division)
  3. input handling matches zetamac (exact match submits, wrong answers do not,
     paste / non numeric / over-long input invalidates the entry log)
  4. a finished round is written to localStorage
  5. the stats page renders every chart and the history
  6. settings persist and apply
  7. a foreign score log can be imported and lands in the history

Run:  python3 tests/smoke_test.py
"""

import json
import os
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8765
URL = f"http://127.0.0.1:{PORT}/"

failures = []
checks = 0


def check(name, condition, detail=""):
    global checks
    checks += 1
    status = "PASS" if condition else "FAIL"
    if not condition:
        failures.append(name + (" :: " + str(detail) if detail else ""))
    print("[%s] %s%s" % (status, name, (" :: " + str(detail)) if detail and not condition else ""))


def mk_test(ts, score, duration=120, problems=None, accuracy=None, avg_ms=None):
    """A round shaped like the ones the app saves (problems=None looks like an imported log)."""
    return {
        "id": "t%d" % ts, "ts": ts, "duration": duration, "score": score, "solved": score,
        "ops": {"add": True, "sub": True, "mul": True, "div": True}, "ranges": {},
        "keystrokes": None, "errors": None, "accuracy": accuracy,
        "qpm": score / (duration / 60.0), "totalTimeMs": None, "avgMs": avg_ms,
        "consistency": None, "problems": problems or [], "imported": problems is None,
    }


def mk_problem(op, time_ms, keystrokes, errors):
    return {"problem": "1 + 1", "answer": 2, "timeMs": time_ms, "entry": "2", "op": op,
            "keystrokes": keystrokes, "errors": errors, "pasted": False, "solved": True}


def start_server(port=PORT):
    proc = subprocess.Popen(
        ["node", "node_modules/vite/bin/vite.js", "--host", "127.0.0.1",
         "--port", str(port), "--strictPort", "--mode", "test"],
        cwd=ROOT,
    )
    for _ in range(100):
        if proc.poll() is not None:
            raise RuntimeError("Vite exited before starting. Run pnpm install first.")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1):
                return proc
        except OSError:
            time.sleep(0.1)
    proc.terminate()
    raise RuntimeError("Vite did not start.")


def main():
    server = start_server()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1360, "height": 950})
            console_errors = []
            page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: console_errors.append("PAGEERROR " + str(e)))

            page.goto(URL)
            page.wait_for_timeout(400)

            # ---------- 1. start screen fidelity ----------
            check("start screen visible", page.is_visible("#setup-form"))
            check("addition range default", page.input_value("#add_left_min") == "2" and page.input_value("#add_left_max") == "100")
            check("addition right range default", page.input_value("#add_right_min") == "2" and page.input_value("#add_right_max") == "100")
            check("multiplication range default", page.input_value("#mul_left_min") == "2" and page.input_value("#mul_left_max") == "12")
            check("multiplication right range default", page.input_value("#mul_right_min") == "2" and page.input_value("#mul_right_max") == "100")
            check("duration default 120", page.input_value("#opt-duration") == "120")
            durations = page.eval_on_selector_all("#opt-duration option", "els => els.map(e => e.value)")
            check("duration options", durations == ["30", "60", "120", "300", "600"], durations)
            check("all four operations enabled by default", page.eval_on_selector_all("#setup-form input[type=checkbox]", "els => els.filter(e => e.checked).length") == 4)
            labels = page.eval_on_selector_all("#setup-form dt label", "els => els.map(e => e.textContent.trim())")
            check("operation labels", labels == ["Addition", "Subtraction", "Multiplication", "Division"], labels)
            dds = page.eval_on_selector_all("#setup-form dd", "els => els.map(e => e.textContent.trim().replace(/\\s+/g, ' '))")
            check(
                "reverse wording matches zetamac",
                dds[1] == "Addition problems in reverse." and dds[3] == "Multiplication problems in reverse.",
                dds,
            )

            # ---------- 2. engine fidelity ----------
            fidelity = page.evaluate(
                """
                () => {
                  const base = {
                    add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,
                    mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100,
                    duration: 120
                  };
                  function run(ops, count) {
                    const seen = [];
                    const g = ZT.engine.createGame(Object.assign({}, base, ops), {
                      onProblem: (p) => seen.push(p)
                    });
                    g.start();
                    for (let i = 0; i < count; i++) {
                      const cur = seen[seen.length - 1];
                      g.handleInput(String(cur.answer), '');
                    }
                    g.destroy();
                    return seen;
                  }
                  const add = run({add: true, sub: false, mul: false, div: false}, 400);
                  const mul = run({add: false, sub: false, mul: true, div: false}, 400);
                  const all = run({add: true, sub: true, mul: true, div: true}, 600);
                  return {add, mul, all};
                }
                """
            )
            add_problems = fidelity["add"]
            check("addition problems generated", len(add_problems) >= 400)
            add_ok = all(
                2 <= int(p["plainProblem"].split(" ")[0]) <= 100
                and 2 <= int(p["plainProblem"].split(" ")[2]) <= 100
                and int(p["plainProblem"].split(" ")[0]) + int(p["plainProblem"].split(" ")[2]) == p["answer"]
                for p in add_problems
            )
            check("addition operands in range and answer correct", add_ok)

            mul_problems = fidelity["mul"]
            mul_ok = all(
                2 <= int(p["plainProblem"].split(" ")[0]) <= 12
                and 2 <= int(p["plainProblem"].split(" ")[2]) <= 100
                and int(p["plainProblem"].split(" ")[0]) * int(p["plainProblem"].split(" ")[2]) == p["answer"]
                for p in mul_problems
            )
            check("multiplication operands in range and answer correct", mul_ok)
            check(
                "multiplication uses the multiplication sign",
                all("\u00d7" in p["prettyProblem"] for p in mul_problems),
            )

            all_problems = fidelity["all"]
            subs = [p for p in all_problems if p["op"] == "sub"]
            divs = [p for p in all_problems if p["op"] == "div"]
            check("all four operation types appear", len(subs) > 0 and len(divs) > 0)

            import re as _re

            def _nums(problem):
                return [int(x) for x in _re.findall(r"-?\d+", problem)]

            sub_ok = all(
                (lambda parts: 2 <= parts[1] <= 100 and parts[0] - parts[1] == p["answer"])(
                    _nums(p["plainProblem"])
                )
                for p in subs
            )
            check("subtraction is addition in reverse", sub_ok)
            check("subtraction uses an en dash", all("\u2013" in p["prettyProblem"] for p in subs))
            div_ok = all(
                (lambda parts: 2 <= parts[1] <= 12 and parts[0] == parts[1] * p["answer"])(
                    _nums(p["plainProblem"])
                )
                for p in divs
            )
            check("division is multiplication in reverse", div_ok)
            check("division uses the division sign", all("\u00f7" in p["prettyProblem"] for p in divs))

            # ---------- 3. input rules ----------
            rules = page.evaluate(
                """
                async () => {
                  const base = {
                    add: true, sub: false, mul: false, div: false,
                    add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,
                    mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100,
                    duration: 1
                  };
                  const result = {};
                  let seen = [];
                  let g = ZT.engine.createGame(base, {onProblem: (p) => seen.push(p)});
                  g.start();
                  let cur = seen[seen.length - 1];
                  g.handleInput('999999', '');
                  result.wrongScores = g.getScore();
                  g.handleInput('abc', '999999');
                  cur = seen[seen.length - 1];
                  g.handleInput(String(cur.answer), 'abc');
                  result.correctScores = g.getScore();
                  cur = seen[seen.length - 1];
                  g.handleInput(String(cur.answer) + ' ', '');
                  result.trimScores = g.getScore();
                  return result;
                }
                """
            )
            check("wrong answer does not score", rules["wrongScores"] == 0, rules["wrongScores"])
            check("exact answer scores", rules["correctScores"] == 1, rules["correctScores"])
            check("answer with trailing space scores (zetamac trims)", rules["trimScores"] == 2, rules["trimScores"])

            entry_rules = page.evaluate(
                """
                async () => {
                  const base = {
                    add: true, sub: false, mul: false, div: false,
                    add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,
                    mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100,
                    duration: 1
                  };
                  function probe(sequence) {
                    const seen = [];
                    let finished = null;
                    const g = ZT.engine.createGame(base, {
                      onProblem: (p) => seen.push(p),
                      onFinish: (res) => { finished = res; }
                    });
                    g.start();
                    sequence.forEach((s) => g.handleInput(s, ''));
                    return new Promise((resolve) => setTimeout(() => resolve(finished), 1500));
                  }
                  const paste = await probe(['12']);
                  const overlong = await probe(['1', '12', '123', '1234', '12345', '123456', '1234567']);
                  const clean = await probe(['7']);
                  return {
                    paste: paste.problemLog[0].entry,
                    overlong: overlong.problemLog[0].entry,
                    clean: clean.problemLog[0].entry
                  };
                }
                """
            )
            check("multi character paste invalidates the entry log", entry_rules["paste"] is None, entry_rules["paste"])
            check("over long input invalidates the entry log", entry_rules["overlong"] is None, entry_rules["overlong"])
            check("normal input keeps the entry log", isinstance(entry_rules["clean"], list), entry_rules["clean"])

            # ---------- 4. play a round and store it ----------
            page.evaluate("localStorage.clear()")
            page.goto(URL)
            page.wait_for_timeout(300)
            page.evaluate(
                """
                () => ZT.ui.startGame({
                  add: true, sub: true, mul: true, div: true,
                  add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,
                  mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100,
                  duration: 5
                })
                """
            )
            page.wait_for_timeout(300)
            check("game screen visible", page.is_visible("#view-game"))
            check("timer shows a number", page.text_content("#game-timer").strip().isdigit(), page.text_content("#game-timer"))
            check(
                "hud labels match the tracker style",
                page.text_content(".game-hud .hud-label").strip() == "Seconds left",
                page.text_content(".game-hud .hud-label"),
            )
            check("score starts at zero", page.text_content("#game-score").strip() == "0")
            check("problem is displayed", page.text_content("#game-problem").strip() != "")
            check("progress bar starts full", "100%" in (page.get_attribute("#game-progress", "style") or ""), page.get_attribute("#game-progress", "style"))

            answered = 0
            for _ in range(4):
                text = page.text_content("#game-problem").strip()
                value = page.evaluate(
                    "t => { const p = t.replace(/\\u2013/g,'-').replace(/\\u00d7/g,'*').replace(/\\u00f7/g,'/'); const parts = p.split(/\\s+/); const l = parseInt(parts[0],10), r = parseInt(parts[2],10); if (parts[1] === '+') return l + r; if (parts[1] === '-') return l - r; if (parts[1] === '*') return l * r; return l / r; }",
                    text,
                )
                page.fill("#game-answer", "")
                page.type("#game-answer", str(value))
                page.wait_for_timeout(120)
                answered += 1
            score_text = page.text_content("#game-score").strip()
            check("score increments on correct answers", score_text == str(answered), score_text)

            page.wait_for_timeout(5600)
            stored = page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1') || '{}').tests || []")
            check("finished round is stored", len(stored) == 1, len(stored))
            if stored:
                t = stored[0]
                check("stored score matches the game", t["score"] == answered, t["score"])
                check("stored duration", t["duration"] == 5)
                check("stored accuracy is a percentage", 0 <= t["accuracy"] <= 100, t["accuracy"])
                check("stored problems keep the zetamic fields", all(("problem" in p and "answer" in p and "entry" in p and "timeMs" in p) for p in t["problems"]))
                check("stored operations", t["ops"] == {"add": True, "sub": True, "mul": True, "div": True})
            check("end panel shows the score", page.is_visible("#game-over"))
            check("end score is displayed", "Score: " + str(answered) in page.text_content("#game-over-score"))

            # ---------- 5. stats page ----------
            page.goto(URL + "#/stats")
            page.wait_for_timeout(600)
            check("stats page visible", page.is_visible("#view-stats"))
            check("performance chart rendered", page.locator("#chart-performance svg").count() == 1)
            check("heatmap rendered", page.locator("#chart-heatmap svg").count() == 1)
            check("heatmap has cells", page.locator("#chart-heatmap rect.heat-cell").count() > 0)
            check("distribution rendered", page.locator("#chart-distribution svg").count() == 1)
            check("stat cards rendered", page.locator("#stat-cards .stat-card").count() == 7)
            check("history lists the test", page.locator("#history-list tr.row-click").count() == 1)
            check("personal best table rendered", page.locator("#personal-bests table").count() == 1)
            page.locator("#history-list tr.row-click").first.click()
            page.wait_for_timeout(200)
            check("history row expands into per problem detail", page.locator("#history-list .detail-row:not([hidden])").count() == 1)
            check("per problem chips rendered", page.locator("#history-list .chip-problem").count() > 0)

            page.screenshot(path=os.path.join(ROOT, "tests", "shots", "app-stats.png"), full_page=True)

            # ---------- 5b. empty state ----------
            page.goto(URL)
            page.evaluate("localStorage.clear()")
            page.reload()
            page.wait_for_timeout(400)
            page.goto(URL + "#/stats")
            page.wait_for_timeout(600)
            check("empty stats shows a placeholder", page.locator("#chart-performance .chart-empty").count() == 1)
            check(
                "empty history explains what to do",
                "No tests recorded yet" in (page.text_content("#history-list") or ""),
            )
            check("empty activity still renders a calendar", page.locator("#chart-heatmap rect.heat-cell").count() > 0)

            # ---------- 6. settings ----------
            page.goto(URL + "#/settings")
            page.wait_for_timeout(400)
            check("settings page visible", page.is_visible("#view-settings"))
            page.select_option("#s-theme", "light")
            page.click('#palette .swatch[data-accent="green"]')
            page.fill("#s-fontsize", "18")
            page.dispatch_event("#s-fontsize", "input")
            page.wait_for_timeout(200)
            theme = page.evaluate("() => document.documentElement.getAttribute('data-theme')")
            accent = page.evaluate("() => document.documentElement.getAttribute('data-accent')")
            check("theme applies immediately", theme == "light", theme)
            check("accent applies immediately", accent == "green", accent)
            page.screenshot(path=os.path.join(ROOT, "tests", "shots", "app-settings.png"), full_page=True)

            page.goto(URL + "#/settings")
            page.wait_for_timeout(300)
            check(
                "settings persist across reload",
                page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).settings.theme") == "light",
            )

            # defaults are written back into the start screen
            page.goto(URL + "#/")
            page.wait_for_timeout(300)
            page.evaluate(
                """
                () => {
                  ZT.store.updateSettings({defaults: {duration: 60, ops: {add: true, sub: true, mul: false, div: true}}});
                }
                """
            )
            page.goto(URL + "#/")
            page.wait_for_timeout(300)
            page.reload()
            page.wait_for_timeout(500)
            check("saved defaults pre-fill the start screen", page.input_value("#opt-duration") == "60")
            check(
                "saved operation defaults pre-fill the start screen",
                page.eval_on_selector_all("#setup-form input[type=checkbox]", "els => els.map(e => e.checked)") == [True, True, False, True],
            )

            # ---------- 7. import a foreign score log ----------
            fixture = {
                "settings": {},
                "scores": [
                    {"t": 1796095295967, "s": 34, "d": 120, "k": "1111|2,100,2,100|2,12,2,100|120"},
                    {"t": 1796095428488, "s": 41, "d": 120, "k": "1111|2,100,2,100|2,12,2,100|120"},
                    {"t": 1796095565326, "s": 27, "d": 60, "k": "1100|2,100,2,100|2,12,2,100|60"},
                ],
            }
            fixture_path = os.path.join(ROOT, "tests", "tmp-import.json")
            with open(fixture_path, "w") as fh:
                json.dump(fixture, fh)

            page.goto(URL + "#/settings")
            page.wait_for_timeout(400)
            page.set_input_files("#file-import", fixture_path)
            page.wait_for_timeout(600)
            note = page.text_content("#data-note") or ""
            check("import reports how many scores arrived", "Imported 3 scores" in note, note)
            stored = page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).tests")
            imported = [t for t in stored if t.get("imported")]
            check("imported scores are stored", len(imported) == 3, len(imported))
            check("imported score kept", imported[0]["score"] == 34, imported[0]["score"])
            check("imported timestamp kept", imported[0]["ts"] == 1796095295967, imported[0]["ts"])
            check("imported duration kept", imported[0]["duration"] == 120, imported[0]["duration"])
            check(
                "operation flags parsed from the key",
                imported[0]["ops"] == {"add": True, "sub": True, "mul": True, "div": True},
                imported[0]["ops"],
            )
            check(
                "restricted operation flags parsed from the key",
                imported[2]["ops"] == {"add": True, "sub": True, "mul": False, "div": False},
                imported[2]["ops"],
            )
            check("imported duration from the key", imported[2]["duration"] == 60, imported[2]["duration"])
            check(
                "ranges parsed from the key",
                imported[0]["ranges"]["mul_left_max"] == 12 and imported[0]["ranges"]["add_left_max"] == 100,
                imported[0]["ranges"],
            )
            check("imported records carry no accuracy data", imported[0]["accuracy"] is None, imported[0]["accuracy"])
            check("imported records derive questions per minute", round(imported[0]["qpm"], 2) == 17.0, imported[0]["qpm"])

            # importing the same file again must not duplicate anything
            page.set_input_files("#file-import", fixture_path)
            page.wait_for_timeout(600)
            stored = page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).tests")
            imported = [t for t in stored if t.get("imported")]
            check("re-importing the same file adds nothing", len(imported) == 3, len(imported))
            note = page.text_content("#data-note") or ""
            check("duplicate import is reported", "already in your history" in note, note)
            os.remove(fixture_path)

            # imported scores must not break the stats page
            page.goto(URL + "#/stats")
            page.wait_for_timeout(700)
            check("stats page renders with imported scores", page.locator("#chart-performance svg").count() == 1)
            check("imported rows appear in the history", page.locator("#history-list tr.row-click").count() == 3)
            acc_card = page.locator("#stat-cards .stat-card").nth(5).text_content()
            check("accuracy card shows no data instead of zero", "—" in acc_card, acc_card)

            # ---------- 8. chart + colours ----------
            page.goto(URL + "#/stats")
            page.wait_for_timeout(800)
            dots = page.locator("#chart-performance circle.chart-point").count()
            check("performance chart draws one dot per round", dots == 3, dots)
            paths = page.locator("#chart-performance path").count()
            check("performance chart draws the trend and average lines", paths == 2, paths)
            labels = page.locator("#chart-performance .axis-label").all_text_contents()
            check("x axis uses round numbers", "1" in labels, labels)
            check("y axis is a fixed 0-100 scale", "100" in labels, labels)
            legend = page.locator("#chart-performance .legend-label").all_text_contents()
            check("legend explains every series", len(legend) == 3, legend)
            check("legend labels each round", any("each round" in t for t in legend), legend)

            page.goto(URL + "#/settings")
            page.wait_for_timeout(500)
            check("palette swatches rendered", page.locator("#palette .swatch").count() == 10)
            page.click('#palette .swatch[data-accent="pink"]')
            page.wait_for_timeout(300)
            check(
                "palette swatch changes the accent",
                page.evaluate("() => document.documentElement.getAttribute('data-accent')") == "pink",
            )
            check(
                "palette swatch is marked active",
                page.locator('#palette .swatch[data-accent="pink"].is-active').count() == 1,
            )

            page.evaluate(
                """() => {
                  const p = document.getElementById('c-trend');
                  p.value = '#ff00aa';
                  p.dispatchEvent(new Event('input'));
                }"""
            )
            page.wait_for_timeout(300)
            check(
                "custom trend colour applies",
                page.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--chart-trend').trim()") == "#ff00aa",
            )
            check(
                "custom trend colour persists",
                page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).settings.colors.trend") == "#ff00aa",
            )
            page.click('[data-clear-color="trend"]')
            page.wait_for_timeout(300)
            check(
                "clearing a colour restores the default",
                page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).settings.colors.trend || ''") == "",
            )
            check(
                "trend colour falls back to the accent",
                page.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--chart-trend').trim()") == "#ff5c8a",
            )

            page.select_option("#s-trend", "10")
            page.wait_for_timeout(250)
            check(
                "trend window persists",
                page.evaluate("() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).settings.trendWindow") == 10,
            )
            page.goto(URL + "#/stats")
            page.wait_for_timeout(700)
            legend = page.locator("#chart-performance .legend-label").all_text_contents()
            check("trend window is applied to the legend", any("trend (10)" in t for t in legend), legend)

            # ---------- 9. history behaviour + confirm dialog ----------
            # a second, larger score log so the trimming can be observed
            big_fixture = {
                "settings": {},
                "scores": [
                    {"t": 1796200000000 + i * 60000, "s": 20 + (i % 30), "d": 120,
                     "k": "1111|2,100,2,100|2,12,2,100|120"}
                    for i in range(30)
                ],
            }
            big_path = os.path.join(ROOT, "tests", "tmp-import-big.json")
            with open(big_path, "w") as fh:
                json.dump(big_fixture, fh)
            page.goto(URL + "#/settings")
            page.wait_for_timeout(400)
            page.set_input_files("#file-import", big_path)
            page.wait_for_timeout(600)
            total = page.evaluate(
                "() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).tests.length"
            )
            check("second score log merged in", total == 33, total)
            os.remove(big_path)

            page.goto(URL + "#/stats")
            page.wait_for_timeout(800)
            max_h = page.evaluate(
                "() => getComputedStyle(document.getElementById('history-list')).maxHeight"
            )
            check("history list has a capped height", max_h not in ("", "none"), max_h)
            rows = page.locator("#history-list tr.row-click").count()
            check("history rows are capped to the limit", rows == 25, rows)
            check(
                "history reports when it is trimmed",
                "showing 25 of 33" in (page.text_content("#history-sub") or ""),
                page.text_content("#history-sub"),
            )
            check(
                "history limit control matches the list",
                page.input_value("#f-history-limit") == "25",
                page.input_value("#f-history-limit"),
            )
            page.select_option("#f-history-limit", "all")
            page.wait_for_timeout(500)
            check(
                "history limit control can show everything",
                page.locator("#history-list tr.row-click").count() == 33,
                page.locator("#history-list tr.row-click").count(),
            )
            page.select_option("#f-history-limit", "25")
            page.wait_for_timeout(400)
            if rows >= 2:
                page.locator("#history-list tr.row-click").nth(0).click()
                page.wait_for_timeout(150)
                page.locator("#history-list tr.row-click").nth(1).click()
                page.wait_for_timeout(150)
                open_rows = page.locator("#history-list .detail-row:not([hidden])").count()
                check("opening a round folds the previous one away", open_rows == 1, open_rows)

            page.goto(URL + "#/settings")
            page.wait_for_timeout(500)
            before = page.evaluate(
                "() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).tests.length"
            )
            page.click("#btn-clear")
            page.wait_for_timeout(300)
            check("clearing history asks for confirmation", page.is_visible("#confirm-modal"))
            check(
                "the dialog names the action",
                "Delete all recorded tests" in (page.text_content("#confirm-title") or ""),
            )
            page.click("#confirm-cancel")
            page.wait_for_timeout(300)
            check("the dialog closes on cancel", not page.is_visible("#confirm-modal"))
            check(
                "cancelling keeps the history",
                page.evaluate(
                    "() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).tests.length"
                )
                == before,
            )
            page.click("#btn-clear")
            page.wait_for_timeout(250)
            page.click("#confirm-ok")
            page.wait_for_timeout(400)
            check(
                "confirming clears the history",
                page.evaluate(
                    "() => JSON.parse(localStorage.getItem('zetamac-tracker:v1')).tests.length"
                )
                == 0,
            )

            # ---------- 9. regressions ----------
            # leaving a round half way must not record it
            GAME = (
                "() => ZT.ui.startGame({add: true, sub: true, mul: true, div: true,"
                " add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,"
                " mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100, duration: 3})"
            )
            COUNT = "() => (JSON.parse(localStorage.getItem('zetamac-tracker:v1') || '{}').tests || []).length"

            page.evaluate("localStorage.clear()")
            page.goto(URL + "#/")
            page.reload()
            page.wait_for_timeout(300)
            page.evaluate(GAME)
            page.wait_for_timeout(500)
            page.click("#topnav a[data-nav=stats]")
            page.wait_for_timeout(3800)
            check("leaving a round for Stats does not save it", page.evaluate(COUNT) == 0, page.evaluate(COUNT))

            page.goto(URL + "#/")
            page.wait_for_timeout(300)
            page.evaluate(GAME)
            page.wait_for_timeout(500)
            page.click("#topnav a[data-nav=settings]")
            page.wait_for_timeout(3800)
            check("leaving a round for Settings does not save it", page.evaluate(COUNT) == 0, page.evaluate(COUNT))

            page.goto(URL + "#/")
            page.wait_for_timeout(300)
            page.evaluate(GAME)
            page.wait_for_timeout(500)
            page.click("#topnav a[data-nav=setup]")
            page.wait_for_timeout(3800)
            check("leaving a round for the start screen does not save it", page.evaluate(COUNT) == 0, page.evaluate(COUNT))

            # a round that is played to the end is still saved, and its "Saved" line is
            # gone as soon as the next round starts
            page.goto(URL + "#/")
            page.wait_for_timeout(300)
            page.evaluate(GAME)
            page.wait_for_timeout(3800)
            check("a finished round is still saved", page.evaluate(COUNT) == 1, page.evaluate(COUNT))
            check("the saved line appears after a round", "View stats" in page.inner_text("#game-links"))
            page.click("#try-again")
            page.wait_for_timeout(500)
            check("the saved line is cleared during the next round", page.inner_text("#game-links").strip() == "", page.inner_text("#game-links"))
            page.click("#topnav a[data-nav=stats]")
            page.wait_for_timeout(3800)
            check("abandoning the second round saves nothing", page.evaluate(COUNT) == 1, page.evaluate(COUNT))

            # start screen refuses ranges that would break the drill
            page.goto(URL + "#/")
            page.reload()
            page.wait_for_timeout(300)
            page.fill("#add_left_min", "abc")
            page.click("#setup-form button[type=submit]")
            page.wait_for_timeout(200)
            check("a non numeric range does not start a game", page.evaluate("() => location.hash") != "#/play")
            check("a non numeric range explains itself", page.is_visible("#setup-error") and "whole numbers" in page.inner_text("#setup-error"), page.inner_text("#setup-error"))
            page.fill("#add_left_min", "50")
            page.fill("#add_left_max", "10")
            page.click("#setup-form button[type=submit]")
            page.wait_for_timeout(200)
            check("a reversed range does not start a game", page.evaluate("() => location.hash") != "#/play")
            page.reload()
            page.wait_for_timeout(300)

            # compact cards / animations survive navigation and reload
            page.evaluate("() => ZT.store.updateSettings({compact: true, animations: false})")
            page.goto(URL + "#/stats")
            page.reload()
            page.wait_for_timeout(400)
            body_cls = page.evaluate("() => document.body.className")
            check("compact survives navigation and reload", "compact" in body_cls, body_cls)
            check("animations-off survives navigation and reload", "no-animations" in body_cls, body_cls)
            page.evaluate("() => ZT.store.resetSettings()")

            # long rounds keep their dots inside the chart
            page.evaluate(
                """() => {
                  const r = (ts, score, duration) => ({id: 'long' + ts, ts, duration, score, solved: score,
                    ops: {add: true, sub: true, mul: true, div: true}, ranges: {}, keystrokes: null, errors: null,
                    accuracy: null, qpm: score / (duration / 60), totalTimeMs: null, avgMs: null,
                    consistency: null, problems: [], imported: true});
                  localStorage.setItem('zetamac-tracker:v1', JSON.stringify({version: 1, settings: {},
                    tests: [r(Date.now() - 7200000, 40, 120), r(Date.now() - 3600000, 190, 600)]}));
                }"""
            )
            page.goto(URL + "#/stats")
            page.reload()
            page.wait_for_timeout(500)
            tops = page.evaluate("() => [...document.querySelectorAll('#chart-performance circle.chart-point')].map(c => +c.getAttribute('cy'))")
            check("a score above 100 stays inside the chart", len(tops) == 2 and min(tops) >= 18, tops)

            # the heat map puts a day in the right row on either side of a daylight-saving change
            nz = browser.new_context(timezone_id="Pacific/Auckland", viewport={"width": 1360, "height": 950})
            nzp = nz.new_page()
            nzp.clock.install(time="2026-12-07T10:00:00+13:00")
            nzp.goto(URL)
            HOT_ROWS = """() => {
              const cells = [...document.querySelectorAll('#chart-heatmap rect.heat-cell')];
              const ys = [...new Set(cells.map(c => +c.getAttribute('y')))].sort((a, b) => a - b);
              return [...document.querySelectorAll('#chart-heatmap rect.heat-cell:not(.heat-0)')].map(c => ys.indexOf(+c.getAttribute('y')));
            }"""
            for label, (month, day) in {"before": (7, 26), "after": (11, 2)}.items():   # both Wednesdays
                nzp.evaluate(
                    """([m, d]) => {
                      const ts = new Date(2026, m, d, 12).getTime();
                      localStorage.setItem('zetamac-tracker:v1', JSON.stringify({version: 1, settings: {},
                        tests: [{id: 'dst' + ts, ts, duration: 120, score: 40, solved: 40,
                          ops: {add: true, sub: true, mul: true, div: true}, ranges: {}, keystrokes: null,
                          errors: null, accuracy: null, qpm: 20, totalTimeMs: null, avgMs: null,
                          consistency: null, problems: [], imported: true}]}));
                    }""",
                    [month, day],
                )
                nzp.evaluate("() => { location.hash = '#/stats'; }")
                nzp.reload()
                nzp.clock.run_for(300)
                nzp.select_option("#f-range", "all")
                nzp.clock.run_for(300)
                rows = nzp.evaluate(HOT_ROWS)
                check("heat map keeps a Wednesday on the Wednesday row (%s the NZ clock change)" % label, rows == [2], rows)
            nz.close()

            # ---------- 10. themes and font ----------
            STORE = "zetamac-tracker:v1"
            def set_store(pg, tests, settings=None):
                pg.evaluate("([k, t, st]) => localStorage.setItem(k, JSON.stringify({version: 1, tests: t, settings: st}))",
                            [STORE, tests, settings or {}])

            ATTR = "(n) => document.documentElement.getAttribute(n)"
            VAR = "(n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()"
            set_store(page, [])
            page.goto(URL + "#/settings")
            page.reload()
            page.wait_for_timeout(300)
            st = page.evaluate("() => ZT.store.settings()")
            check("new settings have sensible defaults",
                  st["font"] == "default" and st["shortcuts"] is True and all(v == 0 for v in st["targets"].values()), st)
            page.select_option("#s-theme", "8008")
            check("8008 theme applies", page.evaluate(ATTR, "data-theme") == "8008")
            check("8008 brings its own accent", page.evaluate(ATTR, "data-accent") == "theme" and page.evaluate(VAR, "--accent") == "#f44c7f",
                  page.evaluate(VAR, "--accent"))
            check("8008 background is the Monkeytype one",
                  page.evaluate("() => getComputedStyle(document.body).backgroundColor") == "rgb(51, 58, 69)")
            check("theme default swatch is active under 8008", page.locator('#palette .swatch[data-accent="theme"].is-active').count() == 1)
            page.select_option("#s-theme", "dark")
            check("dark keeps the theme-default accent (yellow)", page.evaluate(VAR, "--accent") == "#e2b714", page.evaluate(VAR, "--accent"))
            page.click('#palette .swatch[data-accent="green"]')
            page.select_option("#s-theme", "light")
            check("switching to light keeps a palette you picked", page.evaluate(ATTR, "data-accent") == "green")
            page.select_option("#s-theme", "8008")
            check("switching to 8008 drops a picked palette for its own accent", page.evaluate(ATTR, "data-accent") == "theme")
            page.fill("#c-accent-hex", "#00ff00")
            page.dispatch_event("#c-accent-hex", "change")
            check("a custom accent colour overrides the theme", page.evaluate(VAR, "--accent") == "#00ff00", page.evaluate(VAR, "--accent"))
            page.click("#btn-reset-colors")
            check("reset colours clears every custom colour",
                  all(v == "" for v in page.evaluate("() => ZT.store.settings().colors").values()))
            check("reset colours returns to the theme accent", page.evaluate(VAR, "--accent") == "#f44c7f", page.evaluate(VAR, "--accent"))
            page.reload()
            page.wait_for_timeout(300)
            check("theme survives a reload", page.evaluate(ATTR, "data-theme") == "8008")

            set_store(page, [], {"theme": "nonsense", "accent": "nonsense"})
            page.reload()
            page.wait_for_timeout(300)
            check("an unknown theme falls back to dark", page.evaluate(ATTR, "data-theme") == "dark")
            check("an unknown accent falls back to the theme accent", page.evaluate(ATTR, "data-accent") == "theme" and page.evaluate(VAR, "--accent") == "#e2b714")

            # the font is checked on its own page: without the font files the browser logs 404s, which are fine
            fp = browser.new_page()
            fp.goto(URL + "#/settings")
            fp.wait_for_timeout(300)
            fp.select_option("#s-font", "atkinson")
            check("Atkinson Hyperlegible switches on", fp.evaluate(ATTR, "data-font") == "atkinson")
            check("the UI font stack leads with Atkinson", fp.evaluate(VAR, "--font-ui").startswith("'Atkinson Hyperlegible'") or fp.evaluate(VAR, "--font-ui").startswith('"Atkinson Hyperlegible"'),
                  fp.evaluate(VAR, "--font-ui"))
            fp.wait_for_function("() => /not found|loaded/.test(document.getElementById('font-note').textContent)", timeout=5000)
            check("the settings page says whether the font was found", "Atkinson Hyperlegible" in fp.inner_text("#font-note"), fp.inner_text("#font-note"))
            fp.select_option("#s-font", "default")
            check("the default font comes back", fp.evaluate(ATTR, "data-font") == "default")
            fp.close()

            # ---------- 11. target score ----------
            now_ms = int(time.time() * 1000)
            set_store(page, [mk_test(now_ms - 3 * 3600000, 55), mk_test(now_ms - 2 * 3600000, 60), mk_test(now_ms - 3600000, 40)])
            page.goto(URL + "#/settings")
            page.reload()
            page.wait_for_timeout(300)
            page.fill("#s-target-120", "50")
            page.dispatch_event("#s-target-120", "change")
            saved = page.evaluate("() => ZT.store.settings().targets")
            check("a target is saved per round length", saved["120"] == 50 and saved["60"] == 0, saved)
            page.fill("#s-target-60", "-5")
            page.dispatch_event("#s-target-60", "change")
            check("a negative target becomes 0", page.input_value("#s-target-60") == "0")
            page.fill("#s-target-30", "7.9")
            page.dispatch_event("#s-target-30", "change")
            check("a fractional target is rounded down", page.input_value("#s-target-30") == "7")
            page.fill("#s-target-30", "0")
            page.dispatch_event("#s-target-30", "change")

            page.goto(URL + "#/stats")
            page.reload()
            page.wait_for_timeout(400)
            page.select_option("#f-range", "all")
            page.wait_for_timeout(200)
            cards = page.locator("#stat-cards .stat-card").nth(6).inner_text()
            check("target card counts rounds that reached it", "TARGET 50" in cards.upper() and "2 / 3" in cards, cards)
            check("the performance chart draws the goal line", page.locator("#chart-performance line.target-line").count() == 1)
            check("the goal line is labelled in the legend", "target 50" in page.inner_text("#chart-performance"))
            check("history ticks the rounds that reached it", page.locator("#history-list .hit-mark").count() == 2)
            page.select_option("#f-metric", "qpm")
            page.wait_for_timeout(200)
            check("the goal line follows the metric (questions/min)", page.locator("#chart-performance line.target-line").count() == 1 and "target 25.0" in page.inner_text("#chart-performance"),
                  page.inner_text("#chart-performance")[:80])
            page.select_option("#f-metric", "accuracy")
            page.wait_for_timeout(200)
            check("no goal line on a metric it does not apply to", page.locator("#chart-performance line.target-line").count() == 0)
            page.select_option("#f-metric", "score")
            page.select_option("#f-duration", "60")
            page.wait_for_timeout(200)
            check("a round length without a target points to Settings", "set one for 60s" in page.inner_text("#stat-cards"), page.inner_text("#stat-cards")[-80:])

            page.goto(URL + "#/")
            page.reload()
            page.wait_for_timeout(300)
            check("the last test shows the gap to the target", "Target 50 · 10 short" in page.inner_text("#last-test-panel"), page.inner_text("#last-test-panel"))

            set_store(page, [mk_test(now_ms - 2 * 3600000, 60), mk_test(now_ms - 3600000, 40)], {"targets": {"120": 150}})
            page.goto(URL + "#/stats")
            page.reload()
            page.wait_for_timeout(400)
            page.select_option("#f-range", "all")
            page.wait_for_timeout(200)
            line_y = page.evaluate("() => +document.querySelector('#chart-performance line.target-line').getAttribute('y1')")
            check("a target above 100 still sits inside the chart", line_y >= 18, line_y)

            set_store(page, [mk_test(now_ms - 2 * 3600000, 60), mk_test(now_ms - 3600000, 40, duration=60)], {"targets": {"120": 50}})
            page.reload()
            page.wait_for_timeout(400)
            page.select_option("#f-range", "all")
            page.wait_for_timeout(200)
            check("mixed round lengths: no goal line and the card asks for a length",
                  page.locator("#chart-performance line.target-line").count() == 0 and "pick a session length" in page.inner_text("#stat-cards"))

            # the "Saved" line mentions the target (a 30s round on a fake clock)
            fc = browser.new_context(viewport={"width": 1280, "height": 900})
            fcp = fc.new_page()
            fcp.clock.install(time="2026-12-07T10:00:00+13:00")
            fcp.goto(URL)
            fcp.evaluate("([k, st]) => localStorage.setItem(k, JSON.stringify({version: 1, tests: [], settings: st}))", [STORE, {"targets": {"30": 1}}])
            fcp.reload()
            fcp.select_option("#opt-duration", "30")
            fcp.click("#setup-form button[type=submit]")
            fcp.clock.run_for(31000)
            check("the saved line reports a missed target", "short of the 1 target" in fcp.inner_text("#game-links"), fcp.inner_text("#game-links"))
            fc.close()

            # ---------- 12. progress table ----------
            def rows_for(prev_score, last_score):
                out = [mk_test(now_ms - (40 - i) * 60000, 10) for i in range(5)]     # too old to be in either window
                for i in range(10):
                    out.append(mk_test(now_ms - (30 - i) * 60000, prev_score, accuracy=80, avg_ms=2500,
                                       problems=[mk_problem("add", 2000, 4, 1), mk_problem("mul", 3000, 4, 0)]))
                for i in range(10):
                    out.append(mk_test(now_ms - (10 - i) * 60000, last_score, accuracy=90, avg_ms=2250,
                                       problems=[mk_problem("add", 1500, 4, 0), mk_problem("mul", 3000, 4, 1)]))
                return out

            set_store(page, rows_for(30, 36))
            page.goto(URL + "#/stats")
            page.reload()
            page.wait_for_timeout(400)
            def prow(label, nth=0):
                return page.locator("#progress-table tbody tr", has_text=label).nth(nth)
            avg = prow("Average score").inner_text()
            check("progress: average score before / latest / change / %", all(x in avg for x in ["30.0", "36.0", "+6.0", "+20.0%"]), avg)
            check("progress: only the two windows count (older rounds ignored)", "30.0" in avg and "10.0" not in avg.replace("30.0", ""), avg)
            qpm = prow("Questions / min").inner_text()
            check("progress: questions per minute", all(x in qpm for x in ["15.0", "18.0", "+3.0"]), qpm)
            acc = prow("Accuracy", 0).inner_text()
            check("progress: accuracy change is in points", all(x in acc for x in ["80.0%", "90.0%", "+10.0 pts", "+12.5%"]), acc)
            tm = prow("Avg time / problem").inner_text()
            check("progress: time per problem is in seconds and lower is better", all(x in tm for x in ["2.50s", "2.25s", "−0.25s", "−10.0%"]), tm)
            check("progress: a lower time is marked better", prow("Avg time / problem").locator("td.delta.is-better").count() == 2)
            add_time = prow("+ Addition", 0).inner_text()
            check("progress: addition solve time by operation", all(x in add_time for x in ["2.00s", "1.50s", "−0.50s", "−25.0%"]), add_time)
            add_acc = prow("+ Addition", 1).inner_text()
            check("progress: addition accuracy by operation", all(x in add_acc for x in ["75.0%", "100.0%", "+25.0 pts", "+33.3%"]), add_acc)
            check("progress: an unchanged time is neutral", prow("× Multiplication", 0).locator("td.delta.is-same").count() == 2, prow("× Multiplication", 0).inner_text())
            check("progress: a drop in accuracy is marked worse", prow("× Multiplication", 1).locator("td.delta.is-worse").count() == 2, prow("× Multiplication", 1).inner_text())
            check("progress: operations with no data are left out", page.locator("#progress-table tbody tr", has_text="Subtraction").count() == 0)
            page.select_option("#f-progress-window", "5")
            page.wait_for_timeout(200)
            check("progress: the window can be changed", "latest 5 vs the 5 before" in page.inner_text("#progress-sub"), page.inner_text("#progress-sub"))

            set_store(page, [mk_test(now_ms - i * 60000, 30 + i) for i in range(5)])
            page.reload()
            page.wait_for_timeout(400)
            page.select_option("#f-progress-window", "10")
            page.wait_for_timeout(200)
            check("progress: too few rounds explains what is needed", "at least 11 rounds" in page.inner_text("#progress-table"), page.inner_text("#progress-table"))

            set_store(page, [mk_test(now_ms - (40 - i) * 60000, 40, duration=120) for i in range(12)] + [mk_test(now_ms - (20 - i) * 60000, 20, duration=60) for i in range(12)])
            page.reload()
            page.wait_for_timeout(400)
            page.select_option("#f-progress-window", "10")
            page.wait_for_timeout(200)
            check("progress: mixed round lengths are flagged", "Round lengths are mixed" in page.inner_text("#progress-table"))
            page.select_option("#f-duration", "120")
            page.wait_for_timeout(200)
            check("progress: choosing a length removes the warning", "Round lengths are mixed" not in page.inner_text("#progress-table"))
            old_log = page.evaluate("""() => {
              const r = ZT.stats.progress(ZT.store.tests().filter(t => t.duration === 120), 5);
              return r.rows.map(x => x.key + ':' + x.verdict).join(',');
            }""")
            check("progress: a log without keystrokes still gives score rows", old_log.startswith("avgScore:same"), old_log)

            # ---------- 13. keyboard shortcuts ----------
            HASH = "() => location.hash"
            set_store(page, [])
            page.goto(URL + "#/")
            page.reload()
            page.wait_for_timeout(300)
            page.keyboard.press("s")
            page.wait_for_timeout(100)
            check("S opens Stats", page.evaluate(HASH) == "#/stats", page.evaluate(HASH))
            page.keyboard.press(",")
            page.wait_for_timeout(100)
            check(", opens Settings", page.evaluate(HASH) == "#/settings", page.evaluate(HASH))
            page.keyboard.press("t")
            page.wait_for_timeout(100)
            check("T goes back to the start screen", page.evaluate(HASH) in ("#/", ""), page.evaluate(HASH))
            page.keyboard.press("Control+s")
            page.wait_for_timeout(100)
            check("a shortcut with a modifier key is left alone", page.evaluate(HASH) in ("#/", ""), page.evaluate(HASH))
            page.keyboard.press("?")
            page.wait_for_timeout(100)
            check("? opens the shortcuts window", page.is_visible("#shortcuts-modal"))
            page.keyboard.press("s")
            page.wait_for_timeout(100)
            check("nothing else reacts while the window is open", page.evaluate(HASH) in ("#/", ""))
            page.keyboard.press("Escape")
            page.wait_for_timeout(100)
            check("Esc closes the shortcuts window", not page.is_visible("#shortcuts-modal"))
            page.keyboard.press("?")
            page.click("#shortcuts-close")
            check("Close closes it", not page.is_visible("#shortcuts-modal"))
            page.get_by_role("link", name="Profile settings").click()
            check("The profile opens Settings", page.evaluate(HASH) == "#/settings")
            page.keyboard.press("t")
            check("hints are shown on the start screen", page.is_visible("#setup-hints") and "enter" in page.inner_text("#setup-hints"))

            page.evaluate("() => document.activeElement && document.activeElement.blur()")
            page.keyboard.press("Enter")
            page.wait_for_timeout(300)
            check("Enter starts a round", page.evaluate(HASH) == "#/play" and page.is_visible("#game-active"))
            check("hints are shown during a round", "tab" in page.inner_text("#key-hints") and "esc" in page.inner_text("#key-hints"))
            page.wait_for_timeout(2300)
            before = int(page.inner_text("#game-timer"))
            page.keyboard.press("Tab")
            page.wait_for_timeout(150)
            after = int(page.inner_text("#game-timer"))
            check("Tab restarts the round", before <= 118 and after == 120, (before, after))
            check("focus stays in the answer box after Tab", page.evaluate("() => document.activeElement.id") == "game-answer")
            page.evaluate("() => document.activeElement.blur()")
            page.keyboard.press("s")
            page.wait_for_timeout(100)
            check("letter shortcuts do nothing during a round", page.evaluate(HASH) == "#/play")
            page.keyboard.press("5")
            check("a digit pressed after focus slipped goes to the answer box", page.evaluate("() => document.activeElement.id") == "game-answer")
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            check("Esc leaves the round for the start screen", page.evaluate(HASH) in ("#/", "") and page.is_visible("#view-setup"))
            check("a round left with Esc is not saved", page.evaluate(COUNT) == 0, page.evaluate(COUNT))

            page.evaluate(GAME)
            page.wait_for_timeout(3800)
            check("hints change after a round", "play again" in page.inner_text("#key-hints"), page.inner_text("#key-hints"))
            page.keyboard.press("Enter")
            page.wait_for_timeout(300)
            check("Enter plays again after a round", page.is_visible("#game-active") and not page.is_visible("#game-over"))
            page.evaluate("() => document.activeElement && document.activeElement.blur()")
            page.wait_for_timeout(3800)
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            check("Esc after a round goes back to the start screen", page.evaluate(HASH) in ("#/", "") and page.is_visible("#view-setup"))
            check("both finished rounds were saved", page.evaluate(COUNT) == 2, page.evaluate(COUNT))

            page.goto(URL + "#/settings")
            page.wait_for_timeout(200)
            page.fill("#c-accent-hex", "")
            page.keyboard.press("s")
            page.keyboard.press(",")
            page.wait_for_timeout(100)
            check("shortcuts leave a text field alone", page.evaluate(HASH) == "#/settings" and "s," in page.input_value("#c-accent-hex"), page.input_value("#c-accent-hex"))
            page.evaluate("() => document.activeElement.blur()")
            page.uncheck("#s-shortcuts")
            page.goto(URL + "#/")
            page.wait_for_timeout(200)
            page.keyboard.press("s")
            page.keyboard.press("?")
            page.wait_for_timeout(100)
            check("shortcuts can be switched off", page.evaluate(HASH) in ("#/", "") and not page.is_visible("#shortcuts-modal"))
            check("hints disappear when shortcuts are off", not page.is_visible("#setup-hints"))
            page.get_by_role("link", name="Profile settings").click()
            check("The profile works with shortcuts off", page.evaluate(HASH) == "#/settings")
            page.check("#s-shortcuts")
            page.goto(URL + "#/")
            page.wait_for_timeout(200)
            check("hints come back when shortcuts are on again", page.is_visible("#setup-hints"))

            check("no console errors", len(console_errors) == 0, console_errors[:5])

            browser.close()
    finally:
        server.terminate()

    print()
    print("%d checks, %d failures" % (checks, len(failures)))
    for f in failures:
        print("  FAILED: " + f)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
