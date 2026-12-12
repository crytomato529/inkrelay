"""Run with python tests/browser_smoke.py after installing Python Playwright and Chromium."""
from contextlib import contextmanager
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
FILES = frozenset("""
    index.html manifest.webmanifest icon-192.png icon-512.png range.svg mark.svg
    style.css cards.css desk.css inbox.css
    feeds.js core.js trends.js export.js revisions.js cards.js desk.js inbox.js
    app.js sw.js pwa.js
""".split())
TYPES = {
    ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
    ".html": "text/html; charset=utf-8", ".webmanifest": "application/manifest+json",
    ".png": "image/png",
}
HEADLINE = "示例话题 · 图书馆引进人工智能导览"
UPDATE = "示例话题 · 人工智能导览上线"
ORIGINAL = "第一段正文。\n\n## 阅读计划\n**每周**读一本书。"
VARIANT = "知乎独立版本。"
LIVE = "https://solarhell.github.io/hot-search-crawler/latest.json"


@contextmanager
def serve():
    """Only serve fixed application assets from a disposable loopback origin."""
    class Server(ThreadingHTTPServer):
        request_queue_size = 32

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            path = urlsplit(self.path).path
            name = path.removeprefix("/inkrelay/") or "index.html"
            if (self.headers.get("Host") != address or not path.startswith("/inkrelay/")
                    or name not in FILES or not (ROOT / name).is_file()):
                self.send_error(404)
                return
            data = (ROOT / name).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", TYPES[Path(name).suffix])
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                self.wfile.write(data)
            except ConnectionError:
                pass  # A navigation may cancel a pending request.

    with Server(("127.0.0.1", 0), Handler) as server:
        address = f"127.0.0.1:{server.server_port}"
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://{address}/inkrelay/"
        finally:
            server.shutdown()
            thread.join()


def network(route, base, fresh):
    if route.request.url.startswith(base):
        return route.continue_()
    if route.request.url == LIVE:
        items = [{"title": HEADLINE, "rank": 1, "url": "https://s.weibo.com/weibo?q=fixture"}]
        if fresh:
            items.append({"title": UPDATE, "rank": 2, "url": "https://s.weibo.com/weibo?q=new"})
        board = {
            "ok": True, "platform": "weibo", "fetched_at": datetime.now(timezone.utc).isoformat(),
            "items": items,
        }
        return route.fulfill(json={"boards": [board]}, headers={"Access-Control-Allow-Origin": "*"})
    route.abort("blockedbyclient")


# No extension or logged-in profile. Only a mock can observe the synthetic drafts.
MOCK = """
window.mockPosts = [];
window.mockUid = 'mock-a';
window.$syncer = {
  getAccounts(fn) {
    fn([{type:'weixin', title:'模拟公众号', uid:window.mockUid}, {type:'zhihu', title:'模拟知乎'}])
  },
  addTask(task, progress) {
    const type = task.accounts[0].type
    window.mockPosts.push({type, ...task.post})
    progress({accounts:[{type, status:'uploading'}]})
    progress({accounts:[{type, status:'done', editResp:{draftLink:'https://example.invalid/?token=mock-only'}}]})
  }
}
"""


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), page.url


def inbox(page):
    button = page.locator("#toolbar [data-act=inbox]")
    button.click()
    expect(page.locator(".ib-item")).to_contain_text(HEADLINE)
    expect(page.locator(".ib-new")).to_have_count(0)
    page.locator("[data-inbox=close]").click()
    page.locator("#toolbar [data-act=reload]").click()
    expect(page.locator(".story").filter(has_text=UPDATE)).to_have_count(1)
    expect(page.locator("#toolbar .spinning")).to_have_count(0)
    button.click()
    expect(page.locator(".ib-new")).to_contain_text(UPDATE)
    page.locator(".ib-new [data-inbox=read]").click()
    expect(page.locator(".ib-new")).to_have_count(0)
    page.locator("[data-inbox=close]").click()


def compose(page, mobile):
    story = page.locator(".story").filter(has_text=HEADLINE)
    expect(story).to_have_count(1)
    expect(page.locator("#toolbar .spinning")).to_have_count(0)
    fits(page)
    story.locator("[data-act=star]").click()
    nav = "#dock" if mobile else "#rail"
    page.locator(f'{nav} a[href="#saved"]').click()
    expect(page.locator(".records")).to_contain_text(HEADLINE)
    page.locator("[data-act=note]").click()
    page.locator("#note").fill("采访一位读者")
    page.locator("[data-act=saveNote]").click()
    page.locator("[data-act=use]").click()
    expect(page.locator("#title")).to_have_value(HEADLINE)
    expect(page.locator(".reference")).to_contain_text("采访一位读者")
    page.locator("#body").fill(ORIGINAL)
    fits(page)
    page.locator("[data-act=toSend]").click()
    page.locator("[data-act=version][data-key=zhihu]").click()
    page.locator("#body").fill(VARIANT)
    expect(page.locator("#fork")).to_contain_text("独立版本")
    page.locator("[data-act=version][data-key=weixin]").click()
    expect(page.locator("#body")).to_have_value(ORIGINAL)
    fits(page)


