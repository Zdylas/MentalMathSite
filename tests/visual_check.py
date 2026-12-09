#!/usr/bin/env python3
"""
Visual check: captures the arithmetic app's screens with seeded data.

Run:  python3 tests/visual_check.py
"""

import os
import sys

from playwright.sync_api import sync_playwright

from smoke_test import start_server

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "tests", "shots")
PORT = 8766
URL = f"http://127.0.0.1:{PORT}/"

SEED = """
(() => {
  const now = Date.now();
  const ops = ['add', 'sub', 'mul', 'div'];
  for (let i = 0; i < 48; i++) {
    const daysAgo = Math.floor(Math.random() * 27);
    const ts = now - daysAgo * 86400000 - Math.floor(Math.random() * 9 * 3600000);
    const score = 18 + Math.floor(Math.random() * 30) + Math.round((27 - daysAgo) * 0.5);
    const problems = [];
    let keys = 0;
    let errors = 0;
    let timeSum = 0;
    for (let j = 0; j < score; j++) {
      const op = ops[Math.floor(Math.random() * 4)];
      const t = 900 + Math.random() * 2600;
      const k = 2 + Math.floor(Math.random() * 3);
      const e = Math.random() < 0.18 ? 1 : 0;
      keys += k;
      errors += e;
      timeSum += t;
      problems.push({
        problem: '12 + 34',
        answer: 46,
        timeMs: Math.round(t),
        entry: ['1', '12'],
        op: op,
        keystrokes: k,
        errors: e,
        pasted: false,
        solved: true
      });
    }
    problems.push({
      problem: '7 x 8',
      answer: 56,
      timeMs: -1,
      entry: [],
      op: 'mul',
      keystrokes: 1,
      errors: 0,
      pasted: false,
      solved: false
    });
    ZT.store.addTest({
      id: 'seed' + i,
      ts: ts,
      duration: 120,
      score: score,
      solved: score,
      ops: {add: true, sub: true, mul: true, div: true},
      ranges: {add_left_min: 2, add_left_max: 100, add_right_min: 2, add_right_max: 100,
               mul_left_min: 2, mul_left_max: 12, mul_right_min: 2, mul_right_max: 100},
      keystrokes: keys,
      errors: errors,
      accuracy: ((keys - errors) / keys) * 100,
      qpm: score / 2,
      totalTimeMs: timeSum,
      avgMs: timeSum / score,
      consistency: 40 + Math.random() * 40,
      problems: problems
    });
  }
  return ZT.store.tests().length;
})()
"""


def main():
    os.makedirs(SHOTS, exist_ok=True)
    server = start_server(PORT)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            page = browser.new_page(viewport={"width": 1200, "height": 760})

            # --- this app's game screen ---
            page.goto(URL)
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(SHOTS, "app-start.png"))

            page.click("#setup-form button[type=submit]")
            page.wait_for_timeout(700)
            page.screenshot(path=os.path.join(SHOTS, "app-game.png"))

            # --- seeded modern pages ---
            page.goto(URL)
            page.wait_for_timeout(400)
            count = page.evaluate(SEED)
            print("seeded tests:", count)

            page.goto(URL + "#/stats")
            page.wait_for_timeout(900)
            page.screenshot(path=os.path.join(SHOTS, "app-stats.png"), full_page=True)

            page.goto(URL + "#/settings")
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(SHOTS, "app-settings.png"), full_page=True)

            # light theme
            page.select_option("#s-theme", "light")
            page.wait_for_timeout(400)
            page.goto(URL + "#/stats")
            page.wait_for_timeout(800)
            page.screenshot(path=os.path.join(SHOTS, "app-stats-light.png"), full_page=True)

            # op label sanity check
            labels = page.evaluate(
                """() => Array.from(document.querySelectorAll('#op-breakdown .op-name')).map(e => e.textContent.trim())"""
            )
            print("per operation labels:", labels)

            browser.close()
    finally:
        server.terminate()
    print("shots in", SHOTS)
    return 0


if __name__ == "__main__":
    sys.exit(main())
