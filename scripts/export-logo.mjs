// 从 src/assets/brand-mark.svg 导出各尺寸图标 PNG（透明底）到 public/。
// 改了 logo 的 SVG 之后跑一次：node scripts/export-logo.mjs
// 依赖本机 Chrome/Chromium；也可用 CHROME_PATH 环境变量指定路径。
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const root = process.cwd()
const PORT = 9343
const srcSvg = path.join(root, 'src/assets/brand-mark.svg')
const maskSvg = path.join(root, 'src/assets/brand-mark-maskable.svg')
const outDir = path.join(root, 'public')

const chromePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((candidate) => candidate && existsSync(candidate))

if (!chromePath) {
  throw new Error('找不到 Chrome/Chromium，请用 CHROME_PATH 指定可执行文件路径')
}

const inner = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '')
const svg = readFileSync(srcSvg, 'utf8')
const mask = readFileSync(maskSvg, 'utf8')
const viewBox = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number)

// apple-touch-icon：iOS 自己裁超椭圆圆角，圆角外的透明区会变黑，所以要满铺不透明。
// 做法是复用 maskable 的满铺底，去掉它的安全区缩放。
const fullBleed = inner(mask).replace(/\stransform="translate\([^"]*\) scale\([^"]*\)"/, '')

const tasks = [
  { name: 'favicon-32.png', size: 32, body: inner(svg) },
  { name: 'apple-touch-icon.png', size: 180, body: fullBleed },
  { name: 'pwa-192x192.png', size: 192, body: inner(svg) },
  { name: 'pwa-512x512.png', size: 512, body: inner(svg) },
  { name: 'pwa-maskable-512x512.png', size: 512, body: inner(mask) },
]

mkdirSync(outDir, { recursive: true })

const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    '--user-data-dir=' + path.join(root, '.qa/profile-export'),
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
)

const sleep = (ms) => delay(ms)

async function endpoint() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      return (await res.json()).webSocketDebuggerUrl
    } catch {
      await sleep(250)
    }
  }
  throw new Error('Chrome 没有起来')
}

try {
  const ws = new WebSocket(await endpoint())
  await new Promise((resolve, reject) => {
    ws.onopen = resolve
    ws.onerror = reject
  })

  let id = 0
  const pending = new Map()
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg.result)
      pending.delete(msg.id)
    }
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve) => {
      const n = ++id
      pending.set(n, resolve)
      ws.send(JSON.stringify({ id: n, method, params, sessionId }))
    })

  const { targetInfos } = await send('Target.getTargets')
  const page = targetInfos.find((t) => t.type === 'page')
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true })
  await send('Page.enable', {}, sessionId)
  // 关键：把页面默认底色设为全透明，否则截图会带白底。
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId)

  const tmp = path.join(outDir, '_logo-export.html')
  for (const task of tasks) {
    const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block;width:${task.size}px;height:${task.size}px}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}">${task.body}</svg>`
    writeFileSync(tmp, html)

    await send('Emulation.setDeviceMetricsOverride', { width: task.size, height: task.size, deviceScaleFactor: 1, mobile: false }, sessionId)
    await send('Page.navigate', { url: 'file:///' + tmp.replace(/\\/g, '/') }, sessionId)
    await sleep(350)

    const shot = await send('Page.captureScreenshot', { format: 'png', omitBackground: true }, sessionId)
    writeFileSync(path.join(outDir, task.name), Buffer.from(shot.data, 'base64'))
    console.log(`✓ public/${task.name}  ${task.size}×${task.size}`)
  }
  ws.close()
  rmSync(tmp, { force: true })
} finally {
  chrome.kill()
}
