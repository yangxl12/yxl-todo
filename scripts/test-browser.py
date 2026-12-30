import functools
import json
import threading
import unittest
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BASE_PATH = "/yxl-todo/"
FALLBACK_KEY = "shiyan:state-fallback"

FAULTS = """
window.faults = {};
window.puts = 0;
const transaction = IDBDatabase.prototype.transaction;
const put = IDBObjectStore.prototype.put;
const setItem = Storage.prototype.setItem;
IDBDatabase.prototype.transaction = function (name, mode, ...rest) {
  if (mode === 'readonly' && (faults.read ?? window.initialFaults?.read)) throw new Error('Injected read failure');
  if (mode === 'readwrite' && faults.write) throw new Error('Injected write failure');
  return transaction.call(this, name, mode, ...rest);
};
IDBObjectStore.prototype.put = function (...args) {
  if (args[1] === 'app-state') window.puts++;
  return put.apply(this, args);
};
Storage.prototype.setItem = function (key, value) {
  if (key === 'shiyan:state-fallback' && faults.fallback) throw new Error('Injected fallback failure');
  return setItem.call(this, key, value);
};
window.addEventListener('storage', (event) => {
  if (faults.ignoreChanges && event.key === 'shiyan:committed') event.stopImmediatePropagation();
}, { capture: true });
"""

READ_DB = """
(mode) => new Promise((resolve, reject) => {
  const request = indexedDB.open('shiyan-local');
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const db = request.result;
    const transaction = db.transaction('journal', 'readonly');
    const get = transaction.objectStore('journal').get('app-state');
    get.onsuccess = () => { db.close(); resolve(mode === 'raw' ? get.result : (get.result?.data ?? get.result)); };
    get.onerror = () => reject(get.error);
  };
})
"""

SEED_DB = """
(data) => new Promise((resolve, reject) => {
  const request = indexedDB.open('shiyan-local', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('journal');
  request.onsuccess = () => {
    const db = request.result;
    const transaction = db.transaction('journal', 'readwrite');
    transaction.objectStore('journal').put(data, 'app-state');
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onabort = () => reject(transaction.error);
  };
  request.onerror = () => reject(request.error);
})
"""


def idea(text, record_id="note"):
    return dict(id=record_id, text=text, tags=[], pinned=False, pinnedAt=None, createdAt=1, updatedAt=1)


def library(*ideas, key="", goals=None):
    return dict(version=1, ideas=list(ideas), goals=goals or [], favorites=[], trash=[],
                prefs=dict(apiKey=key, model="deepseek-flash", theme="system", ideaSort="recent", goalSort="due"))


class Handler(SimpleHTTPRequestHandler):
    extra_worker = None

    def translate_path(self, path):
        if path.split("?")[0].startswith(BASE_PATH):
            path = "/" + path[len(BASE_PATH):]
        return super().translate_path(path)

    def do_GET(self):
        if self.path.split("?")[0] == BASE_PATH + "sw.js" and self.extra_worker:
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(self.extra_worker)
        else:
            super().do_GET()

    def log_message(self, *_args):
        pass


class BrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(
            ("127.0.0.1", 0), functools.partial(Handler, directory=ROOT / "dist"))
        cls.server_thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.server_thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}{BASE_PATH}"
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(headless=True)

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.server_thread.join()

    def setUp(self):
        self.context = self.browser.new_context(timezone_id="Asia/Shanghai")
        self.addCleanup(self.context.close)
        self.context.add_init_script(FAULTS)
        self.page = self.context.new_page()

    def open_app(self, page=None, tab="ideas"):
        page = page or self.page
        page.goto(self.base + "#/" + tab)
        expect(page.get_by_role("main")).to_be_visible()
        page.wait_for_load_state("networkidle")

    def seed(self, data, fallback=None):
        # Navigate to a same-origin resource without mounting the app.
        self.page.goto(self.base + "robots.txt")
        self.page.evaluate(SEED_DB, data)
        if fallback is not None:
            self.page.evaluate("(data) => localStorage.setItem('shiyan:state-fallback', JSON.stringify(data))", fallback)

    def create_idea(self, text, page=None):
        page = page or self.page
        page.get_by_role("button", name="新增念头", exact=True).click()
        # A new thought gets its own page; the same page a saved thought opens.
        expect(page.get_by_role("textbox", name="念头正文")).to_be_visible()
        page.get_by_role("textbox", name="念头正文").fill(text)
        page.get_by_role("button", name="完成", exact=True).click()
        expect(page.get_by_text(text, exact=True)).to_be_visible()

    def settings(self):
        self.page.get_by_role("button", name="打开设置").click()
        return self.page.get_by_role("dialog", name="设置", exact=True)

    def search_dialog(self):
        self.page.get_by_role("button", name="全局搜索", exact=True).click()
        return self.page.get_by_role("dialog", name="全局搜索", exact=True)

    def upload(self, data, version=1):
        payload = json.dumps(dict(app="shiyan", version=version, data=data), ensure_ascii=False).encode("utf-8")
        self.page.locator('input[type="file"]').set_input_files(
            {"name": "backup.json", "mimeType": "application/json", "buffer": payload})

    def test_idea_card_copies_full_text_without_opening(self):
        self.page.set_viewport_size({"width": 320, "height": 680})
        self.context.grant_permissions(["clipboard-read", "clipboard-write"])
        text = "\n".join(f"第 {line} 行念头" for line in range(1, 9))
        note = idea(text)
        note["tags"] = ["示例标签"]
        self.seed(library(note, idea("另一则念头", "other")))
        self.open_app()

        card = self.page.locator(".idea-card").filter(has_text="第 1 行念头")
        copy = card.locator(".idea-card-trash + .idea-card-copy")
        expect(copy).to_have_accessible_name("复制念头：" + text[:30])
        copy.click()

        expect(self.page.get_by_role("status").get_by_text("已复制念头")).to_be_visible()
        clipboard_text = self.page.evaluate("navigator.clipboard.readText()")
        self.assertEqual(clipboard_text.replace("\r\n", "\n"), text)
        expect(self.page.locator(".idea-card")).to_have_count(2)
        expect(self.page.get_by_role("textbox", name="念头正文")).to_have_count(0)

    def test_idea_card_actions_and_detail_layout_stay_compact(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        updated = 1796719440000  # 2026-12-08 16:44 in the test context
        note = dict(idea("一则已经置顶的念头"), pinned=True, pinnedAt=updated, updatedAt=updated)
        self.seed(library(note))
        for width in (320, 1280):
            with self.subTest(width=width):
                page.set_viewport_size({"width": width, "height": 680})
                self.open_app()
                actions = page.locator(".idea-card-actions")
                self.assertLess(actions.bounding_box()["height"], 44)
                actions.get_by_role("button", name="打开念头：", exact=False).click()
                content = page.locator(".idea-page-content")
                editor = page.get_by_role("textbox", name="念头正文")
                bar = page.locator(".idea-page-bar")
                expect(bar).to_be_visible()
                toolbar = bar.locator(".idea-page-tools")
                for index, label in enumerate(("撤销", "重做", "画画")):
                    button = toolbar.get_by_role("button").nth(index)
                    expect(button).to_have_accessible_name(label)
                    expect(button).to_have_text("")
                self.assertTrue(bar.evaluate("""bar => {
                    const [tools, done] = bar.children;
                    return tools.lastElementChild.getBoundingClientRect().right <= done.getBoundingClientRect().left
                        && bar.scrollWidth <= bar.clientWidth;
                }"""))
                expect(content).to_have_css("background-color", "rgba(0, 0, 0, 0)")
                expect(content).to_have_css("border-top-width", "0px")
                expect(content).to_have_css("box-shadow", "none")
                editor_box = editor.bounding_box()
                self.assertAlmostEqual(
                    editor_box["width"], content.bounding_box()["width"], delta=2)

                meta = page.locator(".idea-page-meta")
                meta_box = meta.bounding_box()
                self.assertLessEqual(editor_box["y"] - meta_box["y"] - meta_box["height"], 12)
                timestamp = meta.locator("time")
                expect(timestamp).to_have_text("2026-12-08 16:44")
                expect(meta.locator("time")).to_have_count(1)
                expect(meta.get_by_role("img", name="已置顶")).to_be_visible()
                self.assertTrue(meta.evaluate("row => row.scrollWidth <= row.clientWidth"))
                self.assertTrue(meta.evaluate("""row => {
                    const center = element => {
                        const { top, height } = element.getBoundingClientRect();
                        return top + height / 2;
                    };
                    return [...row.children].every(element => Math.abs(center(element) - center(row.firstElementChild)) < 1);
                }"""))

    def test_idea_detail_history_and_copy_follow_current_edits(self):
        page = self.page
        self.context.grant_permissions(["clipboard-read", "clipboard-write"])
        markdown = "## 写作提纲\n\n**第一步**。"
        self.seed(library(idea(markdown)))
        self.open_app()
        page.get_by_role("button", name="打开念头：", exact=False).click()
        editor = page.get_by_role("textbox", name="念头正文")
        undo = page.get_by_role("button", name="撤销", exact=True)
        redo = page.get_by_role("button", name="重做", exact=True)
        copy = page.get_by_role("button", name="复制念头", exact=True)
        expect(undo).to_be_disabled()
        expect(redo).to_be_disabled()
        expect(editor.locator("strong")).to_have_text("第一步")
        editor.press("ControlOrMeta+End")
        page.keyboard.insert_text("详细记录")
        undo.click()
        expect(editor).not_to_contain_text("详细记录")
        expect(undo).to_be_disabled()
        redo.click()
        expect(editor).to_contain_text("详细记录")
        expect(redo).to_be_disabled()
        page.get_by_role("button", name="更多念头操作").click()
        copy.click()
        copied = page.evaluate("navigator.clipboard.readText()").replace("\r\n", "\n")
        self.assertEqual(copied, markdown + "详细记录")

        page.get_by_role("button", name="源码", exact=True).click()
        expect(editor).to_have_value(copied)
        expect(undo).to_be_disabled()
        expect(redo).to_be_disabled()
        editor.press("ControlOrMeta+End")
        page.keyboard.insert_text("\n\n补充")
        editor.press("ControlOrMeta+z")
        expect(editor).to_have_value(copied)
        redo.click()
        expect(editor).to_have_value(copied + "\n\n补充")
        undo.click()
        expect(editor).to_have_value(copied)
        page.keyboard.insert_text("\n\n改写")
        expect(redo).to_be_disabled()
        page.get_by_role("button", name="完成", exact=True).click()
        page.reload()
        expect(page.locator(".idea-card")).to_contain_text("改写")

    def test_drawing_touch_palette_and_persistence(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        page.get_by_role("button", name="画画", exact=True).click()
        dialog = page.get_by_role("dialog", name="画画", exact=True)
        button = lambda label: dialog.get_by_role("button", name=label, exact=True)
        surface = dialog.locator("canvas[data-tool]")
        self.assertGreater(surface.bounding_box()["height"], 710)
        button("马克笔").click()
        expect(dialog.locator(".drawing-colors button[aria-pressed]")).to_have_count(28)
        expect(dialog.locator(".drawing-widths button")).to_have_count(8)
        self.assertEqual(button("黑色").bounding_box()["y"], button("收起调色板").bounding_box()["y"])
        button("绿色").click()
        button("粗细 6").click()
        session = self.context.new_cdp_session(page)
        session.send("Emulation.setTouchEmulationEnabled", {"enabled": True})

        def touch(event, *points):
            session.send("Input.dispatchTouchEvent", {
                "type": "touch" + event,
                "touchPoints": [dict(x=x, y=y, id=i) for i, (x, y) in enumerate(points)],
            })

        touch("Start", (50, 150))
        touch("Move", (200, 150))
        touch("End")
        expect(button("撤销")).to_be_enabled()
        expect(button("收起调色板")).to_have_count(0)
        touch("Start", (110, 300), (220, 300))
        touch("Move", (80, 320), (250, 320))
        touch("End")
        button("保存并返回").click()
        expect(page.get_by_role("button", name="编辑画作")).to_be_visible()
        page.get_by_role("button", name="完成", exact=True).click()
        expect(page.locator(".idea-card .drawing-preview")).to_be_visible()
        page.reload()
        page.get_by_role("button", name="打开念头：手绘念头").click()
        drawing = page.evaluate(READ_DB)["ideas"][0]["drawing"]
        self.assertEqual(len(drawing), 1)
        self.assertEqual([drawing[0][field] for field in ("tool", "width", "color")], ["marker", 16, "#00c853"])
        page.get_by_role("button", name="编辑画作").click()
        button("橡皮擦").click()
        button("清空画布").click()
        button("保存并返回").click()
        page.get_by_role("button", name="继续画").click()
        button("撤销").click()
        button("保存并返回").click()
        expect(page.get_by_role("button", name="编辑画作")).to_be_visible()

    def test_drawing_transform_erase_history_and_export(self):
        page = self.page
        self.seed(library(idea("画好之后保留正文")))
        self.open_app()
        page.locator(".idea-card-open").click()
        page.get_by_role("button", name="画画", exact=True).click()
        dialog = page.get_by_role("dialog", name="画画", exact=True)
        button = lambda label: dialog.get_by_role("button", name=label, exact=True)
        surface = dialog.locator("canvas[data-tool]")
        box = surface.bounding_box()

        def drag(x, y, dx, dy):
            page.mouse.move(x + box["x"], y + box["y"])
            page.mouse.down()
            page.mouse.move(x + dx + box["x"], y + dy + box["y"], steps=5)
            page.mouse.up()

        drag(100, 100, 120, 80)
        button("选择").click()
        drag(60, 60, 200, 160)
        expect(button("删除选中笔画")).to_be_visible()
        drag(160, 140, 100, 20)
        drag(324, 204, 60, 40)
        drag(290, 84, 100, 96)
        button("保存并返回").click()
        expect(page.get_by_label("已保存到本机")).to_be_visible()
        points = page.evaluate(READ_DB)["ideas"][0]["drawing"][0]["points"]
        self.assertAlmostEqual(points[0], 349, delta=6)
        self.assertAlmostEqual(points[1], 91, delta=6)
        self.assertAlmostEqual(points[-3], 231, delta=6)
        self.assertAlmostEqual(points[-2], 269, delta=6)
        page.get_by_role("button", name="编辑画作").click()
        button("更多画画操作").click()
        with page.expect_download() as download:
            page.get_by_role("button", name="导出图片").click()
        self.assertTrue(download.value.path().read_bytes().startswith(b"\x89PNG"))
        expect(page.get_by_role("dialog", name="画画操作", exact=True)).to_have_count(0)
        page.keyboard.press("ControlOrMeta+a")
        expect(button("删除选中笔画")).to_be_visible()
        page.keyboard.press("Delete")
        expect(button("撤销")).to_be_enabled()
        page.keyboard.press("ControlOrMeta+z")
        expect(button("重做")).to_be_enabled()
        page.keyboard.down("Space")
        drag(80, 80, 20, 0)
        page.keyboard.up("Space")
        expect(dialog).to_be_visible()
        expect(button("重做")).to_be_enabled()
        button("橡皮擦").click()
        drag(box["width"] / 2 - 50, box["height"] / 2, 100, 0)
        expect(button("重做")).to_be_disabled()
        button("保存并返回").click()
        expect(page.locator(".drawing-preview")).to_have_count(0)
        page.reload()
        expect(page.get_by_role("textbox", name="念头正文")).to_have_text("画好之后保留正文")
        expect(page.locator(".drawing-preview")).to_have_count(0)

    def test_idea_images_survive_edit_preview_and_reload(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        with page.expect_file_chooser() as chooser:
            page.get_by_role("button", name="上传图片").click()
        chooser.value.set_files([ROOT / "public/pwa-192x192.png", ROOT / "public/favicon-32.png"])
        photos = page.locator(".idea-thumbnail img")
        expect(photos).to_have_count(2)
        expect(page.get_by_role("button", name="AI 润色")).to_be_disabled()
        done = page.get_by_role("button", name="完成", exact=True)
        done.click()
        expect(page.locator(".idea-card")).to_be_visible()
        page.reload()
        expect(photos).to_have_count(2)
        photos.first.click()
        viewer = page.get_by_role("dialog", name="图片预览")
        expect(viewer.get_by_role("img")).to_have_attribute("alt", "念头配图 1")
        page.keyboard.press("ArrowRight")
        expect(viewer.get_by_role("img")).to_have_attribute("alt", "念头配图 2")
        page.keyboard.press("Escape")
        page.locator(".idea-card-open").click()
        page.get_by_role("button", name="移除第 1 张图片").click()
        expect(photos).to_have_count(1)
        page.get_by_role("textbox", name="念头正文").fill("再补一句")
        page.get_by_role("button", name="源码").click()
        expect(page.get_by_role("textbox", name="念头正文")).to_have_value("再补一句")
        page.locator('input[aria-label="选择念头图片"]').set_input_files({
            "name": "photo.PNG", "mimeType": "", "buffer": (ROOT / "public/pwa-192x192.png").read_bytes(),
        })
        expect(photos).to_have_count(2)
        done.click()
        expect(page.locator(".idea-card-text")).to_have_text("再补一句")
        page.reload()
        expect(photos).to_have_count(2)
        self.assertEqual(photos.evaluate_all("async imgs => Promise.all(imgs.map(async img => {"
                                             "await img.decode(); return img.naturalWidth }))"), [32, 192])
        note = page.evaluate(READ_DB)["ideas"][0]
        self.assertEqual(note["text"], "再补一句")
        self.assertEqual(len(note["images"]), 2)

    def test_idea_image_batch_shows_progress_while_editing_on_mobile(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        picker = page.locator('input[aria-label="选择念头图片"]')
        # Pause the second photo without depending on how fast this machine encodes JPEGs.
        picker.evaluate("""async picker => {
            const send = Worker.prototype.postMessage
            Worker.prototype.postMessage = function (file, ...args) {
                if (file?.name === '2.jpg') {
                    window.resumePhotos = () => send.call(this, file, ...args)
                } else send.call(this, file, ...args)
            }
            const files = new DataTransfer()
            const canvas = document.createElement('canvas')
            for (let i = 1; i <= 4; i++) {
                canvas.width = 4032
                canvas.height = 3024 - 504 * (i - 1)
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg'))
                files.items.add(new File([blob], i + '.jpg', { type: blob.type }))
            }
            picker.files = files.files
            picker.dispatchEvent(new Event('change', { bubbles: true }))
        }""")
        progress = page.locator(".idea-page-bar").get_by_role("status")
        expect(progress).to_contain_text("2 / 4")
        expect(progress).to_be_in_viewport()
        expect(progress.locator("span")).to_be_visible()
        expect(page.locator(".idea-photo-pending")).to_have_count(3)
        photos = page.locator(".idea-thumbnail img")
        expect(photos).to_have_count(1)
        self.assertEqual(page.evaluate("window.puts"), 0)
        done = page.get_by_role("button", name="完成", exact=True)
        expect(done).to_be_disabled()
        page.get_by_role("textbox", name="念头正文").fill("边加照片边写")
        page.evaluate("resumePhotos()")
        expect(photos).to_have_count(4)
        expect(progress).to_have_count(0)
        expect(done).to_be_enabled()
        expect(page.get_by_role("img", name="已保存到本机")).to_be_visible()
        self.assertEqual(photos.evaluate_all("""imgs => Promise.all(imgs.map(async img => {
            await img.decode()
            return [img.naturalWidth, img.naturalHeight]
        }))"""), [[2200, 1650], [2200, 1375], [2200, 1100], [2200, 825]])
        note = page.evaluate(READ_DB)["ideas"][0]
        self.assertEqual(note["text"], "边加照片边写")
        self.assertEqual(len(note["images"]), 4)

    def test_idea_image_batch_without_worker_keeps_valid_files(self):
        page = self.page
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        page.evaluate("window.OffscreenCanvas = undefined")
        picker = page.locator('input[aria-label="选择念头图片"]')
        picker.set_input_files([
            {"name": "first.png", "mimeType": "image/png", "buffer": (ROOT / "public/favicon-32.png").read_bytes()},
            {"name": "broken.jpg", "mimeType": "image/jpeg", "buffer": b"broken"},
            {"name": "last.png", "mimeType": "image/png", "buffer": (ROOT / "public/pwa-192x192.png").read_bytes()},
        ])
        expect(page.get_by_role("alert")).to_contain_text("已添加 2 张，1 张未添加。无法读取图片")
        expect(page.get_by_role("img", name="已保存到本机")).to_be_visible()
        expect(page.locator(".idea-thumbnail img")).to_have_count(2)
        self.assertEqual(page.evaluate("window.puts"), 1)

    def test_idea_image_paste_drop_and_compression_limits(self):
        page = self.page
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        editor = page.get_by_role("textbox", name="念头正文")
        editor.fill("保留正文")
        transfer = """async (editor, type) => {
            const canvas = document.createElement('canvas')
            canvas.width = 3000
            canvas.height = 1500
            const ctx = canvas.getContext('2d')
            if (type === 'paste') {
                const pixels = ctx.createImageData(canvas.width, canvas.height)
                for (let i = 0; i < pixels.data.length; i += 4) {
                    pixels.data[i] = pixels.data[i+1] = pixels.data[i+2] = 255 * Math.random()
                    pixels.data[i+3] = 255
                }
                ctx.putImageData(pixels, 0, 0)
            }
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
            const files = new DataTransfer()
            files.items.add(new File([blob], 'photo.png', { type: blob.type }))
            const options = { bubbles: true, cancelable: true }
            editor.dispatchEvent(type === 'paste'
                ? new ClipboardEvent(type, {...options, clipboardData: files})
                : new DragEvent(type, {...options, dataTransfer: files}))
            return blob.size
        }"""
        photos = page.locator(".idea-thumbnail img")
        self.assertGreater(editor.evaluate(transfer, "paste"), 384 * 1024)
        expect(photos).to_have_count(1, timeout=15000)
        self.assertLess(editor.evaluate(transfer, "drop"), 384 * 1024)
        expect(photos).to_have_count(2)
        dimensions = photos.evaluate_all("""async imgs => Promise.all(imgs.map(async img => {
            await img.decode()
            return [img.naturalWidth, img.naturalHeight, atob(img.src.split(',')[1]).length]
        }))""")
        for width, height, size in dimensions:
            self.assertLessEqual(width, 2200)
            self.assertAlmostEqual(width / height, 2, delta=0.01)
            self.assertLessEqual(size, 384 * 1024)
        self.assertEqual(dimensions[1][0], 2200)
        expect(editor).to_have_text("保留正文")
        picker = page.locator('input[aria-label="选择念头图片"]')
        picker.set_input_files({"name": "broken.png", "mimeType": "image/png", "buffer": b"broken"})
        expect(page.get_by_role("alert")).to_contain_text("无法读取图片")
        picker.set_input_files([ROOT / "public/favicon-32.png"] * 8)
        expect(page.get_by_role("alert")).to_contain_text("最多添加 9 张")
        expect(photos).to_have_count(2)

    def test_undo_first_idea_edit_leaves_no_card_and_can_be_redone(self):
        page = self.page
        self.open_app()
        for should_redo in (False, True):
            page.get_by_role("button", name="新增念头", exact=True).click()
            editor = page.get_by_role("textbox", name="念头正文")
            editor.fill("一则新念头")
            page.get_by_role("button", name="撤销", exact=True).click()
            expect(editor).to_have_text("")
            page.get_by_role("button", name="更多念头操作").click()
            expect(page.get_by_role("button", name="复制念头", exact=True)).to_be_disabled()
            page.keyboard.press("Escape")
            if should_redo:
                page.get_by_role("button", name="重做", exact=True).click()
                expect(editor).to_have_text("一则新念头")
            page.get_by_role("button", name="完成", exact=True).click()
            expect(page.locator(".idea-card")).to_have_count(int(should_redo))

    def test_idea_markdown_renders_while_typing_and_survives_reload(self):
        page = self.page
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        editor = page.get_by_role("textbox", name="念头正文")
        expect(editor).to_be_focused()
        editor.press_sequentially("# ")
        page.keyboard.insert_text("写作提纲")
        expect(editor.get_by_role("heading", name="写作提纲", level=1)).to_be_visible()
        editor.press("Enter")
        editor.press_sequentially("**")
        page.keyboard.insert_text("第一步")
        editor.press_sequentially("**")
        expect(editor.locator("strong")).to_have_text("第一步")
        editor.press("ControlOrMeta+z")
        expect(editor.locator("strong")).to_have_count(0)
        editor.press("ControlOrMeta+Shift+z")
        expect(editor.locator("strong")).to_have_text("第一步")
        # Exercise the browser's composition event path without a system IME.
        editor.press("Enter")
        cdp = self.context.new_cdp_session(page)
        cdp.send("Input.imeSetComposition", {"text": "ri", "selectionStart": 2, "selectionEnd": 2})
        cdp.send("Input.insertText", {"text": "日志"})
        expect(editor).to_contain_text("日志")
        editor.press("ControlOrMeta+Enter")

        card = page.locator(".idea-card")
        expect(card.get_by_role("heading", name="写作提纲", level=1)).to_be_visible()
        expect(card.locator("strong")).to_have_text("第一步")
        page.reload()
        card.get_by_role("button", name="打开念头：", exact=False).click()
        expect(editor.get_by_role("heading", name="写作提纲")).to_be_visible()
        expect(editor).to_contain_text("日志")
        page.get_by_role("button", name="源码").click()
        expect(editor).to_have_value("# 写作提纲\n\n**第一步**\n\n日志")

    def test_idea_markdown_source_roundtrip_and_rich_blocks(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        markdown = (
            "记录\n\n> 原样保留\n\n"
            "- [ ] 未完成\n\n"
            "| 项目 | 日期 |\n| --- | ---: |\n| 写作 | 周一 |\n\n"
            "```js\nconst question = 1;\n```\n\n"
            "末行\n另起一行"
        )
        self.seed(library(idea(markdown), idea("[参考](https://example.com) 和 ~~删除线~~\n\n<br />\n\n末尾", "link")))
        self.open_app()
        card = page.locator(".idea-card").filter(has_text="参考")
        expect(card.locator("del")).to_have_text("删除线")
        expect(card.locator(".idea-markdown br")).to_have_count(1)
        expect(card.get_by_role("link", name="参考")).to_have_attribute("href", "https://example.com")
        page.get_by_role("button", name="打开念头：记录", exact=False).click()
        editor = page.get_by_role("textbox", name="念头正文")
        expect(editor.locator("blockquote")).to_have_text("原样保留")
        expect(editor.get_by_role("cell", name="周一")).to_be_visible()
        expect(editor.locator(".cm-content")).to_have_text("const question = 1;")
        expect(editor.locator('br[data-is-inline="true"]')).to_have_count(1)
        source = page.get_by_role("button", name="源码")
        source.click()
        expect(editor).to_have_value(markdown)
        editor.fill(markdown.replace("周一", "周二"))
        source.click()
        expect(editor.get_by_role("cell", name="周二")).to_be_visible()
        expect(editor.locator(".milkdown-table-block")).to_be_visible()
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        editor.locator("li .label.unchecked").click()
        source.click()
        expect(editor).to_have_value(markdown.replace("周一", "周二").replace("- [ ]", "- [x]"))

    def test_chinese_reading_width_and_editor_heading_spacing(self):
        page = self.page
        page.set_viewport_size({"width": 1366, "height": 860})
        markdown = "# 用15分钟记录声音\n\n" + "用Markdown记录第1次练习。" * 12 + "\n\n## 录音\n\n回听。"
        data = library(idea(markdown))
        data["chats"] = [dict(id="reading", messages=[
            dict(id="q", role="user", content="如何开始？"),
            dict(id="a", role="assistant", content=markdown),
        ])]
        self.seed(data)
        self.open_app()

        def check_prose(content):
            expect(content.locator("h1")).to_have_text("用15分钟记录声音")
            width = content.evaluate("el => el.clientWidth / parseFloat(getComputedStyle(el).fontSize)")
            self.assertLessEqual(width, 40.5)
            self.assertGreater(width, 32)
            self.assertTrue(content.locator("h2").evaluate("""el =>
                parseFloat(getComputedStyle(el).marginTop) >
                parseFloat(getComputedStyle(el.nextElementSibling).marginTop)"""))

        check_prose(page.locator(".idea-markdown"))
        expect(page.locator(".idea-card-meta time")).to_have_css("font-variant-numeric", "tabular-nums")
        page.locator(".idea-card-open").click()
        editor = page.locator(".ProseMirror")
        check_prose(editor)
        editor.blur()
        expect(editor.locator("h1")).to_have_css("margin-top", "0px")
        editor.focus()
        expect(editor.locator("h1")).to_have_css("margin-top", "0px")
        page.get_by_role("button", name="源码").click()
        expect(page.locator(".idea-page-source")).to_have_value(markdown)
        self.open_app(tab="ai/reading")
        check_prose(page.locator(".chat-markdown"))

    def test_wide_tables_scroll_inside_the_note_on_mobile(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        markdown = (
            "| 星期 | 地点 | 天气 | 标题 | 时长 | 设备 |\n"
            "| --- | --- | --- | --- | --- | --- |\n"
            "| 周一 | 桥下 | 晴天 | 渡轮 | 30秒 | 手机 |"
        )
        self.seed(library(idea(markdown)))
        self.open_app()

        def check_table(table):
            expect(table.get_by_role("cell", name="手机")).to_be_attached()
            self.assertTrue(table.evaluate("""el => {
                el.scrollLeft = el.scrollWidth
                return el.scrollLeft > 0 && document.documentElement.scrollWidth <= innerWidth
            }"""))

        check_table(page.locator(".idea-markdown .prose-table"))
        page.locator(".idea-card-open").click()
        check_table(page.locator(".ProseMirror .table-wrapper"))

    def test_task_priority_fits_with_enlarged_text(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        task = dict(id="walk", title="沿河散步", done=False, createdAt=1, updatedAt=1,
                    completedAt=None, dueDate="2020-12-28", priority="high")
        goal = dict(id="audio", title="录音", why="", domain="create", tasks=[task],
                    dueDate=None, createdAt=1, updatedAt=1)
        self.seed(library(goals=[goal]))
        self.open_app(tab="goals")
        page.add_style_tag(content="html { font-size: 150%; }")
        expect(page.locator(".task-due")).to_have_count(0)
        expect(page.locator(".task-priority")).to_have_text("要紧")
        self.assertTrue(page.locator(".task-priority").evaluate("""el =>
            el.scrollWidth <= el.clientWidth &&
            el.getBoundingClientRect().right <= el.closest('.task-row').querySelector('.task-edit').getBoundingClientRect().left
        """))

    def test_idea_markdown_paste_and_table_input(self):
        self.open_app()
        page = self.page
        page.get_by_role("button", name="新增念头", exact=True).click()
        editor = page.get_by_role("textbox", name="念头正文")
        editor.press_sequentially("| **A** | B |")
        editor.press("Enter")
        editor.press_sequentially("| --- | --- |")
        editor.press("Enter")
        expect(editor.get_by_role("columnheader", name="A", exact=True).locator("strong")).to_be_visible()
        page.keyboard.insert_text("第一格")
        editor.press("Tab")
        page.keyboard.insert_text("第二格")
        expect(editor.get_by_role("cell", name="第二格")).to_be_visible()

        editor.locator(":scope > p").last.click()
        editor.evaluate("""element => {
          const clipboardData = new DataTransfer();
          clipboardData.setData('text/plain', '> 粘贴 **Markdown**');
          element.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles: true, cancelable: true}));
        }""")
        expect(editor.locator("blockquote strong")).to_have_text("Markdown")
        editor.locator(":scope > p").last.click()
        editor.press_sequentially("[Link](https://example.com)")
        expect(editor.get_by_role("link", name="Link")).to_have_attribute("href", "https://example.com")
        editor.press("Enter")
        editor.press_sequentially("```js")
        editor.press("Enter")
        expect(editor.locator(".milkdown-code-block")).to_be_visible()

    def test_idea_markdown_clipboard_renders_at_end_of_existing_note(self):
        page = self.page
        self.context.grant_permissions(["clipboard-read", "clipboard-write"])
        self.seed(library(idea("已有正文")))
        self.open_app()
        page.get_by_role("button", name="打开念头：已有正文").click()
        editor = page.get_by_role("textbox", name="念头正文")
        editor.press("ControlOrMeta+End")
        markdown = "## 检查结果\n\n**重点**和`行内代码`\n\n- 第一项\n- 第二项\n\n> 结论"
        # Exercise native paste with both clipboard representations present.
        page.evaluate("""text => navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], {type: 'text/plain'}),
          'text/html': new Blob(['<pre><code class="language-markdown">' + text + '</code></pre>'],
                                {type: 'text/html'})
        })])""", markdown)
        editor.press("ControlOrMeta+v")
        heading = editor.get_by_role("heading", name="检查结果", level=2)
        expect(heading).to_be_visible()
        expect(editor.locator("strong")).to_have_text("重点")
        expect(editor.locator("code")).to_have_text("行内代码")
        expect(editor.locator("li")).to_have_count(2)
        expect(editor.locator("blockquote")).to_have_text("结论")
        editor.press("ControlOrMeta+z")
        expect(editor).to_have_text("已有正文")
        editor.press("ControlOrMeta+Shift+z")
        expect(heading).to_be_visible()
        page.get_by_role("button", name="源码").click()
        expect(editor).to_have_value("已有正文\n\n" + markdown)
        page.get_by_role("button", name="完成", exact=True).click()
        expect(page.locator(".idea-card h2")).to_have_text("检查结果")
        page.reload()
        page.locator(".idea-card-open").click()
        expect(heading).to_be_visible()

    def test_idea_markdown_escaped_paste_and_saved_note(self):
        page = self.page
        self.context.grant_permissions(["clipboard-read", "clipboard-write"])
        escaped = (
            r"两种版本：\*\*文稿\*\*和\*\*笔记\*\*。" "\n\n<br />\n\n"
            r"\## 一句话主旨" "\n\n"
            r"\- \*\*判断：\*\*观察结果" "\n\n"
            r"\- 状态转换函数 \`New State = f(Current State)\`。" "\n\n"
            r"\## 总结" "\n\n"
            r"记住\*\*“状态”\*\*的含义。"
        )
        self.seed(library(idea(escaped)))
        self.open_app()
        editor = page.get_by_role("textbox", name="念头正文")

        def check(root):
            expect(root.locator("h2")).to_have_text(["一句话主旨", "总结"])
            expect(root.locator("strong")).to_have_text(["文稿", "笔记", "判断：", "“状态”"])
            expect(root.locator("li")).to_have_count(2)
            expect(root.locator("li code")).to_have_text("New State = f(Current State)")

        check(page.locator(".idea-card"))
        page.locator(".idea-card-open").click()
        check(editor)
        source = page.get_by_role("button", name="源码")
        source.click()
        expect(editor).to_have_value(escaped)
        source.click()
        page.get_by_role("button", name="完成", exact=True).click()
        self.assertEqual(page.evaluate(READ_DB, "data")["ideas"][0]["text"], escaped)

        page.get_by_role("button", name="新增念头", exact=True).click()
        expect(editor).to_be_focused()
        page.evaluate("text => navigator.clipboard.writeText(text)", escaped)
        editor.press("ControlOrMeta+v")
        check(editor)
        editor.press("ControlOrMeta+z")
        expect(editor.locator("h2")).to_have_count(0)
        editor.press("ControlOrMeta+Shift+z")
        check(editor)
        source.click()
        raw = editor.input_value()
        self.assertIn("## 一句话主旨", raw)
        self.assertIn("**判断：**观察结果", raw)
        self.assertNotIn("\\", raw)
        page.get_by_role("button", name="完成", exact=True).click()
        page.reload()
        page.locator(".idea-card-open").first.click()
        check(editor)

    def test_idea_markdown_bulk_input_replaces_selection_and_formats_ime(self):
        self.open_app()
        page = self.page
        page.get_by_role("button", name="新增念头", exact=True).click()
        editor = page.get_by_role("textbox", name="念头正文")
        editor.fill("保留前文")
        editor.press("ControlOrMeta+End")
        page.keyboard.insert_text("## 标题\n\n**重点**\n\n- 列表")
        expect(editor.locator(":scope > p").first).to_have_text("保留前文")
        expect(editor.locator("h2")).to_have_text("标题")
        expect(editor.locator("strong")).to_have_text("重点")
        expect(editor.locator("li")).to_have_count(1)
        editor.press("ControlOrMeta+a")
        page.keyboard.insert_text("\u200b##\u00a0新标题\n\n-\u3000第一项")
        expect(editor.locator("h2")).to_have_text("新标题")
        expect(editor.locator("li")).to_have_text("第一项")
        expect(editor).not_to_contain_text("保留前文")
        editor.press("ControlOrMeta+End")
        cdp = self.context.new_cdp_session(page)
        cdp.send("Input.imeSetComposition", {"text": "abc", "selectionStart": 3, "selectionEnd": 3})
        cdp.send("Input.insertText", {"text": "### 短语\n\n**内容**\n\n- 结束"})
        expect(editor.locator("h3")).to_have_text("短语")
        expect(editor.locator("strong")).to_have_text("内容")
        expect(editor.locator("li")).to_have_count(2)

    def test_idea_markdown_paste_formats_and_literal_code(self):
        page = self.page
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        editor = page.get_by_role("textbox", name="念头正文")
        expect(editor).to_be_focused()

        def paste(formats):
            editor.evaluate("""(element, formats) => {
              const clipboardData = new DataTransfer();
              for (const [type, value] of Object.entries(formats)) clipboardData.setData(type, value);
              element.dispatchEvent(new ClipboardEvent('paste', {clipboardData, bubbles: true, cancelable: true}));
            }""", formats)

        paste({"text/html": '<pre data-pm-slice="1 1 []">## 仅有网页格式\n\n**说明**</pre>'})
        expect(editor.locator("h2")).to_have_text("仅有网页格式")
        expect(editor.locator("strong")).to_have_text("说明")
        editor.press("ControlOrMeta+z")
        paste({"text/plain": "## 标题\n\n**要点**", "text/html": "<div>## 标题</div><div>**要点**</div>"})
        expect(editor.locator("h2")).to_have_text("标题")
        expect(editor.locator("strong")).to_have_text("要点")
        paste({"text/plain": "# 新章节"})
        expect(editor.locator("h1")).to_have_text("新章节")
        editor.press("Enter")
        paste({"text/plain": "普通文字", "text/markdown": "### 专用格式"})
        expect(editor.locator("h3")).to_have_text("专用格式")
        editor.press("Enter")
        paste({"text/plain": "### 小标题\n\n**说明**", "text/html": "<div>小标题</div><strong>说明</strong>"})
        expect(editor.get_by_role("heading", name="小标题", level=3)).to_be_visible()
        editor.press("Enter")
        paste({"text/plain": "富文本", "text/html": "<p><em>富文本</em></p>"})
        expect(editor.locator("em")).to_have_text("富文本")
        editor.press("Enter")
        page.keyboard.insert_text("## 整段 **输入**")
        expect(editor.locator("h2 strong")).to_have_text("输入")
        editor.press("Enter")
        paste({"text/plain": "```markdown\n## 外层包装\n\n```\n"})
        expect(editor.get_by_role("heading", name="外层包装")).to_be_visible()
        editor.press("Enter")
        paste({"text/plain": "# 注释", "text/html": '<pre><code class="language-python"># 注释</code></pre>'})
        expect(editor.locator(".cm-content")).to_have_text("# 注释")

    def test_save_reads_once_and_checks_version_without_web_locks(self):
        page = self.page
        self.seed(library(idea("第一版")))
        page.add_init_script("""
          Object.defineProperty(navigator, "locks", {value: undefined});
          window.reads = 0;
          const read = IDBObjectStore.prototype.get;
          IDBObjectStore.prototype.get = function(key) {
            if (key === 'app-state') window.reads++;
            return read.call(this, key);
          };
        """)
        self.open_app()
        page.evaluate("reads = 0")
        page.locator(".idea-card-open").click()
        self.edit_and_finish(page, "第二版")
        page.wait_for_function("localStorage.getItem('shiyan:committed')")
        self.assertEqual(page.evaluate("reads"), 1)
        saved = page.evaluate(READ_DB, "raw")
        self.assertEqual(saved["sequence"], 1)
        self.assertEqual(saved["data"]["ideas"][0]["text"], "第二版")
        # Simulate an independent writer that did not send a storage event.
        page.evaluate(SEED_DB, dict(saved, sequence=2, revision="external", data=library(idea("外部更新"))))
        page.locator(".idea-card-open").click()
        self.edit_and_finish(page, "过期编辑")
        expect(page.get_by_role("button", name="读取最新版")).to_be_visible()
        self.assertEqual(page.evaluate(READ_DB)["ideas"][0]["text"], "外部更新")

    def test_boot_read_failure_leaves_legacy_data_untouched(self):
        text = "火" * 50001
        initial = library(idea(text))
        self.seed(initial)
        self.page.add_init_script("window.initialFaults = { read: true }")
        self.open_app()
        expect(self.page.get_by_role("heading", name="恢复本地数据")).to_be_visible()
        expect(self.page.get_by_role("button", name="重试读取")).to_be_visible()
        self.page.evaluate("faults.read = false")
        self.page.get_by_role("button", name="重试读取").click()
        expect(self.page.locator(".idea-card")).to_have_count(1)
        self.assertEqual(self.page.evaluate(READ_DB, "raw"), initial)
        self.assertEqual(self.page.evaluate("puts"), 0)

    def test_fallback_recovery_and_clear_never_revive_old_data(self):
        self.seed(library(idea("主库原有念头"), key="private"))
        self.open_app()
        self.page.evaluate("faults.write = true")
        self.create_idea("写入备用副本")
        expect(self.page.get_by_text("数据已保存在备用副本。")).to_be_visible()
        self.assertEqual(len(self.page.evaluate(READ_DB)["ideas"]), 1)
        self.page.reload()
        expect(self.page.get_by_text("写入备用副本")).to_be_visible()
        self.page.get_by_role("button", name="保存到主库").click()
        expect(self.page.get_by_text("数据已保存在备用副本。")).to_have_count(0)
        self.assertEqual(len(self.page.evaluate(READ_DB)["ideas"]), 2)
        self.assertIsNone(self.page.evaluate("(key) => localStorage.getItem(key)", FALLBACK_KEY))
        self.page.evaluate("faults.write = true")
        self.create_idea("清空前仅在备用副本")
        expect(self.page.get_by_text("数据已保存在备用副本。")).to_be_visible()
        self.settings().get_by_role("button", name="清除所有本地数据").click()
        self.page.get_by_role("button", name="清空全部数据", exact=True).click()
        expect(self.page.get_by_text("所有本地数据与密钥已清除。")).to_be_visible()
        self.page.add_init_script("window.initialFaults = { read: true }")
        self.page.reload()
        expect(self.page.get_by_role("heading", name="还没有念头")).to_be_visible()
        emergency = self.page.evaluate("(key) => JSON.parse(localStorage.getItem(key)).snapshot.data", FALLBACK_KEY)
        self.assertEqual(emergency["ideas"], [])
        self.assertEqual(emergency["prefs"]["apiKey"], "")

    def test_legacy_divergence_keeps_both_copies_until_choice(self):
        original = library(idea("主库留存"))
        missing = library(idea("旧备用副本"))
        self.seed(original, fallback=missing)
        self.open_app()
        expect(self.page.get_by_role("heading", name="恢复本地数据")).to_be_visible()
        self.assertEqual(self.page.evaluate(READ_DB, "raw"), original)
        self.assertEqual(self.page.evaluate("(key) => JSON.parse(localStorage.getItem(key))", FALLBACK_KEY), missing)
        self.page.get_by_role("button", name="使用备用副本").click()
        expect(self.page.get_by_text("旧备用副本")).to_be_visible()
        self.assertEqual(self.page.evaluate(READ_DB)["ideas"][0]["text"], "旧备用副本")
        with self.page.expect_download() as downloaded:
            self.settings().get_by_role("button", name="导出另一份旧副本").click()
        archived = json.loads(downloaded.value.path().read_text(encoding="utf-8"))
        self.assertEqual(archived["data"]["ideas"][0]["text"], "主库留存")

    def test_failed_save_keeps_the_edit_and_retry_lands_it(self):
        self.seed(library(idea("已落盘的原文")))
        self.open_app()
        self.page.get_by_role("button", name="打开念头：已落盘的原文").click()
        self.page.evaluate("Object.assign(faults, { write: true, fallback: true })")
        editor = self.page.get_by_role("textbox", name="念头正文")
        editor.fill("两层写入失败后重试")
        self.page.get_by_role("button", name="完成", exact=True).click()
        # 完成一律退出编辑页；没写进库由顶部那条告警兜住，刚写的那句不能丢。
        expect(self.page.get_by_text("最近的改动还没写入本地库。")).to_be_visible()
        expect(editor).not_to_be_visible()
        expect(self.page.get_by_role("button", name="打开念头：两层写入失败后重试")).to_be_visible()
        self.assertEqual(self.page.evaluate(READ_DB)["ideas"][0]["text"], "已落盘的原文")
        self.page.evaluate("Object.assign(faults, { write: false, fallback: false })")
        self.page.get_by_role("button", name="重试保存").click()
        expect(self.page.get_by_text("最近的改动还没写入本地库。")).to_have_count(0)
        self.assertEqual(self.page.evaluate(READ_DB)["ideas"][0]["text"], "两层写入失败后重试")

    def test_immediate_reload_and_finish_navigation(self):
        self.seed(library(idea("保存之前")))
        self.open_app()
        self.page.get_by_role("button", name="打开念头：保存之前").click()
        editor = self.page.get_by_role("textbox", name="念头正文")
        editor.fill("最后输入立刻刷新")
        self.page.reload()
        # 刷新后仍停在详情页，上一步写的字跟着回来。
        expect(editor).to_have_text("最后输入立刻刷新")
        editor.fill("点击完成后切页")
        self.page.get_by_role("button", name="完成", exact=True).click()
        expect(editor).not_to_be_visible()
        self.page.locator(".desktop-nav").get_by_role("button", name="目标").click()
        self.page.reload()
        self.assertEqual(self.page.evaluate(READ_DB)["ideas"][0]["text"], "点击完成后切页")

    def test_pending_edit_is_recovered_by_the_leaving_tab_only(self):
        page = self.page
        # Some Firefox reloads report "navigate", just like a newly opened tab.
        self.context.add_init_script("""
          const entries = performance.getEntriesByType.bind(performance);
          performance.getEntriesByType = type => type === 'navigation' ? [{type: 'navigate'}] : entries(type);
        """)
        self.seed(library(idea("原文")))
        self.open_app()
        page.evaluate("Object.assign(faults, { write: true, fallback: true })")
        page.locator(".idea-card-open").click()
        self.edit_and_finish(page, "离开前的修改")
        expect(page.get_by_role("button", name="重试保存")).to_be_visible()
        with self.context.expect_page() as opened:
            page.evaluate("() => { window.open(location.href, '_blank') }")
        other = opened.value
        expect(other.locator(".idea-card-text")).to_have_text("原文")
        other.wait_for_load_state("networkidle")
        self.assertEqual(other.evaluate("puts"), 0)
        other.close()
        page.reload()
        expect(page.locator(".idea-card-text")).to_have_text("离开前的修改")
        page.wait_for_function("localStorage.getItem('shiyan:committed')")
        self.assertEqual(page.evaluate(READ_DB)["ideas"][0]["text"], "离开前的修改")

    def test_stale_tab_retains_new_idea_and_same_record_edits(self):
        for same_record in (False, True):
            with self.subTest(same_record=same_record):
                shared = self.browser.new_context()
                shared.add_init_script(FAULTS)
                first, second = shared.new_page(), shared.new_page()
                try:
                    if same_record:
                        first.goto(self.base + "robots.txt")
                        first.evaluate(SEED_DB, library(idea("共同基线")))
                    self.open_app(first)
                    self.open_app(second)
                    second.evaluate("faults.ignoreChanges = true")
                    if same_record:
                        for page in (first, second):
                            page.get_by_role("button", name="打开念头：共同基线").click()
                        self.edit_and_finish(first, "甲先保存")
                        second.get_by_role("textbox", name="念头正文").fill("乙的编辑")
                        second.get_by_role("button", name="完成", exact=True).click()
                        expect(second.get_by_text("另一个页面已保存新版数据。", exact=False)).to_be_visible()
                    else:
                        self.create_idea("甲先保存", first)
                        self.create_idea("乙的编辑", second)
                    expect(second.get_by_role("button", name="读取最新版")).to_be_visible()
                    self.assertEqual(first.evaluate(READ_DB)["ideas"][0]["text"], "甲先保存")
                    second.get_by_role("button", name="读取最新版").click()
                    expect(second.get_by_role("button", name="将念头存为副本")).to_be_visible()
                    second.get_by_role("button", name="将念头存为副本").click()
                    expect(second.get_by_text("乙的编辑", exact=True)).to_be_visible()
                    expect(first.get_by_text("乙的编辑", exact=True)).to_be_visible()
                    self.assertEqual({item["text"] for item in first.evaluate(READ_DB)["ideas"]}, {"甲先保存", "乙的编辑"})
                finally:
                    shared.close()

    def edit_and_finish(self, page, text):
        page.get_by_role("textbox", name="念头正文").fill(text)
        page.get_by_role("button", name="完成", exact=True).click()
        expect(page.get_by_role("textbox", name="念头正文")).not_to_be_visible()

    def test_large_import_preserves_key_and_failed_replace_preserves_library(self):
        self.seed(library(idea("原库正文"), key="local-key"))
        self.open_app()
        settings = self.settings()
        self.upload(library(idea("不受支持的版本")), version=2)
        expect(settings.get_by_text("这份文件的应用标识或备份版本不受支持。")).to_be_visible()
        self.upload(library(idea("焰" * 50001), *[
            idea("字" * 50000, f"note-{index}") for index in range(71)
        ], key="file-key"))
        expect(settings.get_by_role("button", name="替换为这份备份")).to_be_visible()
        self.page.evaluate("Object.assign(faults, { write: true, fallback: true })")
        settings.get_by_role("button", name="替换为这份备份").click()
        expect(settings.get_by_text("导入未完成，当前数据已保留。")).to_be_visible()
        self.assertEqual(self.page.evaluate(READ_DB)["ideas"][0]["text"], "原库正文")
        self.page.evaluate("Object.assign(faults, { write: false, fallback: false })")
        settings.get_by_role("button", name="替换为这份备份").dblclick(delay=30)
        expect(settings.get_by_text("已导入 72 则念头、0 个目标。")).to_be_visible()
        self.assertEqual(self.page.evaluate("puts"), 1)
        with self.page.expect_download() as downloaded:
            settings.get_by_role("button", name="导出备份").click()
        backup = json.loads(downloaded.value.path().read_text(encoding="utf-8"))
        self.assertEqual(backup["data"]["prefs"]["apiKey"], "")
        self.assertEqual(len(backup["data"]["ideas"][0]["text"]), 50001)
        self.page.reload()
        self.page.get_by_role("main").wait_for()
        self.assertEqual(self.page.evaluate(READ_DB)["prefs"]["apiKey"], "local-key")

    def test_pwa_base_path_and_offline_and_portable_file(self):
        self.open_app()
        manifest = self.page.evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(r => r.json())")
        self.assertEqual(manifest["scope"], BASE_PATH)
        self.assertEqual(manifest["start_url"], BASE_PATH)
        self.page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        self.page.reload()
        self.page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=5000)
        self.create_idea("PWA 离线念头")
        self.context.set_offline(True)
        self.page.reload()
        expect(self.page.get_by_text("PWA 离线念头")).to_be_visible()

        portable = self.context.new_page()
        errors = []
        portable.on("pageerror", lambda error: errors.append(str(error)))
        portable.goto((ROOT / "shiyan.html").as_uri() + "#/goals")
        expect(portable.locator(".topbar").get_by_role("button", name="目标排序")).to_be_visible()
        portable.locator(".skip-link").focus()
        portable.keyboard.press("Enter")
        expect(portable.get_by_role("main")).to_be_focused()
        self.assertTrue(portable.url.endswith("#/goals"))
        portable.locator(".desktop-nav").get_by_role("button", name="念头").click()
        self.create_idea("便携版离线念头", portable)
        portable.reload()
        expect(portable.get_by_text("便携版离线念头")).to_be_visible()
        portable.get_by_role("button", name="全局搜索", exact=True).click()
        portable.get_by_role("searchbox").fill("离线念头")
        expect(portable.get_by_role("dialog").get_by_role("button", name="便携版离线念头")).to_be_visible()
        self.assertEqual(errors, [])


    def test_pwa_update_flushes_pending_changes(self):
        self.page.set_viewport_size({"width": 320, "height": 680})
        self.seed(library(idea("验证更新和撤回同时可用")))
        self.open_app()
        self.page.evaluate("navigator.serviceWorker.ready.then(() => true)")
        self.page.reload()
        self.page.wait_for_function("navigator.serviceWorker.controller !== null", timeout=5000)
        worker = (ROOT / "dist/sw.js").read_bytes()
        Handler.extra_worker = worker + b"\nself.architectureTestVersion = 2;\n"
        try:
            self.page.evaluate("navigator.serviceWorker.getRegistration().then(registration => registration.update())")
            update = self.page.get_by_role("button", name="更新", exact=True)
            expect(update).to_be_visible()
            self.page.get_by_role("button", name="删除念头：验证更新和撤回同时可用").click()
            undo = self.page.locator(".toast").get_by_role("button", name="撤回", exact=True)
            expect(undo).to_be_visible()
            self.assertLess(update.bounding_box()["y"], undo.bounding_box()["y"])
            undo.click()
            expect(self.page.get_by_text("验证更新和撤回同时可用", exact=True)).to_be_visible()
            with self.page.expect_event("load"):
                self.page.evaluate("""
                    () => {
                      document.querySelector('button[aria-label="切换到深色主题"]').click();
                      document.querySelector('.update-banner button').click();
                    }
                """)
            self.page.get_by_role("main").wait_for()
            self.assertEqual(self.page.evaluate(READ_DB)["prefs"]["theme"], "dark")
        finally:
            Handler.extra_worker = None

    def test_capture_search_and_quick_task_on_small_screen(self):
        self.page.set_viewport_size({"width": 360, "height": 740})
        note = idea("周末整理读书笔记")
        note["tags"] = ["复盘"]
        goal = dict(id="g", title="阅读计划", why="", domain="study", dueDate=None,
                    createdAt=1, updatedAt=1, tasks=[])
        other_goal = {**goal, "id": "work", "title": "整理项目", "domain": "work"}
        self.seed(library(note, idea("记录新灵感", "other"), goals=[goal, other_goal]))
        self.open_app()
        expect(self.page.get_by_role("searchbox")).to_have_count(0)
        dialog = self.search_dialog()
        search = dialog.get_by_role("searchbox")
        expect(search).to_be_focused()
        search.fill("复盘 周末")
        expect(dialog.get_by_role("button", name="周末整理读书笔记", exact=False)).to_be_visible()
        self.page.get_by_role("button", name="清空搜索").click()
        expect(search).to_be_focused()
        dialog.get_by_role("button", name="关闭", exact=True).click()

        idea_filter = self.page.get_by_role("button", name="念头筛选")
        idea_filter.click()
        filters = self.page.get_by_role("dialog", name="念头筛选")
        expect(filters.get_by_role("button", name="全部", exact=True)).to_have_attribute("aria-pressed", "true")
        filters.get_by_role("button", name="复盘", exact=True).click()
        expect(self.page.locator(".idea-card-text")).to_have_text(["周末整理读书笔记"])
        expect(idea_filter).to_be_focused()
        idea_filter.click()
        expect(filters.get_by_role("button", name="复盘", exact=True)).to_have_attribute("aria-pressed", "true")
        filters.get_by_role("button", name="最早落笔", exact=False).click()
        expect(self.page.locator(".idea-card-text")).to_have_text(["周末整理读书笔记"])

        self.page.get_by_role("navigation", name="主导航").get_by_role("button", name="目标").click()
        expect(self.page.locator(".goal-title")).to_have_count(2)
        self.page.get_by_role("button", name="目标排序").click()
        filters = self.page.get_by_role("dialog", name="目标排序")
        expect(filters.get_by_text("学习", exact=True)).to_have_count(0)
        expect(filters.get_by_text("截止优先")).to_have_count(0)
        expect(filters.get_by_role("button", name="新建在前")).to_have_attribute("aria-pressed", "true")
        filters.get_by_role("button", name="进展优先").click()
        expect(filters).not_to_be_visible()
        expect(self.page.locator(".goal-title")).to_have_text(["阅读计划", "整理项目"])
        expect(self.page.get_by_role("region", name="任务日程")).to_have_count(0)
        entry = self.page.get_by_role("textbox", name="为「阅读计划」添加一步")
        entry.fill("读一章")
        entry.dispatch_event("keydown", {"key": "Enter", "isComposing": True})
        expect(entry).to_have_value("读一章")
        expect(self.page.get_by_role("combobox", name="新任务日期")).to_have_count(0)
        self.page.locator("#goal-g").get_by_role("button", name="添加这一步").click()
        task = self.page.get_by_role("checkbox", name="完成「读一章」")
        expect(self.page.locator(".task-due")).to_have_count(0)
        task.click()
        expect(self.page.get_by_role("button", name="已达成", exact=False)).to_be_visible()
        self.page.locator(".toast-action").click()
        expect(task).to_be_visible()

    def test_goal_progress_visibility_persists_and_legacy_fields_are_hidden(self):
        page = self.page
        task = dict(id="first", title="读第一章", done=False, createdAt=1, updatedAt=1,
                    completedAt=None, dueDate=None, priority="normal")
        goal = dict(id="reading", title="阅读计划", why="", domain="study", dueDate="2030-01-01",
                    createdAt=1, updatedAt=1, tasks=[task])
        self.seed(library(goals=[goal, {**goal, "id": "other", "title": "读书笔记", "dueDate": None}]))
        self.open_app(tab="goals")
        expect(page.locator(".goal-due, .goal-domain, .goal-meter")).to_have_count(0)
        expect(page.locator(".goal-progress-count, .goal-bar")).to_have_count(0)

        settings = self.settings()
        toggle = settings.get_by_role("switch", name="显示目标卡片进度")
        expect(toggle).not_to_be_checked()
        settings.get_by_text("显示目标卡片进度").click()
        expect(toggle).to_be_checked()
        page.keyboard.press("Escape")
        expect(page.get_by_role("progressbar")).to_have_count(2)
        page.reload()
        expect(page.locator(".goal-progress-count")).to_have_text(["已完成 0/1", "已完成 0/1"])

        self.settings().get_by_text("显示目标卡片进度").click()
        page.keyboard.press("Escape")
        expect(page.locator(".goal-progress-count, .goal-bar")).to_have_count(0)
        expect(page.locator(".goal-due, .goal-domain, .goal-meter")).to_have_count(0)

    def test_goal_reorder_by_long_press_and_keyboard_without_button_row(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        goals = [dict(id=str(i), title=f"目标{i}", why="", domain="study", dueDate=None,
                      createdAt=i, updatedAt=i, tasks=[]) for i in (1, 2)]
        self.seed(library(goals=goals))
        self.open_app(tab="goals")
        titles = self.page.locator(".goal-title")
        expect(titles).to_have_text(["目标2", "目标1"])

        touch = self.context.new_cdp_session(self.page)
        touch.send("Emulation.setTouchEmulationEnabled", {"enabled": True})
        start = titles.last.bounding_box()
        target = titles.first.bounding_box()
        x = start["x"] + start["width"] / 2
        touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": start["y"] + 10}]})
        expect(self.page.locator(".goal-item.is-dragging")).to_have_count(1)
        touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": target["y"] - 5}]})
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        expect(titles).to_have_text(["目标1", "目标2"])
        expect(self.page.get_by_role("button", name="上移", exact=True)).to_have_count(0)
        expect(self.page.get_by_role("button", name="下移", exact=True)).to_have_count(0)
        self.page.reload()
        expect(titles).to_have_text(["目标1", "目标2"])

        card = self.page.get_by_role("group", name="目标2", exact=True)
        card.press("Alt+ArrowUp")
        expect(titles).to_have_text(["目标2", "目标1"])
        expect(card).to_be_focused()

    def test_inline_task_input_stays_above_mobile_keyboard(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        tasks = [dict(id=f"t{i}", title=f"已有步骤 {i}", done=False, createdAt=i, updatedAt=i,
                      completedAt=None, dueDate=None, priority="normal") for i in range(1, 13)]
        goal = dict(id="reading", title="阅读计划", why="", domain="study", dueDate=None,
                    createdAt=1, updatedAt=1, tasks=tasks)
        self.seed(library(goals=[goal]))
        self.open_app(tab="goals")
        add = page.get_by_role("button", name="为「阅读计划」添加一步")
        field = page.get_by_role("textbox", name="为「阅读计划」添加一步")
        add.click()
        expect(field).to_be_focused()

        # The last goal needs extra document space when the keyboard shrinks
        # only the visual viewport and the browser also pans that viewport.
        page.evaluate("""() => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: 380 });
          Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 20 });
          visualViewport.dispatchEvent(new Event('resize'));
        }""")
        above_keyboard = """() => document.activeElement.matches('.task-add input')
          && document.activeElement.getBoundingClientRect().bottom <= 389"""
        page.wait_for_function(above_keyboard)
        field.fill("开始阅读")
        field.press("Enter")
        expect(page.get_by_role("button", name="开始阅读", exact=True)).to_be_visible()
        page.wait_for_function(above_keyboard)
        field.press("Escape")
        expect(field).to_have_count(0)
        page.wait_for_function("""() => !document.querySelector('.goals-view')
          .style.getPropertyValue('--task-keyboard-inset')""")

        # Some browsers resize the layout too, moving the fixed controls up.
        page.evaluate("delete visualViewport.height; delete visualViewport.offsetTop")
        add.click()
        page.set_viewport_size({"width": 390, "height": 500})
        page.wait_for_function("""() => document.activeElement.matches('.task-add input')
          && document.activeElement.getBoundingClientRect().bottom
             <= document.querySelector('.floating-add').getBoundingClientRect().top - 10""")

    def test_fire_decks_use_distinct_theme_colors_and_swipe_on_mobile(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        page.emulate_media(color_scheme="light", reduced_motion="reduce")
        self.open_app(tab="fire")
        touch = self.context.new_cdp_session(page)
        touch.send("Emulation.setTouchEmulationEnabled", {"enabled": True})
        for name in ("翻阅科学方法", "翻阅燃句"):
            with self.subTest(deck=name):
                deck = page.get_by_role("region", name=name, exact=True)
                card = deck.locator('[data-slot="0"] .hero-card')
                expected_color = "rgb(233, 246, 244)" if name == "翻阅科学方法" else "rgb(255, 244, 230)"
                expect(card).to_have_css("background-color", expected_color)
                expect(card.locator(".deck-previous")).to_be_hidden()
                expect(card.get_by_role("button", name="下一张")).to_be_visible()
                expect(card).to_have_css("background-image", "none")
                expect(deck.get_by_role("button", name="上一条", exact=True)).to_have_count(0)
                expect(deck.get_by_role("button", name="下一条", exact=True)).to_have_count(0)
                if name == "翻阅科学方法":
                    expect(card.locator("details")).to_have_count(0)
                    expect(card.locator(".science-evidence .citation")).to_be_visible()
                count = card.locator(".deck-count b")
                expect(count).to_have_text("1")

                header = card.locator(".hero-meta")
                header.scroll_into_view_if_needed()
                bounds = header.bounding_box()
                x, y = bounds["x"] + bounds["width"] * 0.8, bounds["y"] + bounds["height"] / 2
                touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
                touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x - 140, "y": y}]})
                touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                expect(count).to_have_text("2")
                if name == "翻阅科学方法":
                    evidence = card.locator(".science-evidence .citation")
                    expect(evidence).to_be_visible()
                    expect(evidence).to_be_in_viewport()
                deck.press("ArrowLeft")
                expect(count).to_have_text("1")

        page.get_by_role("button", name="切换到深色主题").click()
        for kind, color in (("method", "rgb(23, 51, 54)"), ("quote", "rgb(55, 45, 42)")):
            card = page.locator(f'.deck [data-slot="0"] .{kind}-hero')
            expect(card).to_have_css("background-color", color)
            expect(card).to_have_css("background-image", "none")

    def test_fire_library_filters_search_and_pagination(self):
        self.open_app(tab="fire")
        grid = self.page.locator(".fire-grid")
        quotes = self.page.locator(".quote-grid")
        trigger = self.page.get_by_role("button", name="火种筛选")
        filters = self.page.get_by_role("dialog", name="火种筛选")
        trigger.click()
        expect(filters.get_by_role("group").get_by_role("button")).to_have_text([
            "全部", "科学方法", "燃句", "收藏", "我写的", "启动", "专注", "坚持", "恢复", "回望",
            "批判性思维", "实验精神", "理性决策", "学习与记忆", "行动与复盘",
        ])
        expect(filters.get_by_role("button", name="全部", exact=True)).to_have_attribute("aria-pressed", "true")
        filters.get_by_role("button", name="科学方法", exact=True).click()
        expect(grid).to_be_visible()
        expect(quotes).to_have_count(0)
        trigger.click()
        filters.get_by_role("button", name="燃句", exact=True).click()
        expect(grid).to_have_count(0)
        expect(quotes).to_be_visible()
        trigger.click()
        filters.get_by_role("button", name="全部", exact=True).click()
        expect(grid.locator(":scope > *")).to_have_count(12)
        self.page.locator(".fire-section").first.get_by_role("button", name="再看", exact=False).click()
        expect(grid.locator(":scope > *")).to_have_count(24)
        expect(self.page.get_by_role("searchbox")).to_have_count(0)
        grid.locator(".save-button").first.click()
        trigger.click()
        filters.get_by_role("button", name="收藏", exact=True).click()
        expect(grid.locator(":scope > *")).to_have_count(1)
        dialog = self.search_dialog()
        search = dialog.get_by_role("searchbox")
        search.fill("没有这个作者 xyz")
        expect(dialog.get_by_role("status")).to_have_text("没有匹配的内容")
        search.press("Escape")
        expect(grid.locator(":scope > *")).to_have_count(1)
        expect(self.page.get_by_role("button", name="全局搜索")).to_be_focused()
        dialog = self.search_dialog()
        search = dialog.get_by_role("searchbox")
        search.fill("GOLLWITZER 第一步")
        result = dialog.get_by_role("button", name="提前定好", exact=False)
        expect(result).to_be_visible()
        result.click()
        card = self.page.locator("#fire-method-if-then")
        expect(card).to_be_focused()
        expect(card.locator("details")).to_have_count(0)
        expect(card.locator(".science-evidence .citation")).to_be_visible()

    def test_fire_reference_topics_show_steps_excerpts_and_sources(self):
        self.open_app(tab="fire")
        trigger = self.page.get_by_role("button", name="火种筛选")
        filters = self.page.get_by_role("dialog", name="火种筛选")
        trigger.click()
        filters.get_by_role("button", name="批判性思维", exact=True).click()
        expect(self.page.locator(".fire-grid .theme-tag")).to_have_text(["批判性思维"] * 2)
        expect(self.page.locator(".quote-grid .theme-tag")).to_have_text(["批判性思维"] * 7)

        method = self.page.locator("#fire-method-lateral-reading")
        expect(method.locator("ol li")).to_have_count(3)
        expect(method.get_by_role("link", name="来源")).to_have_attribute(
            "href", "https://doi.org/10.1177/016146811912101102"
        )

        quote = self.page.locator("#fire-quote-nullius-in-verba")
        expect(quote.get_by_text("Nullius in verba.", exact=True)).to_be_visible()
        expect(quote.get_by_text("试一试", exact=True)).to_be_visible()
        expect(quote.get_by_role("link", name="查看出处")).to_be_visible()

        dialog = self.search_dialog()
        dialog.get_by_role("searchbox").fill("What good have I done to-day?")
        dialog.get_by_role("button", name="今天我做了什么好事", exact=False).click()
        expect(self.page.locator("#fire-quote-franklin-evening-question")).to_be_focused()

    def test_keyboard_history_and_midnight_refresh(self):
        note = idea("跨日笔记")
        note["createdAt"] = note["updatedAt"] = 1795794600000  # 2026-11-27 23:50 UTC+8
        self.seed(library(note))
        self.page.clock.install(time="2026-11-27T23:55:00+08:00")
        self.open_app()
        expect(self.page.locator(".idea-card time")).to_contain_text("今天")
        for name, tab in (("目标", "goals"), ("火种", "fire"), ("念头", "ideas")):
            self.page.locator(".desktop-nav").get_by_role("button", name=name).click()
            self.page.locator(".skip-link").focus()
            self.page.keyboard.press("Enter")
            expect(self.page.get_by_role("main")).to_be_focused()
            self.assertTrue(self.page.url.endswith("#/" + tab))
        self.page.go_back()
        self.assertTrue(self.page.url.endswith("#/fire"))
        self.page.go_back()
        self.assertTrue(self.page.url.endswith("#/goals"))
        self.page.go_forward()
        self.assertTrue(self.page.url.endswith("#/fire"))
        quote = self.page.locator('.deck-quote [data-slot="0"] .quote-body')
        before = quote.inner_text()
        self.page.clock.fast_forward(10 * 60 * 1000)
        # 首屏不再跟着日期换：看到哪一句，跨日之后还是哪一句。
        expect(quote).to_have_text(before)
        self.page.locator(".desktop-nav").get_by_role("button", name="念头").click()
        expect(self.page.locator(".idea-card time")).to_contain_text("昨天")

    def test_ai_rejects_partial_and_ignores_late_previous_run(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.emulate_media(reduced_motion="reduce", color_scheme="dark")
        data = library(idea("待润色原文"), key="mock-key")
        data["prefs"]["model"] = "deepseek-v4-pro"
        self.seed(data)
        self.open_app()
        self.page.evaluate("""() => {
            window.mockStreams = [];
            window.mockModels = [];
            window.fetch = async (_url, { body }) => {
              window.mockModels.push(JSON.parse(body).model);
              return new Response(new ReadableStream({
                start(controller) { window.mockStreams.push(controller); }
              }));
            };
        }""")

        def answer(index, text, finish=False):
            self.page.evaluate(r"""({ index, text, finish }) => {
              const stream = mockStreams[index];
              const events = 'data: ' + JSON.stringify({ choices: [{ delta: { content: text } }] }) + '\n\n'
                + (finish ? 'data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n' : '');
              stream.enqueue(new TextEncoder().encode(events));
              stream.close();
            }""", {"index": index, "text": text, "finish": finish})

        self.page.get_by_role("button", name="打开念头：待润色原文").click()
        original = self.page.get_by_role("textbox", name="念头正文")
        self.page.evaluate("""() => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: 500 });
          visualViewport.dispatchEvent(new Event('resize'));
        }""")
        self.page.get_by_role("button", name="AI 润色", exact=True).click()
        ai = self.page.get_by_role("dialog", name="AI 润色")
        actions = ai.get_by_role("group", name="润色方式").get_by_role("button")
        expect(actions).to_have_count(3)
        for index, label in enumerate(("优化内容", "总结内容", "跳转 AI")):
            expect(actions.nth(index)).to_have_accessible_name(label)
        # 键盘弹起时润色面板整体坐在键盘上方，输入框不会被它压住。
        self.page.wait_for_function("""() => {
          const sheet = document.querySelector('.modal.is-open');
          return sheet && sheet.getBoundingClientRect().bottom <= 501;
        }""")
        ai.get_by_role("button", name="优化内容").click()
        self.page.wait_for_function("mockStreams.length === 1")
        answer(0, "不完整")
        expect(ai.get_by_text("只收到部分文字。", exact=False)).to_be_visible()
        expect(ai.get_by_role("button", name="替换原文")).to_have_count(0)
        ai.get_by_role("button", name="再试一次").click()
        self.page.wait_for_function("mockStreams.length === 2")
        ai.get_by_role("button", name="停下").click()
        ai.get_by_role("button", name="再试一次").click()
        self.page.wait_for_function("mockStreams.length === 3")
        answer(1, "旧请求", True)
        answer(2, "本次润色", True)
        expect(ai.get_by_text("本次润色", exact=True)).to_be_visible()
        self.page.evaluate("""Object.defineProperty(navigator, 'clipboard', {
            configurable: true, value: { writeText: async () => { throw new Error('denied') } }
        })""")
        ai.get_by_role("button", name="复制优化结果").click()
        expect(ai.get_by_role("alert")).to_have_text("无法复制，请选中文字手动复制。")
        expect(ai.get_by_text("旧请求", exact=True)).to_have_count(0)
        expect(ai.get_by_role("button", name="替换原文")).to_be_visible()
        expect(ai.get_by_text("优化结果", exact=True)).to_be_visible()
        ai.get_by_role("button", name="返回").click()
        expect(actions).to_have_count(3)
        self.page.keyboard.press("Escape")
        expect(ai).not_to_be_visible()
        expect(original).to_be_focused()
        expect(original).to_have_text("待润色原文")
        self.page.get_by_role("button", name="AI 润色", exact=True).click()
        expect(ai.get_by_role("button", name="替换原文")).to_have_count(0)
        ai.get_by_role("button", name="总结内容").click()
        self.page.wait_for_function("mockStreams.length === 4")
        answer(3, "待润色原文", True)
        expect(ai.get_by_text("总结结果与原文相同。")).to_be_visible()
        expect(ai.get_by_role("button", name="替换原文")).to_have_count(0)
        ai.get_by_role("button", name="再来一版").click()
        self.page.wait_for_function("mockStreams.length === 5")
        answer(4, "已完成。\n\n等待确认。", True)
        expect(ai.get_by_role("button", name="复制总结结果")).to_be_visible()
        ai.get_by_role("button", name="替换原文").click()
        expect(original).to_have_text("已完成。等待确认。")
        self.page.get_by_role("button", name="撤回", exact=True).click()
        expect(original).to_have_text("待润色原文")
        self.assertEqual(self.page.evaluate("mockModels"), ["deepseek-flash"] * 5)

    def test_polish_key_retry_keeps_selected_action(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 630})
        self.seed(library(idea("明天去图书馆读书，明天要记得带证。")))
        self.open_app(tab="ideas/note")
        page.evaluate(r"""() => {
          window.requests = [];
          window.fetch = async (url, {body, headers}) => {
            requests.push(JSON.parse(body));
            if (headers.Authorization !== 'Bearer mock-key') return new Response('', {status: 401});
            return new Response('data: {"choices":[{"delta":{"content":"明天带证去图书馆读书。"}}]}\n\n' +
              'data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
          };
        }""")
        page.get_by_role("button", name="AI 润色").click()
        ai = page.get_by_role("dialog", name="AI 润色")
        ai.get_by_role("button", name="总结内容").click()
        key = ai.get_by_label("DeepSeek API Key", exact=True)
        key.fill("wrong-key")
        key.press("Enter")
        expect(ai.get_by_role("alert")).to_contain_text("没有接受")
        key.fill("mock-key")
        ai.get_by_role("button", name="总结内容").click()
        expect(ai.get_by_text("总结结果", exact=True)).to_be_visible()
        ai.get_by_role("button", name="返回", exact=True).click()
        ai.get_by_role("button", name="优化内容").click()
        expect(ai.get_by_text("优化结果", exact=True)).to_be_visible()
        prompts = page.evaluate("requests.map(request => request.messages[0].content)")
        self.assertEqual(len(prompts), 3)
        self.assertEqual(prompts[0], prompts[1])
        self.assertIn("一段话", prompts[1])
        self.assertIn("错别字", prompts[2])

    def test_idea_chat_waits_for_question_and_keeps_only_the_selected_idea(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        self.seed(library(idea("编辑前"), idea("另一条念头", "other"), key="mock-key"))
        self.context.add_init_script(script=r"""
          window.chatRequests = [];
          const realFetch = window.fetch;
          window.fetch = async (url, options) => {
            if (url !== 'https://api.deepseek.com/chat/completions') return realFetch(url, options);
            chatRequests.push(JSON.parse(options.body));
            return new Response('data: {"choices":[{"delta":{"content":"模拟回答"}}]}\n\n' +
              'data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
          };
        """)
        self.open_app(tab="ideas/note")
        message = page.get_by_role("textbox", name="输入消息")
        back = page.get_by_role("button", name="返回", exact=True)
        page.get_by_role("button", name="打开 AI 对话").click()
        message.fill("普通对话的草稿")
        back.click()

        text = "## 读书计划\n\n每周读完一本书，周日整理笔记。"
        page.get_by_role("button", name="源码").click()
        page.get_by_role("textbox", name="念头正文").fill(text)
        page.get_by_role("button", name="AI 润色").click()
        page.get_by_role("button", name="跳转 AI").click()
        expect(page).to_have_url(self.base + "#/ai?idea=note")
        expect(page.locator(".chat-source p")).to_have_text(text)
        expect(message).to_have_value("")
        expect(message).to_be_focused()
        question = "这个计划有哪些风险？"
        message.fill(question)
        page.get_by_role("button", name="对话记录").click()
        expect(page.get_by_text("暂无对话", exact=True)).to_be_visible()
        back.click()
        expect(message).to_have_value(question)
        self.assertEqual(page.evaluate("chatRequests"), [])
        page.get_by_role("button", name="发送消息").click()
        expect(page.get_by_text("模拟回答", exact=True)).to_be_visible()
        request = page.evaluate("chatRequests[0]")
        self.assertEqual(request["messages"][1]["content"], question + "\n\n念头原文\n" + text)
        self.assertNotIn("火种", request["messages"][0]["content"])
        self.assertNotIn("另一条念头", str(request))
        self.assertEqual(request["thinking"]["type"], "disabled")
        page.get_by_role("button", name="新对话").click()
        expect(message).to_have_value("普通对话的草稿")
        expect(page.locator(".chat-source")).to_have_count(0)
        back.click()
        expect(page).to_have_url(self.base + "#/ideas/note")
        page.get_by_role("button", name="源码").click()
        page.get_by_role("textbox", name="念头正文").fill("后续改动")
        page.get_by_role("button", name="完成", exact=True).click()
        expect(page.get_by_role("button", name="打开念头：后续改动")).to_be_visible()
        page.reload()
        page.get_by_role("button", name="打开 AI 对话").click()
        page.get_by_role("button", name="对话记录").click()
        page.get_by_role("searchbox", name="搜索对话").fill("读书计划")
        page.get_by_role("button", name=question, exact=True).click()
        page.locator(".chat-source summary").click()
        expect(page.locator(".chat-source p")).to_have_text(text)
        message.fill("怎么调整？")
        message.press("Control+Enter")
        expect(page.get_by_text("模拟回答", exact=True)).to_have_count(2)
        followup = page.evaluate("chatRequests[0].messages")
        self.assertEqual(followup[:2], request["messages"])
        self.assertEqual([item["content"] for item in followup[2:]], ["模拟回答", "怎么调整？"])

    def test_new_idea_can_open_chat_without_key_and_return_to_same_note(self):
        page = self.page
        self.open_app(tab="ideas/new")
        text = "刚写下的想法"
        original = page.get_by_role("textbox", name="念头正文")
        original.fill(text)
        page.get_by_role("button", name="AI 润色").click()
        page.get_by_role("button", name="总结内容").click()
        expect(page.get_by_label("DeepSeek API Key", exact=True)).to_be_focused()
        expect(page.get_by_role("button", name="总结内容")).to_be_disabled()
        page.get_by_role("dialog").get_by_role("button", name="返回", exact=True).click()
        page.get_by_role("button", name="跳转 AI").click()
        expect(page.locator(".chat-source p")).to_have_text(text)
        expect(page.get_by_role("button", name="配置 API Key")).to_be_visible()
        page.get_by_role("button", name="返回", exact=True).click()
        expect(original).to_have_text(text)
        self.assertNotIn("#/ideas/new", page.url)

    def test_chat_history_fire_analysis_and_save_as_idea(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        self.seed(library(idea("其他念头不应进入对话"), key="mock-key"))
        markdown = "## 一步实践\n\n先做**最小动作**。\n\n| 场景 | 动作 |\n| --- | --- |\n| 早上 | 打开笔记 |"
        self.context.add_init_script(script=r"""
          window.chatRequests = [];
          const realFetch = window.fetch;
          window.fetch = async (url, options) => {
            if (url !== 'https://api.deepseek.com/chat/completions') return realFetch(url, options);
            chatRequests.push(JSON.parse(options.body));
            const content = window.testMarkdown;
            return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) +
              '\n\ndata: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
          };
        """)
        self.context.add_init_script(script=f"window.testMarkdown = {json.dumps(markdown)};")
        self.open_app(tab="fire")
        page.get_by_role("button", name="打开 AI 对话").click()
        expect(page.get_by_role("heading", name="AI 对话", exact=True)).to_have_class("sr-only")
        toolbar = page.get_by_role("banner")
        expect(toolbar).to_have_css("border-bottom-width", "0px")
        expect(toolbar.get_by_role("button", name="打开 AI 对话")).to_have_count(0)
        actions = toolbar.get_by_role("group", name="对话操作")
        expect(actions.get_by_role("button", name="对话记录")).to_have_text("")
        expect(actions.get_by_role("button", name="新对话")).to_have_text("")
        self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 320)
        message = page.get_by_role("textbox", name="输入消息")
        message.fill("第一段对话")
        page.get_by_role("button", name="发送消息").click()
        expect(page.get_by_role("heading", name="一步实践")).to_be_visible()
        expect(page.get_by_role("cell", name="打开笔记")).to_be_visible()
        expect(page.locator(".chat-markdown strong")).to_have_text("最小动作")
        first_url = page.url

        message.fill("展开说说")
        message.press("Control+Enter")
        expect(page.get_by_role("button", name="存为念头")).to_have_count(2)
        followup = page.evaluate("chatRequests[1].messages.slice(1)")
        self.assertEqual([item["role"] for item in followup], ["user", "assistant", "user"])
        self.assertEqual([item["content"] for item in followup], ["第一段对话", markdown, "展开说说"])
        page.get_by_role("button", name="新对话").click()
        expect(message).to_have_value("")
        expect(page.get_by_role("heading", name="一步实践")).to_have_count(0)
        page.get_by_role("button", name="对话记录").click()
        expect(page.get_by_role("heading", name="对话记录", exact=True)).to_have_class("sr-only")
        expect(toolbar.get_by_role("button", name="返回", exact=True)).to_have_text("")
        expect(message).not_to_be_visible()
        expect(page.get_by_role("button", name="新对话")).not_to_be_visible()
        page.get_by_role("button", name="第一段对话", exact=True).click()
        expect(page).to_have_url(first_url)
        expect(page.get_by_role("button", name="存为念头")).to_have_count(2)
        page.get_by_role("button", name="返回", exact=True).click()
        expect(page).to_have_url(self.base + "#/fire")

        card = page.locator("#fire-method-if-then")
        title = card.get_by_role("heading").inner_text()
        actions = card.locator(".fire-card-top button")
        expect(actions.nth(0)).to_have_accessible_name("收藏")
        expect(actions.nth(1)).to_have_accessible_name("复制卡片")
        expect(actions.nth(2)).to_have_accessible_name(f"AI 解读「{title[:20]}」")
        expect(actions.nth(3)).to_have_accessible_name(f"删除「{title[:20]}」")
        actions.nth(2).click()
        expect(page.get_by_role("heading", name="一步实践")).to_be_visible()
        request = page.evaluate("chatRequests[2]")
        self.assertEqual(request["thinking"]["type"], "enabled")
        source = request["messages"][1]["content"]
        self.assertIn(title, source)
        self.assertIn("选一个会自然遇到的触发条件。", source)
        self.assertIn("Gollwitzer", source)
        self.assertNotIn("其他念头", source)
        self.assertNotIn("第一段对话", source)
        page.locator(".chat-source summary").click()
        expect(page.locator(".chat-source p")).to_be_visible()
        page.get_by_role("button", name="存为念头").click()
        expect(page.get_by_role("button", name="查看念头")).to_be_visible()
        expect(page.get_by_text("已存为念头", exact=True)).to_be_visible()
        fire_url = page.url
        page.reload()
        expect(page).to_have_url(fire_url)
        expect(page.get_by_role("heading", name="一步实践")).to_be_visible()
        page.get_by_role("button", name="查看念头").click()
        page.get_by_role("button", name="源码").click()
        expect(page.get_by_role("textbox", name="念头正文")).to_have_value(markdown)
        self.assertEqual([entry["text"] for entry in page.evaluate(READ_DB, "data")["ideas"]], [markdown, "其他念头不应进入对话"])

    def test_chat_scroll_keeps_composer_at_bottom_and_history_on_its_own_page(self):
        page = self.page
        data = library(key="mock-key")
        data["chats"] = [
            dict(id=f"chat-{index}", messages=[
                dict(id=f"question-{index}", role="user", content=f"对话 {index}"),
                dict(id=f"answer-{index}", role="assistant", content="\n\n".join(f"回复第 {line} 段" for line in range(70))),
            ])
            for index in range(30)
        ]
        self.seed(data)
        for width, height in ((390, 844), (1280, 800)):
            with self.subTest(width=width):
                page.set_viewport_size({"width": width, "height": height})
                self.open_app(tab="ai/chat-0")
                scroll = page.locator(".chat-scroll")
                form = page.locator(".chat-form")
                message = page.get_by_role("textbox", name="输入消息")
                expect(message).to_be_in_viewport()
                box = form.bounding_box()
                bottom = box["y"] + box["height"]
                self.assertAlmostEqual(bottom, height - 10, delta=2)
                expect(page.get_by_text("回复第 69 段", exact=True)).to_be_in_viewport()
                scroll.hover()
                page.mouse.wheel(0, -10_000)
                expect(page.get_by_text("回复第 0 段", exact=True)).to_be_in_viewport()
                page.mouse.wheel(0, 10_000)
                expect(page.get_by_text("回复第 69 段", exact=True)).to_be_in_viewport()
                box = form.bounding_box()
                self.assertAlmostEqual(box["y"] + box["height"], bottom, delta=2)
                self.assertEqual(page.evaluate("window.scrollY"), 0)

                message.fill("保留未发送的输入")
                page.get_by_role("button", name="对话记录").click()
                expect(page.get_by_role("region", name="对话记录")).to_be_visible()
                expect(page.get_by_role("region", name="当前对话")).to_have_count(0)
                expect(message).not_to_be_visible()
                expect(page.get_by_role("button", name="对话 29", exact=True)).not_to_be_in_viewport()
                page.get_by_role("button", name="对话 0", exact=True).hover()
                page.mouse.wheel(0, 10_000)
                expect(page.get_by_role("button", name="对话 29", exact=True)).to_be_in_viewport()
                page.go_back()
                expect(page).to_have_url(self.base + "#/ai/chat-0")
                expect(message).to_have_value("保留未发送的输入")

    def test_fire_chat_without_key_waits_for_setup_and_composer_fits_keyboard(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        self.open_app(tab="fire")
        page.locator(".quote-hero").get_by_role("button", name="AI 解读", exact=False).first.click()
        expect(page.get_by_text("请深度解读这张火种卡。")).to_be_visible()
        expect(page.get_by_role("button", name="发送消息")).to_be_disabled()
        page.get_by_role("button", name="配置 API Key").click()
        settings = page.get_by_role("dialog", name="设置", exact=True)
        expect(settings.get_by_role("heading", name="DeepSeek", exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(settings).not_to_be_visible()
        page.evaluate("""() => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: 500 });
          visualViewport.dispatchEvent(new Event('resize'));
        }""")
        form = page.locator(".chat-form").bounding_box()
        self.assertAlmostEqual(form["y"] + form["height"], 490, delta=2)
        page.evaluate("""() => {
          Object.defineProperty(visualViewport, 'offsetTop', { configurable: true, value: 42 });
          visualViewport.dispatchEvent(new Event('scroll'));
        }""")
        form = page.locator(".chat-form").bounding_box()
        self.assertAlmostEqual(form["y"] + form["height"], 532, delta=2)
        page.get_by_role("button", name="删除当前对话").click()
        page.get_by_role("button", name="删除对话", exact=True).click()
        expect(page).to_have_url(self.base + "#/ai")
        page.get_by_role("button", name="对话记录").click()
        expect(page.get_by_text("暂无对话")).to_be_visible()
        page.get_by_role("button", name="返回", exact=True).click()
        expect(page).to_have_url(self.base + "#/ai")
        expect(page.get_by_role("textbox", name="输入消息")).to_be_visible()

    def test_nested_settings_close_preserves_parent_and_focus(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.page.emulate_media(reduced_motion="reduce", color_scheme="dark")
        self.open_app()
        settings = self.settings()
        button = settings.get_by_role("button", name="查看最近删除")
        button.click()
        trash = self.page.get_by_role("dialog", name="最近删除")
        expect(trash).to_be_visible()
        self.page.keyboard.press("Escape")
        expect(trash).not_to_be_visible()
        expect(settings).to_be_visible()
        expect(button).to_be_focused()
        self.page.keyboard.press("Escape")
        expect(settings).not_to_be_visible()
        expect(self.page.get_by_role("button", name="打开设置")).to_be_focused()
        self.assertFalse(self.page.evaluate("document.documentElement.classList.contains('modal-open')"))

    def test_responsive_navigation_and_theme_selection(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        page.emulate_media(reduced_motion="reduce", color_scheme="light")
        self.seed(library(*(idea(f"滚动验证 {index}", f"note-{index}") for index in range(35))))
        self.open_app()

        dock = page.locator(".bottom-nav")
        expect(dock).to_be_visible()
        expect(dock.get_by_role("button")).to_have_text(["念头", "归档", "目标", "火种"])
        expect(dock).to_have_css("position", "fixed")
        self.assertEqual(dock.evaluate("el => getComputedStyle(el, '::before').backgroundColor"), "rgb(255, 255, 255)")
        self.assertTrue(dock.evaluate("""el => [...el.querySelectorAll('button')].every(button => {
          const box = button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
        })"""))
        initial_add = page.locator(".floating-add").bounding_box()
        initial_nav = dock.bounding_box()
        for name, tab in (("目标", "goals"), ("火种", "fire"), ("念头", "ideas")):
            item = dock.get_by_role("button", name=name, exact=True)
            item.click()
            expect(page).to_have_url(self.base + "#/" + tab)
            expect(item).to_have_attribute("aria-current", "page")
            expect(dock.locator('[aria-current="page"]')).to_have_count(1)
            self.assertGreaterEqual(item.bounding_box()["height"], 44)
            self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 320)
            expect(page.locator(".topbar")).to_be_visible()
            expect(page.locator("main h1")).to_have_text(name)
            expect(page.locator("main h1")).to_have_class("sr-only")
            expect(page.locator(".collection-header, .filter-strip, .fire-tabs")).to_have_count(0)
            actions = page.locator(".topbar-actions")
            expect(page.locator(".topbar .collection-filter")).to_have_accessible_name(
                "目标排序" if tab == "goals" else name + "筛选")
            expect(actions.get_by_role("button").first).to_have_accessible_name("全局搜索")
            add = page.get_by_role("button", name="新增" + name, exact=True)
            expect(add).to_be_visible()
            expect(add).to_have_css("position", "fixed")
            box = add.bounding_box()
            self.assertGreaterEqual(box["width"], 44)
            self.assertGreater(box["x"], 240)
            nav = dock.bounding_box()
            self.assertLess(nav["x"] + nav["width"], box["x"])
            self.assertEqual(box, initial_add)
            self.assertEqual(nav, initial_nav)
            expect(page.locator(".page-container")).to_have_css("animation-name", "none")

            if tab == "goals":
                add.click()
                editor = page.get_by_role("dialog", name="新增目标")
                editor.get_by_placeholder("标题").fill("每周跑步")
                editor.get_by_role("button", name="保存").click()
                expect(page.get_by_text("每周跑步", exact=True)).to_be_visible()
            elif tab == "fire":
                page.evaluate("window.scrollTo({ top: 1000, behavior: 'instant' })")
                back = page.get_by_role("button", name="回到顶部")
                expect(back).to_be_visible()
                self.assertEqual(add.bounding_box(), box)
                self.assertLess(back.bounding_box()["y"] + back.bounding_box()["height"], box["y"])
                add.click()
                editor = page.get_by_role("dialog", name="添一张火种")
                editor.get_by_role("button", name="燃句", exact=False).click()
                editor.get_by_role("textbox", name="那一句话").fill("先走一小步。")
                editor.get_by_role("button", name="收进火种").click()
                expect(page.locator(".fire-quote").get_by_text("先走一小步。", exact=True)).to_be_visible()

        page.evaluate("window.scrollTo({ top: 1000, behavior: 'instant' })")
        self.assertGreater(page.evaluate("window.scrollY"), 0)
        dock.get_by_role("button", name="念头", exact=True).click()
        self.assertEqual(page.evaluate("window.scrollY"), 0)

        page.get_by_role("button", name="切换到深色主题").click()
        expect(page.locator("html")).to_have_attribute("data-theme", "dark")
        page.get_by_role("button", name="切换到浅色主题").click()
        expect(page.locator("html")).to_have_attribute("data-theme", "light")

        page.emulate_media(forced_colors="active")
        current = dock.get_by_role("button", name="念头", exact=True)
        expect(current).to_have_css("outline-style", "solid")
        page.emulate_media(forced_colors="none")
        page.set_viewport_size({"width": 980, "height": 390})
        desktop = page.locator(".desktop-nav")
        expect(desktop.get_by_role("button", name="念头", exact=True)).to_have_attribute("aria-current", "page")
        expect(dock).not_to_be_visible()
        desktop_add = page.get_by_role("button", name="新增念头", exact=True)
        expect(desktop_add).to_have_text("新增念头")
        expect(desktop_add).to_have_css("position", "fixed")

    def test_collection_actions_fit_and_filter_from_the_sticky_bar(self):
        page = self.page
        tag = "项目计划和周末读书复盘记录"
        self.seed(library(dict(idea("第一条"), tags=[tag]), idea("第二条", "other")))
        self.open_app()
        bar = page.locator(".topbar")
        trigger = bar.locator(".collection-filter")

        def check_bar():
            for width in (320, 360, 390, 980, 1366):
                page.set_viewport_size({"width": width, "height": 740})
                self.assertTrue(bar.evaluate("""el => {
                    const buttons = [...el.querySelectorAll('button')].filter(b => b.offsetWidth)
                    const label = el.querySelector('.collection-filter:not(.is-active) span')
                    if (label?.offsetWidth && label.scrollWidth > label.clientWidth) return false
                    return document.documentElement.scrollWidth <= innerWidth && buttons.every(b => {
                        const r = b.getBoundingClientRect()
                        return r.left >= 0 && r.right <= innerWidth &&
                            b.contains(document.elementFromPoint(r.left + 2, r.top + r.height / 2)) &&
                            b.contains(document.elementFromPoint(r.right - 2, r.top + r.height / 2))
                    })
                }"""), width)

        check_bar()
        expect(bar.get_by_role("button", name="单列列表")).to_be_visible()
        page.locator(".idea-card-tags button").click()
        expect(trigger).to_have_accessible_name("念头筛选，" + tag)
        check_bar()
        bar.get_by_role("button", name="取消当前筛选").click()
        expect(trigger).to_be_focused()
        bar.get_by_role("button", name="火种", exact=True).click()
        saved = bar.get_by_role("button", name="我的收藏")
        expect(saved).to_be_visible()
        check_bar()
        page.set_viewport_size({"width": 320, "height": 680})
        page.locator('.deck-method [data-slot="0"] .save-button').click()
        page.evaluate("scrollTo({top: 900, behavior: 'instant'})")
        saved.click()
        expect(saved).to_have_attribute("aria-pressed", "true")
        expect(page.locator(".fire-card")).to_have_count(1)
        self.assertEqual(page.evaluate("scrollY"), 0)
        saved.click()
        expect(page.locator(".fire-decks")).to_be_visible()
        page.evaluate("scrollTo({top: 900, behavior: 'instant'})")
        trigger.click()
        page.get_by_role("dialog", name="火种筛选").get_by_role("button", name="学习与记忆").click()
        expect(bar.locator(".filter-reset")).to_be_visible()
        expect(trigger).to_be_focused()
        self.assertEqual(page.evaluate("scrollY"), 0)
        check_bar()

    def test_direct_tab_switch_keeps_add_button_and_icon_in_place(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        self.seed(library(idea("一条念头", "example")))
        self.open_app()
        page.evaluate("""() => {
          const button = document.querySelector('.floating-add')
          const icon = button.querySelector('svg')
          const box = button.getBoundingClientRect()
          window.dockProblems = []
          function check() {
            const rect = button.getBoundingClientRect()
            const style = getComputedStyle(button)
            if (!button.isConnected || icon !== document.querySelector('.floating-add svg')
              || style.opacity !== '1' || style.visibility !== 'visible'
              || rect.x !== box.x || rect.y !== box.y || rect.width !== box.width)
              dockProblems.push(location.hash)
            window.checkFrame = requestAnimationFrame(check)
          }
          check()
        }""")
        for name in ("火种", "目标", "念头"):
            page.locator(".bottom-nav").get_by_role("button", name=name).click()
            expect(page.locator("main h1")).to_have_text(name)
            expect(page.locator(".floating-add")).to_have_accessible_name("新增" + name)
            # The empty illustration can float in place. Content must appear
            # immediately, without a page slide or a second wave of card fades.
            animations = page.locator("main").evaluate("""el => [el, ...el.querySelectorAll('*')]
              .map(node => getComputedStyle(node).animationName)
              .filter(name => name !== 'none' && name !== 'hoverFlight')""")
            self.assertEqual(animations, [])
            page.evaluate("() => new Promise(resolve => requestAnimationFrame(resolve))")
        self.assertEqual(page.evaluate("() => { cancelAnimationFrame(checkFrame); return dockProblems }"), [])

    def test_lazy_tab_switch_keeps_content_and_honors_latest_tap(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        pending = []
        page.route("**/assets/FireView-*.js", lambda route: pending.append(route))
        self.open_app()
        dock = page.locator(".bottom-nav")
        with page.expect_request("**/assets/FireView-*.js"):
            dock.get_by_role("button", name="火种").click()
        expect(page).to_have_url(self.base + "#/fire")
        expect(page.locator("main h1")).to_have_text("念头")
        dock.get_by_role("button", name="念头").click()
        expect(page).to_have_url(self.base + "#/ideas")
        pending[0].continue_()
        page.wait_for_load_state("networkidle")
        expect(page.locator("main h1")).to_have_text("念头")
        dock.get_by_role("button", name="火种").click()
        expect(page.locator("main h1")).to_have_text("火种")
        deck = page.get_by_role("region", name="翻阅科学方法")
        deck.focus()
        page.keyboard.press("ArrowRight")
        page.keyboard.press("ArrowRight")
        expect(deck.locator('[data-slot="0"] .deck-count b')).to_have_text("3")
        self.assertTrue(deck.evaluate("""el => Math.abs(
          el.querySelector('.deck-viewport').offsetHeight -
          el.querySelector('[data-slot="0"]').offsetHeight) < 2"""))

    def test_modal_exit_tracks_real_transition_and_restores_focus(self):
        page = self.page
        self.open_app()
        trigger = page.get_by_role("button", name="打开设置")
        trigger.click()
        dialog = page.locator("dialog[open]")
        dialog.evaluate("el => Promise.all(el.getAnimations().map(a => a.finished))")
        page.evaluate("""() => {
          window.exitEvents = []
          document.addEventListener('transitionend', e => {
            if (e.target.tagName === 'DIALOG' && !e.pseudoElement)
              exitEvents.push(e.propertyName)
          }, true)
        }""")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()
        self.assertIn("transform", page.evaluate("exitEvents"))

    def test_empty_collection_art_and_transparency_preference(self):
        page = self.page
        page.set_viewport_size({"width": 375, "height": 740})
        self.open_app()
        art = page.locator("main .lakeside")
        expect(art.locator("svg.mountains")).to_be_visible()
        expect(art).to_have_css("pointer-events", "none")
        self.assertLessEqual(art.bounding_box()["y"] + art.bounding_box()["height"],
                             page.locator(".bottom-nav").bounding_box()["y"] + 1)
        self.assertTrue(page.locator(".empty-art").evaluate("img => img.naturalWidth > 0"))
        expect(page.get_by_role("button", name="新增念头")).to_be_in_viewport()
        session = self.context.new_cdp_session(page)
        session.send("Emulation.setEmulatedMedia", {"features": [
            {"name": "prefers-reduced-transparency", "value": "reduce"}]})
        settings = self.settings()
        expect(settings).to_have_css("background-color", "rgb(255, 255, 255)")
        self.assertEqual(settings.evaluate("el => getComputedStyle(el, '::backdrop').backdropFilter"), "none")

    def test_editor_toolbar_tracks_the_visual_viewport(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        page.emulate_media(reduced_motion="reduce")
        self.open_app()
        page.get_by_role("button", name="新增念头", exact=True).click()
        expect(page.get_by_role("textbox", name="念头正文")).to_be_focused()
        expect(page.get_by_role("navigation", name="主导航")).to_have_count(0)
        page.evaluate("""() => {
          Object.defineProperty(visualViewport, 'height', { configurable: true, value: 380 });
          visualViewport.dispatchEvent(new Event('resize'));
        }""")
        done = page.get_by_role("button", name="完成", exact=True)
        page.wait_for_function("""() => document.querySelector('.detail-done')
          .getBoundingClientRect().bottom <= visualViewport.height""")
        page.get_by_role("textbox", name="念头正文").fill("窄屏键盘打开后可以完成。")
        done.click()
        expect(page.get_by_text("窄屏键盘打开后可以完成。", exact=True)).to_be_visible()

    def test_clear_search_then_open_a_thought_in_one_click(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        self.seed(library(idea("搜索后继续写")))
        self.open_app()
        dialog = self.search_dialog()
        search = dialog.get_by_role("searchbox")
        search.fill("继续写")
        page.get_by_role("button", name="清空搜索").click()
        expect(search).to_have_value("")
        search.fill("继续写")
        search.press("ArrowDown")
        result = dialog.get_by_role("button", name="搜索后继续写", exact=True)
        expect(result).to_be_focused()
        result.press("Enter")
        expect(page.get_by_role("textbox", name="念头正文")).to_have_text("搜索后继续写")
        expect(page.get_by_role("searchbox")).to_have_count(0)
        page.evaluate("""() => localStorage.setItem('shiyan:composer-draft',
          JSON.stringify({text: '待完善的提纲', tags: ['草稿检索'], updatedAt: 1}))""")
        dialog = self.search_dialog()
        dialog.get_by_role("searchbox").fill("草稿检索")
        dialog.get_by_role("button", name="待完善的提纲", exact=False).click()
        expect(page.get_by_role("textbox", name="念头正文")).to_have_text("待完善的提纲")

    def test_global_search_reveals_paginated_tasks_and_fire_across_pages(self):
        goals = []
        for i in range(32):
            task = dict(id="step", title="回顾北辰" if i == 0 else "整理记录", done=True,
                        createdAt=i + 1, updatedAt=i + 1, completedAt=i + 1, dueDate=None, priority="normal")
            goals.append(dict(id=f"g{i}", title=f"项目 {i}", why="北辰归档" if i == 0 else "", domain="work",
                              dueDate=None, createdAt=i + 1, updatedAt=i + 1, tasks=[task]))
        state = library(idea("这是北辰笔记"), goals=goals)
        state["fireCards"] = [
            dict(id=f"q{i}", kind="quote", body="回顾北辰的方法" if i == 0 else f"摘录 {i}",
                 theme="回望", attribution="我的摘录", source="", createdAt=i + 1, updatedAt=i + 1)
            for i in reversed(range(14))
        ]
        self.seed(state)
        self.open_app(tab="fire")
        expect(self.page.locator("#fire-q0")).to_have_count(0)

        self.page.keyboard.press("Control+k")
        dialog = self.page.get_by_role("dialog", name="全局搜索", exact=True)
        search = dialog.get_by_role("searchbox")
        search.fill("北辰")
        expect(dialog.get_by_role("status")).to_have_text("找到 4 条结果")
        dialog.get_by_role("button", name="回顾北辰 任务", exact=False).click()
        row = self.page.locator('.task-row[id="task-g0/step"]')
        expect(row).to_be_focused()
        self.assertTrue(self.page.url.endswith("#/goals/g0/step"))
        expect(self.page.get_by_role("button", name="已达成", exact=False)).to_have_attribute("aria-expanded", "true")

        dialog = self.search_dialog()
        dialog.get_by_role("searchbox").fill("北辰")
        dialog.get_by_role("button", name="回顾北辰的方法", exact=False).click()
        expect(self.page.locator("#fire-q0")).to_be_focused()
        self.page.go_back()
        expect(row).to_be_focused()

    def test_search_finds_full_notes_and_keeps_counts_when_showing_more(self):
        prefix = "## 测试长笔记\n\n" + "**正文**与[链接](https://example.com)。\n\n" * 70
        notes = [idea(f"长篇 {i}\n\n{prefix}独有的末尾标记", f"long-{i}") for i in range(11)]
        self.seed(library(*notes))
        self.open_app()
        expect(self.page.locator(".idea-card-text").first).not_to_contain_text("独有的末尾标记")

        dialog = self.search_dialog()
        search = dialog.get_by_role("searchbox")
        search.fill("长篇")
        search.fill("独有的末尾标记")
        expect(dialog.get_by_role("status")).to_have_text("找到 11 条结果")
        expect(dialog.locator(".search-result")).to_have_count(8)
        dialog.get_by_role("button", name="显示更多念头").click()
        expect(dialog.locator(".search-result")).to_have_count(11)
        expect(dialog.get_by_role("status")).to_have_text("找到 11 条结果")
        dialog.locator(".search-result").last.click()
        expect(self.page.get_by_role("textbox", name="念头正文")).to_contain_text("独有的末尾标记")

    def test_large_archive_grows_across_months_and_returns_to_loaded_row(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        stamp = page.evaluate("new Date(2026, 5, 1).getTime()")
        self.seed(library(*(dict(idea(f"归档记录 {i}", str(i)), createdAt=stamp-i*86400000)
                            for i in range(145))))
        self.open_app(tab="archive")
        rows = page.locator(".archive-row")
        expect(rows).to_have_count(60)
        expect(page.locator(".archive-heading")).to_contain_text("共 145 则念头")
        rows.last.scroll_into_view_if_needed()
        expect(rows).to_have_count(120)
        rows.nth(85).scroll_into_view_if_needed()
        position = page.evaluate("scrollY")
        rows.nth(85).click()
        expect(page.get_by_role("textbox", name="念头正文")).to_have_text("归档记录 85")
        page.go_back()
        expect(rows.nth(85)).to_be_in_viewport()
        self.assertEqual(page.evaluate("scrollY"), position)
        rows.last.scroll_into_view_if_needed()
        expect(rows).to_have_count(145)
        expect(rows.last.locator("span")).to_have_text("归档记录 144")
        self.assertEqual(len(set(page.locator(".archive-month h2").all_inner_texts())),
                         page.locator(".archive-month").count())

    def test_large_history_search_includes_unmounted_conversations(self):
        page = self.page
        state = library()
        state["chats"] = [dict(id=str(i), messages=[
            dict(id=f"u{i}", role="user", content=f"对话 {i}"),
            dict(id=f"a{i}", role="assistant", content="Ｍｅｍｏ散步" if i == 132 else "阅读"),
        ]) for i in range(140)]
        self.seed(state)
        self.open_app(tab="ai?view=history")
        items = page.locator(".history-item")
        expect(items).to_have_count(60)
        items.last.scroll_into_view_if_needed()
        expect(items).to_have_count(120)
        field = page.get_by_role("searchbox", name="搜索对话")
        field.fill("memo散步")
        expect(items).to_have_text(["对话 132"])
        field.fill("")
        expect(items).to_have_count(60)

    def test_archive_opens_ideas_restores_scroll_and_filters_by_tag(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        midnight = page.evaluate("new Date(2024, 2, 1).getTime()")
        old = dict(idea("二月最后一则", "old"), tags=["随记"], createdAt=midnight - 1,
                   updatedAt=midnight + 900, pinned=True, pinnedAt=midnight + 900)
        recent = dict(idea("## 三月开篇\n\n正文"), tags=["随记"], createdAt=midnight, updatedAt=midnight)
        self.seed(library(old, recent, *(idea(f"早期记录 {i}", f"item-{i}") for i in range(24))))
        self.open_app()
        nav = page.locator(".desktop-nav").get_by_role("button", name="归档")
        nav.click()
        expect(nav).to_have_attribute("aria-current", "page")
        expect(page).to_have_url(self.base + "#/archive")
        expect(page.locator(".archive-heading")).to_contain_text("共 26 则念头")
        expect(page.locator(".archive-month h2")).to_have_text(["2024年3月", "2024年2月", "1970年1月"])
        rows = page.locator(".archive-row")
        expect(rows.first.locator("span")).to_have_text("三月开篇")
        expect(rows.nth(1).locator("time")).to_have_text("02-29")
        rows.last.scroll_into_view_if_needed()
        position = page.evaluate("scrollY")
        self.assertGreater(position, 0)
        rows.last.click()
        expect(page.get_by_role("textbox", name="念头正文")).to_have_text("早期记录 23")
        page.get_by_role("button", name="完成", exact=True).click()
        expect(rows.last).to_be_in_viewport()
        self.assertEqual(page.evaluate("scrollY"), position)
        rows.last.click()
        expect(page.locator(".topbar-back")).to_have_text("归档")
        page.go_back()
        expect(rows.last).to_be_in_viewport()
        page.locator(".archive-heading").get_by_role("button", name="随记，2 则念头").click()
        expect(page).to_have_url(self.base + "#/ideas")
        expect(page.locator(".idea-card")).to_have_count(2)
        expect(page.locator(".idea-filter-summary")).to_contain_text("随记")
        page.get_by_role("button", name="取消筛选", exact=True).click()
        expect(page.locator(".idea-card")).to_have_count(26)

    def test_mobile_calendar_preserves_scroll_until_filter_is_cleared(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        page.set_viewport_size({"width": 320, "height": 680})
        early = [dict(idea(f"早期记录 {i}", f"item-{i}"), tags=["早期"]) for i in range(24)]
        self.seed(library(idea("一则新念头"), *early))
        self.open_app()
        page.locator(".idea-card-tags button").first.click()
        expect(page.locator(".idea-card")).to_have_count(24)
        page.evaluate("scrollTo(0, 900)")
        back = page.locator(".back-to-top.is-visible")
        expect(back).to_be_visible()
        toggle = page.get_by_role("button", name="日历和标签", exact=True)
        # Locator.click scrolls a sticky control toward the viewport center before clicking it.
        box = toggle.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.click(x, y)
        expect(page.locator(".idea-calendar")).to_be_visible()
        expect(back).not_to_be_visible()
        page.mouse.click(x, y)
        expect(back).to_be_visible()
        self.assertEqual(page.evaluate("scrollY"), 900)
        page.get_by_role("button", name="取消筛选", exact=True).click()
        expect(page.locator(".idea-card")).to_have_count(25)
        self.assertEqual(page.evaluate("scrollY"), 0)

    def test_calendar_date_and_tag_panel_on_desktop_and_phone(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        page.clock.set_fixed_time("2024-03-31T12:00:00+08:00")
        midnight = page.evaluate("new Date(2024, 2, 1).getTime()")
        self.seed(library(
            dict(idea("二月笔记", "old"), tags=["二月"], createdAt=midnight - 1, updatedAt=midnight + 1),
            dict(idea("三月笔记"), tags=[f"标签{i}" for i in range(10)], createdAt=midnight, updatedAt=midnight),
        ))
        self.open_app()
        toggle = page.get_by_role("button", name="日历和标签", exact=True)
        panel = page.locator(".idea-browse")
        month = panel.locator(".idea-calendar h2")
        leap_day = panel.get_by_role("button", name="2024-02-29")
        cards = page.locator(".idea-card")
        toggle.click()
        expect(month).to_have_text("2024年3月")
        self.assertLess(panel.bounding_box()["x"], cards.first.bounding_box()["x"])
        panel.get_by_role("button", name="上个月").click()
        expect(month).to_have_text("2024年2月")
        leap_day.click()
        expect(cards).to_have_count(1)
        expect(cards).to_contain_text("二月笔记")
        expect(leap_day).to_have_attribute("aria-pressed", "true")
        leap_day.click()
        expect(cards).to_have_count(2)
        panel.get_by_role("button", name="下个月").click()
        expect(month).to_have_text("2024年3月")
        expect(panel.locator(".tag-chip")).to_have_count(9)
        panel.get_by_role("button", name="全部").click()
        expect(panel.locator(".tag-chip")).to_have_count(11)
        panel.get_by_role("button", name="标签9，1 则念头").click()
        expect(cards).to_contain_text("三月笔记")
        panel.get_by_role("button", name="收起", exact=True).click()
        expect(panel.locator(".tag-chip[aria-pressed=true]")).to_contain_text("标签9")
        toggle.click()
        expect(panel).to_have_count(0)

        page.set_viewport_size({"width": 320, "height": 680})
        page.locator(".bottom-nav").get_by_role("button", name="归档").click()
        expect(page.locator(".archive-row")).to_have_count(2)
        toggle.click()
        expect(panel).to_be_visible()
        self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), 320)
        page.keyboard.press("Escape")
        expect(toggle).to_be_focused()
        expect(panel).to_have_count(0)
        toggle.click()
        panel.get_by_role("button", name="收起日历和标签").click(position={"x": 2, "y": 2})
        expect(panel).to_have_count(0)
        toggle.click()
        leap_day.click()
        expect(panel).to_have_count(0)
        expect(cards).to_contain_text("二月笔记")
        cards.locator(".idea-card-open").click()
        page.get_by_role("button", name="完成", exact=True).click()
        expect(page.locator(".idea-filter-summary")).to_contain_text("2024-02-29")
        toggle.click()
        expect(month).to_have_text("2024年2月")
        expect(leap_day).to_have_attribute("aria-pressed", "true")
        toggle.click()
        cards.locator(".idea-card-trash").click()
        expect(page.locator(".idea-filter-summary")).to_have_count(0)
        expect(cards).to_contain_text("三月笔记")
        page.locator(".bottom-nav").get_by_role("button", name="归档").click()
        expect(page.locator(".archive-row")).to_have_count(1)
        page.get_by_role("button", name="撤回", exact=True).click()
        expect(page.locator(".archive-row")).to_have_count(2)

    def test_idea_layout_tag_search_ime_and_pin(self):
        page = self.page
        notes = [dict(idea(f"记录 {i}", f"id-{i}"), tags=[f"标签{i:02}"]) for i in range(15)]
        notes[0]["tags"].extend(["随手记", "灵感", "摄影", "声音日记"])
        self.seed(library(*notes))
        self.open_app()
        cards = page.locator(".idea-card")
        expect(cards).to_have_count(len(notes))
        self.assertEqual(cards.nth(0).bounding_box()["y"], cards.nth(1).bounding_box()["y"])
        page.get_by_role("button", name="单列列表").click()
        expect(page.locator(".idea-grid")).to_have_attribute("data-layout", "list")
        self.assertLess(cards.nth(0).bounding_box()["y"], cards.nth(1).bounding_box()["y"])
        extra = cards.get_by_role("button", name="声音日记")
        expect(extra).to_have_count(0)
        cards.get_by_role("button", name="展开其余 2 个标签").click()
        extra.click()
        expect(cards).to_have_count(1)
        cards.get_by_role("button", name="收起标签").click()
        expect(extra).to_have_attribute("aria-pressed", "true")
        extra.click()
        expect(cards).to_have_count(len(notes))
        page.get_by_role("button", name="标签00", exact=True).click()
        expect(cards).to_have_count(1)
        page.get_by_role("button", name="取消当前筛选").click()
        expect(cards).to_have_count(len(notes))
        page.get_by_role("button", name="念头筛选").click()
        dialog = page.get_by_role("dialog", name="念头筛选")
        dialog.get_by_role("searchbox", name="查找筛选项").fill("14")
        expect(dialog.locator(".choice-tags button")).to_have_count(1)
        dialog.get_by_role("button", name="标签14").click()
        expect(cards).to_have_count(1)
        cards.get_by_role("button", name="打开念头：记录 14").click()
        page.get_by_role("button", name="分类标签 1 个").click()
        tags = page.get_by_role("dialog", name="分类标签")
        field = tags.get_by_role("textbox", name="标签")
        field.fill("冬天")
        field.evaluate("field => field.dispatchEvent(new KeyboardEvent('keydown', "
                       "{key:'Enter', bubbles:true, isComposing:true}))")
        expect(tags.get_by_role("button", name="移除标签 冬天")).to_have_count(0)
        field.press("Enter")
        expect(tags.get_by_role("button", name="移除标签 冬天")).to_be_visible()
        tags.get_by_role("button", name="完成").click()
        page.get_by_role("button", name="更多念头操作").click()
        page.get_by_role("button", name="置顶这一念").click()
        expect(page.get_by_role("img", name="已置顶")).to_be_visible()
        page.get_by_role("button", name="完成", exact=True).click()
        expect(cards).to_have_count(1)
        page.reload()
        expect(cards).to_have_count(len(notes))
        expect(page.get_by_role("button", name="单列列表")).to_have_attribute("aria-pressed", "true")
        expect(cards.first).to_contain_text("冬天")
        page.get_by_role("button", name="双列卡片").click()
        expect(page.locator(".idea-grid")).to_have_attribute("data-layout", "grid")

    def test_goal_add_tap_while_view_is_loading(self):
        page = self.browser.new_page(service_workers="block", has_touch=True, is_mobile=True,
                                     viewport={"width": 390, "height": 740})
        self.addCleanup(page.close)
        requests = []
        page.route("**/GoalsView-*.js", lambda route: requests.append(route))
        page.goto(self.base + "#/goals", wait_until="domcontentloaded")
        page.locator(".floating-add").tap()
        expect(page.locator(".goals-view")).to_have_count(0)
        self.assertTrue(requests)
        for request in requests:
            request.continue_()
        dialog = page.get_by_role("dialog", name="新增目标")
        expect(dialog.get_by_placeholder("标题")).to_be_focused()
        dialog.get_by_role("button", name="添加清单项").tap()
        item = dialog.get_by_placeholder("清单项")
        item.fill("第一项")
        item.press("Enter")
        item.last.fill("第二项")
        item.first.tap()
        dialog.get_by_role("button", name="删除第 1 项").tap()
        expect(item).to_have_count(1)
        expect(item).to_have_value("第二项")

    def test_goal_checklist_create_reorder_edit_cancel_and_reload(self):
        page = self.page
        page.set_viewport_size({"width": 320, "height": 680})
        page.emulate_media(reduced_motion="reduce")
        self.open_app(tab="goals")
        page.get_by_role("button", name="新增目标", exact=True).first.click()
        dialog = page.get_by_role("dialog", name="新增目标")
        title = dialog.get_by_placeholder("标题")
        expect(title).to_be_focused()
        expect(dialog.locator(".field-label, .domain-picker, input[type=date]")).to_have_count(0)
        dialog.get_by_role("button", name="保存").click()
        expect(dialog.get_by_role("alert")).to_have_text("请输入标题")
        title.fill("整理十二张照片")
        title.press("Enter")
        expect(dialog.get_by_placeholder("说明")).to_be_focused()
        dialog.get_by_placeholder("说明").fill("送给家人")
        dialog.get_by_role("button", name="添加清单项").click()
        rows = page.locator(".checklist-text")
        for i, text in enumerate(["选片", "打印", "装订"]):
            field = rows.nth(i)
            expect(field).to_be_focused()
            field.fill(text)
            field.dispatch_event("keydown", {"key": "Enter", "isComposing": True})
            expect(rows).to_have_count(i + 1)
            field.press("Enter")
        rows.last.press("Backspace")
        expect(rows).to_have_count(3)
        dialog.get_by_role("checkbox", name="选片").click()
        grips = dialog.locator(".checklist-grip")
        grips.nth(2).drag_to(grips.first)
        expect(rows.first).to_have_value("装订")
        rows.first.press("Alt+ArrowDown")
        expect(rows.nth(1)).to_have_value("装订")
        expect(rows.nth(1)).to_be_focused()
        rows.last.press("Enter")  # Ignore a trailing blank row on save.
        dialog.get_by_role("button", name="保存").click()

        card = page.locator(".goal-card")
        expect(card.locator(".goal-why")).to_have_text("送给家人")
        expect(card.locator(".task-title")).to_have_text(["选片", "装订", "打印"])
        expect(card.get_by_role("checkbox").first).to_be_checked()
        edit = page.get_by_role("dialog", name="编辑目标")
        card.get_by_role("button", name="编辑目标").click()
        rows.first.fill("取消这次改动")
        edit.get_by_role("button", name="删除第 1 项").click()
        edit.get_by_role("button", name="关闭").click()
        expect(card.locator(".task-title")).to_have_text(["选片", "装订", "打印"])

        card.get_by_role("button", name="编辑目标").click()
        edit.get_by_placeholder("标题").fill("摄影集")
        rows.nth(1).click()
        edit.get_by_role("button", name="删除第 2 项").click()
        rows.last.fill("打印照片")
        edit.get_by_role("button", name="保存").click()
        expect(card.locator(".task-title")).to_have_text(["选片", "打印照片"])
        page.reload()
        expect(card.locator(".goal-title")).to_have_text("摄影集")
        expect(card.locator(".task-title")).to_have_text(["选片", "打印照片"])
        expect(card.get_by_role("checkbox").first).to_be_checked()
        stored = page.evaluate(READ_DB)
        self.assertIsNone(stored["goals"][0]["dueDate"])
        self.assertTrue(all(task["dueDate"] is None for task in stored["goals"][0]["tasks"]))
        self.assertEqual([entry["task"]["task"]["title"] for entry in stored["trash"]], ["装订"])

    def test_task_editor_and_completed_checklist(self):
        page = self.page
        page.emulate_media(reduced_motion="reduce")
        self.open_app(tab="goals")
        page.get_by_role("button", name="新增目标", exact=True).first.click()
        dialog = page.get_by_role("dialog", name="新增目标")
        dialog.get_by_placeholder("标题").fill("读书")
        dialog.get_by_role("button", name="添加清单项").click()
        dialog.get_by_placeholder("清单项").fill("读一章")
        dialog.get_by_role("checkbox").click()
        dialog.get_by_role("button", name="保存").click()
        completed = page.locator(".goal-list-completed")
        completed.locator(".task-title").click()
        task = page.get_by_role("dialog", name="编辑任务")
        expect(task.locator(".sheet-title, .field-label, .sheet-subtitle, input[type=date]")).to_have_count(0)
        expect(task.get_by_placeholder("任务")).to_be_focused()
        task.get_by_placeholder("任务").fill("读两章")
        task.get_by_role("button", name="要紧").click()
        task.get_by_role("button", name="保存").click()
        expect(completed.locator(".task-title")).to_have_text("读两章")
        completed.get_by_role("button", name="编辑目标").click()
        edit = page.get_by_role("dialog", name="编辑目标")
        edit.get_by_role("checkbox").click()
        edit.get_by_role("button", name="保存").click()
        expect(completed).not_to_be_visible()
        expect(page.locator(".task-priority")).to_have_text("要紧")
        page.locator(".task-title").click()
        task.get_by_role("button", name="保存").click()
        expect(task).not_to_be_visible()

    def test_other_tab_cannot_silently_overwrite_checklist(self):
        page = self.page
        goal = dict(id="reading", title="阅读", why="", domain="study", dueDate=None,
                    createdAt=1, updatedAt=1, tasks=[])
        self.seed(library(goals=[goal]))
        self.open_app(tab="goals")
        page.get_by_role("button", name="编辑目标").click()
        dialog = page.get_by_role("dialog", name="编辑目标")
        dialog.get_by_placeholder("标题").fill("我的阅读计划")
        other = self.context.new_page()
        self.open_app(other, tab="goals")
        field = other.locator(".task-add input")
        field.fill("另一页的任务")
        field.press("Enter")
        expect(page.locator(".task-title")).to_have_text("另一页的任务")
        dialog.get_by_role("button", name="保存").click()
        expect(dialog.get_by_role("alert")).to_contain_text("已在另一页修改")
        expect(dialog.get_by_placeholder("标题")).to_have_value("我的阅读计划")
        expect(other.locator(".goal-title")).to_have_text("阅读")

    def test_chat_starters_drafts_and_history_search_and_delete(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        state = library()
        state["chats"] = [dict(id=str(i), messages=[dict(id=f"u{i}", role="user", content=title),
                                                   dict(id=f"a{i}", role="assistant", content=answer)])
                          for i, (title, answer) in enumerate([("周末出行", "骑自行车去河边"), ("读书计划", "每天两页")])]
        self.seed(state)
        self.open_app(tab="ai")
        composer = page.get_by_role("textbox", name="输入消息")
        height = composer.bounding_box()["height"]
        page.get_by_role("button", name="整理零散想法").click()
        expect(composer).to_be_focused()
        prompt = composer.input_value()
        self.assertIn("整理", prompt)
        self.assertGreater(composer.bounding_box()["height"], height)
        expect(page.get_by_role("button", name="发送消息")).to_be_disabled()
        history = page.get_by_role("button", name="对话记录", exact=True)
        history.click()
        expect(page.locator(".history-item")).to_have_count(2)
        page.get_by_role("searchbox", name="搜索对话").fill("自行车")
        expect(page.locator(".history-item")).to_have_count(1)
        page.get_by_role("button", name="周末出行", exact=True).click()
        expect(composer).to_have_value("")
        composer.fill("沿哪条路骑？")
        page.get_by_role("button", name="新对话", exact=True).click()
        expect(composer).to_have_value(prompt)
        history.click()
        page.get_by_role("button", name="周末出行", exact=True).click()
        expect(composer).to_have_value("沿哪条路骑？")
        history.click()
        delete = page.get_by_role("button", name="删除对话「周末出行」")
        delete.click()
        page.get_by_role("button", name="取消", exact=True).click()
        expect(page.locator(".history-item")).to_have_count(2)
        delete.click()
        page.get_by_role("button", name="删除对话", exact=True).click()
        expect(page.locator(".history-item")).to_have_count(1)
        page.go_back()
        expect(page.get_by_text("今天想聊点什么？")).to_be_visible()
        expect(composer).to_have_value(prompt)
        page.reload()
        expect(composer).to_have_value("")
        history.click()
        expect(page.locator(".history-item")).to_have_count(1)

    def test_fire_drafts_preview_and_apply_only_current_kind(self):
        page = self.page
        self.seed(library(idea("其他念头不应进入火种"), key="mock-key"))
        self.context.add_init_script(script=r"""
          window.fireRequests = [];
          const realFetch = window.fetch;
          window.fetch = async (url, options) => {
            if (url !== 'https://api.deepseek.com/chat/completions') return realFetch(url, options);
            fireRequests.push(JSON.parse(options.body));
            const content = JSON.stringify({title: '明天先打开文档', evidence: '留待核实', body: '不相关的燃句'});
            return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) +
              '\n\ndata: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
          };
        """)
        self.open_app(tab="fire")
        decks = page.locator('.fire-decks [data-slot="0"]')
        expect(decks).to_have_count(2)
        self.assertEqual(decks.first.bounding_box()["height"], decks.last.bounding_box()["height"])
        counter = decks.first.locator(".deck-count")
        original = counter.inner_text()
        decks.first.get_by_role("button", name="下一张").click()
        expect(counter).not_to_have_text(original)
        decks.first.get_by_role("button", name="上一张").click()
        expect(counter).to_have_text(original)

        page.set_viewport_size({"width": 390, "height": 844})
        page.get_by_role("button", name="新增火种", exact=True).click()
        editor = page.get_by_role("dialog", name="添一张火种", exact=True)
        main = editor.locator("#fire-main")
        main.fill("打开文档")
        editor.get_by_role("button", name="燃句", exact=True).click()
        expect(main).to_have_value("")
        main.fill("另一个私密草稿")
        editor.get_by_role("button", name="方法", exact=True).click()
        expect(main).to_have_value("打开文档")
        for apply in (False, True):
            editor.get_by_role("button", name="AI 优化", exact=True).click()
            page.get_by_role("button", name="开始优化").click()
            preview = page.get_by_role("dialog", name="预览修改")
            expect(preview).to_contain_text("明天先打开文档")
            expect(preview).not_to_contain_text("不相关的燃句")
            expect(main).to_have_value("打开文档")
            if apply:
                preview.get_by_role("button", name="应用修改").click()
            else:
                page.keyboard.press("Escape")
            expect(preview).not_to_be_visible()
        for request in page.evaluate("fireRequests"):
            request_text = json.dumps(request["messages"], ensure_ascii=False)
            self.assertIn("打开文档", request_text)
            self.assertNotIn("另一个私密草稿", request_text)
            self.assertNotIn("其他念头不应进入火种", request_text)
        expect(main).to_have_value("明天先打开文档")
        expect(editor.get_by_label("研究依据")).to_have_value("留待核实")
        url = editor.get_by_label("原文链接")
        url.fill("example")
        save = editor.get_by_role("button", name="收进火种")
        save.click()
        expect(url).to_be_focused()
        expect(url).to_have_attribute("aria-invalid", "true")
        url.fill("https://example.org/article")
        save.click()
        card = page.locator(".fire-grid .fire-card").filter(has_text="明天先打开文档")
        expect(card).to_be_focused()
        expect(card.locator("a")).to_have_attribute("href", "https://example.org/article")
        page.get_by_role("button", name="火种筛选").click()
        page.get_by_role("button", name="我写的", exact=True).click()
        expect(page.locator(".fire-grid .fire-card")).to_have_count(1)
        expect(card).to_be_visible()

    def test_recent_search_and_long_single_line_highlighting(self):
        page = self.page
        note = idea("开头" + "很长的一行字" * 500 + "Ｍｅｍｏ八十七　冬天的渡口")
        recent = [dict(idea(f"最近一次编辑 {i}", f"edit-{i}"), updatedAt=i+2) for i in range(4)]
        self.seed(library(note, *recent))
        self.open_app()
        dialog = self.search_dialog()
        results = dialog.locator(".search-result")
        expect(results).to_have_count(3)
        expect(results.first).to_contain_text("最近一次编辑 3")
        field = dialog.get_by_role("searchbox")
        field.fill("memo八十七 渡口")
        expect(results).to_have_count(1)
        expect(results.locator("mark")).to_have_text(["Ｍｅｍｏ八十七", "渡口"])
        self.assertLess(len(results.inner_text()), 140)
        field.press("ArrowDown")
        expect(results).to_be_focused()
        page.keyboard.press("Enter")
        expect(page.get_by_role("textbox", name="念头正文")).to_contain_text("冬天的渡口")

    def test_trash_confirm_cancel_then_restore_without_losing_metadata(self):
        page = self.page
        self.seed(library(dict(idea("收藏一片叶子"), tags=["秋天"], pinned=True, pinnedAt=1)))
        self.open_app()
        page.locator(".idea-card-trash").click()
        expect(page.locator(".idea-card")).to_have_count(0)
        settings = self.settings()
        settings.get_by_role("button", name="查看最近删除").click()
        trash = page.get_by_role("dialog", name="最近删除", exact=True)
        trash.get_by_role("button", name="彻底删除这一条").click()
        confirm = page.get_by_role("dialog", name="彻底删除这条记录？")
        expect(confirm).to_contain_text("收藏一片叶子")
        expect(confirm.get_by_role("button", name="取消")).to_be_focused()
        page.keyboard.press("Escape")
        expect(confirm).not_to_be_visible()
        trash.get_by_role("button", name="恢复", exact=True).click()
        expect(trash).to_contain_text("暂无删除记录")
        page.reload()
        card = page.locator(".idea-card")
        expect(card).to_contain_text("收藏一片叶子")
        expect(card).to_contain_text("已置顶")
        expect(card).to_contain_text("秋天")


if __name__ == "__main__":
    unittest.main(verbosity=2)
