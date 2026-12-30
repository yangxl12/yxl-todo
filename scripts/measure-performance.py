"""Measure the production build in a fresh Chromium profile, without timing assertions."""
import functools
import runpy
import statistics
import sys
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

suite = runpy.run_path(str(Path(__file__).with_name("test-browser.py")))
folder = suite["ROOT"] / (sys.argv[1] if len(sys.argv) > 1 else "dist")
runs = int(sys.argv[2]) if len(sys.argv) > 2 else 3
if runs < 1 or not (folder / "index.html").is_file():
    sys.exit("Usage: python scripts/measure-performance.py [build-directory] [positive-run-count]")

# Generate the fixture inside the browser so that large strings do not have to
# travel over the automation protocol. The first page includes long checklists.
seed = """async data => {
  const block = "## 计划\\n\\n**目标**与普通文字、[链接](https://example.com)和 `code`。\\n\\n- [ ] 下一步\\n- [x] 已完成\\n\\n";
  for (let i = 0; i < 3000; i++) {
    const text = "念头 " + i + "\\n\\n" + (i < 30 && i % 3 === 0
      ? "- [ ] 清单任务\\n".repeat(180) : block.repeat(18));
    const time = 1740000000000 - i * 3600000;
    data.ideas.push({ id: "i" + i, text, tags: ["标签" + (i % 50)], pinned: false,
      pinnedAt: null, updatedAt: time, createdAt: time });
  }
  for (let i = 0; i < 100; i++) {
    const tasks = Array.from({ length: 25 }, (_, j) => ({
      id: "t" + j, title: "任务 " + j, done: false, createdAt: 1, updatedAt: 1,
      completedAt: null, dueDate: null, priority: "normal"
    }));
    data.goals.push({ id: "g" + i, title: "目标 " + i, why: "", domain: "life",
      createdAt: 1, updatedAt: 1, dueDate: null, tasks });
  }
  await (""" + suite["SEED_DB"] + """)(data);
}"""

observe = """
window.metrics = {stateReads: 0, longestStartupTaskMs: 0};
new PerformanceObserver(list => {
  for (const task of list.getEntries()) {
    if (task.startTime < (metrics.firstPageMs ?? Infinity)) {
      metrics.longestStartupTaskMs = Math.max(metrics.longestStartupTaskMs, task.duration);
    }
  }
}).observe({type: "longtask", buffered: true});
window.measure = (key, selector, start = performance.now()) => {
  const observer = new MutationObserver(() => {
    if (!document.querySelector(selector)) return;
    observer.disconnect();
    metrics[key] = performance.now() - start;
  });
  observer.observe(document, {childList: true, subtree: true});
};
measure("firstCardMs", ".idea-card", 0);
measure("firstPageMs", ".idea-card:nth-child(30)", 0);
const get = IDBObjectStore.prototype.get;
IDBObjectStore.prototype.get = function(key) {
  if (key === "app-state") metrics.stateReads++;
  return get.call(this, key);
};
"""


def sample(browser, url):
    context = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                                  has_touch=True, reduced_motion="reduce", service_workers="block")
    page = context.new_page()
    page.goto(url + "robots.txt")
    page.evaluate(seed, suite["library"]())
    context.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": 4})
    page.add_init_script(observe)
    page.goto(url + "#/ideas")
    page.wait_for_function("metrics.firstPageMs > 0")
    page.evaluate("metrics.cardNodes = document.querySelectorAll('.idea-card *').length")
    page.locator("#global-search-trigger").click()
    field = page.get_by_role("searchbox")
    field.evaluate("""el => el.addEventListener("input", () =>
      measure("searchMs", ".search-group:not(.search-recent) .search-result"), {once: true})""")
    field.fill("目标")
    page.wait_for_function("metrics.searchMs > 0")
    page.locator(".search-close").click()
    page.locator("dialog[open]").wait_for(state="hidden")
    page.evaluate("""() => {
      measure("archiveMs", ".archive-row");
      document.querySelector(".bottom-nav .nav-item-archive").click();
    }""")
    page.wait_for_function("metrics.archiveMs > 0")
    page.evaluate("metrics.archiveRows = document.querySelectorAll('.archive-row').length")
    page.evaluate("""() => {
      measure("goalsMs", ".goal-card");
      document.querySelector(".bottom-nav .nav-item-goals").click();
    }""")
    page.locator(".goal-item").nth(29).wait_for(state="attached")
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    page.evaluate("""() => {
      metrics.stateReads = 0;
      const start = performance.now();
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, value) {
        if (key === "shiyan:committed") metrics.toggleToSaveMs = performance.now() - start;
        return set.call(this, key, value);
      };
      document.querySelector(".task-check").click();
      requestAnimationFrame(() => metrics.toggleFrameMs = performance.now() - start);
    }""")
    page.wait_for_function("metrics.toggleToSaveMs > 0 && metrics.toggleFrameMs > 0")
    result = page.evaluate("metrics")
    context.close()
    return result


handler = functools.partial(suite["Handler"], directory=folder)
with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as playwright:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = playwright.chromium.launch()
    samples = []
    for _ in range(runs):
        row = sample(browser, f"http://127.0.0.1:{server.server_port}{suite['BASE_PATH']}")
        samples.append(row)
        print({key: round(value, 1) for key, value in row.items()}, flush=True)
    print("Median", {key: round(statistics.median(row[key] for row in samples), 1) for key in samples[0]})
    browser.close()
    server.shutdown()