def mock_sync(page):
    # Keep the display name, switch the account ID between confirmation and submission.
    page.locator("[data-act=connect]").click()
    expect(page.locator("#modal")).to_contain_text("模拟公众号")
    assert page.evaluate("mockPosts.length") == 0
    page.evaluate("window.mockUid = 'mock-b'")
    page.locator("[data-act=submit]").click()
    expect(page.locator("#modal")).to_contain_text("账号已变化")
    assert page.evaluate("mockPosts.length") == 0
    page.locator("#modal .modal-foot [data-act=dismiss]").click()
    page.locator("[data-act=connect]").click()
    expect(page.locator("#modal")).to_contain_text("模拟公众号")
    page.locator("[data-act=submit]").click()
    expect(page.locator("#mtitle")).to_have_text("草稿同步结果")
    posts = page.evaluate("mockPosts")
    assert [p["type"] for p in posts] == ["weixin", "zhihu"]
    assert "<strong>每周</strong>" in posts[0]["content"]
    assert VARIANT in posts[1]["content"] and "阅读计划" not in posts[1]["content"]
    assert "mock-only" not in page.evaluate("JSON.stringify(localStorage)")
    page.locator("#modal .modal-foot [data-act=dismiss]").click()
    page.reload()
    page.locator("[data-act=connect]").click()
    expect(page.locator("#repeatOK")).to_be_visible()
    expect(page.locator("#repeatOK")).not_to_be_checked()
    page.locator("[data-act=submit]").click()
    expect(page.locator("#modal .problem")).to_be_visible()
    assert page.evaluate("mockPosts.length") == 0
    page.keyboard.press("Escape")


def backup_restore(page):
    page.locator("#rail [data-act=backup]").click()
    with page.expect_download() as download:
        page.locator("[data-act=download]").click()
    payload = download.value.path().read_bytes()
    backup = json.loads(payload)
    assert backup["drafts"][0]["overrides"]["zhihu"]["body"] == VARIANT
    assert "mock-only" not in str(backup)
    page.keyboard.press("Escape")
    page.locator("#body").fill("恢复时丢弃此更改")
    page.locator("#rail [data-act=backup]").click()
    page.locator("#restore").set_input_files({
        "name": "fixture.json", "mimeType": "application/json", "buffer": payload,
    })
    page.locator("[data-act=restoreNow]").click()
    page.locator('#rail a[href="#drafts"]').click()
    page.locator(".records [data-act=edit]").click()
    expect(page.locator("#body")).to_have_value(ORIGINAL)
    page.locator("[data-act=toSend]").click()
    page.locator("[data-act=version][data-key=zhihu]").click()
    expect(page.locator("#body")).to_have_value(VARIANT)


def stale_links(page, base):
    # An explicit ID absent after a deletion/restore must not open a different draft.
    for route in ("edit", "send"):
        page.goto(base + "#" + route + "/missing-id")
        expect(page).to_have_url(base + "#drafts")
        expect(page.locator(".records")).to_contain_text(HEADLINE)
        expect(page.locator("#body, [data-act=connect]")).to_have_count(0)


def offline(page, base):
    expect(page.locator("#local")).to_contain_text("离线可用")
    # A fulfilled Playwright route can still return data in offline mode.
    page.context.route("**/*", lambda route: route.abort("internetdisconnected"))
    page.context.set_offline(True)
    response = page.goto(base + "?offline=1#home")
    assert response.from_service_worker
    story = page.locator(".board").filter(has_text=HEADLINE)
    expect(story).to_contain_text("缓存")
    page.goto(base + "#drafts")
    page.locator(".records [data-act=edit]").click()
    expect(page.locator("#body")).to_have_value(ORIGINAL)
    page.locator("#body").fill("离线改稿")
    assert page.reload().from_service_worker
    expect(page.locator("#body")).to_have_value("离线改稿")


def run(browser, base, mobile):
    viewport = dict(width=390, height=844) if mobile else dict(width=1366, height=850)
    context = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
    try:
        fresh = False
        context.route("**/*", lambda route: network(route, base, fresh))
        context.add_init_script(MOCK)
        page = context.new_page()
        page.set_default_timeout(6000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(base)
        expect(page.locator(".story").filter(has_text=HEADLINE)).to_have_count(1)
        expect(page.locator("#toolbar .spinning")).to_have_count(0)
        fresh = True
        inbox(page)
        compose(page, mobile)
        if not mobile:
            mock_sync(page)
            backup_restore(page)
        stale_links(page, base)
        offline(page, base)
        assert not errors, errors
        print("OK", "mobile" if mobile else "desktop")
    finally:
        context.close()


if __name__ == "__main__":
    with serve() as origin, sync_playwright() as playwright:
        chromium = playwright.chromium.launch(args=[
            "--no-proxy-server", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
        ])
        try:
            run(chromium, origin, False)
            run(chromium, origin, True)
        finally:
            chromium.close()
