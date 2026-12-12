import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

function normalizeBase(input?: string) {
  if (!input || input === '/') return '/'
  const clean = input.replace(/^\/+|\/+$/g, '')
  return clean ? `/${clean}/` : '/'
}

interface BuildStamp {
  id: string
  builtAt: string
}

// 版本标记取自当前提交，而不是构建那一刻的时钟：同一次提交在任何机器上
// 构建出来的标记都一样，提交进仓库的 shiyan.html 才不会每次构建都变。
function readStamp(): BuildStamp {
  try {
    const id = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim()
    const builtAt = execFileSync('git', ['log', '-1', '--format=%cI'], { encoding: 'utf8' }).trim()
    if (id) return { id, builtAt }
  } catch {
    // 没有 git 时退回当前时间，只影响本地预览。
  }
  return { id: `t${Date.now().toString(36)}`, builtAt: new Date().toISOString() }
}

// 把这次构建的标记写进 dist/version.json。页面拿它和手里的标记比对，
// 就知道线上是不是已经换了新版本。
function versionFile(stamp: BuildStamp): Plugin {
  let outDir = 'dist'
  return {
    name: 'shiyan:version-file',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      writeFileSync(path.join(outDir, 'version.json'), `${JSON.stringify(stamp, null, 2)}\n`)
    },
  }
}

export default defineConfig(() => {
  const base = normalizeBase(process.env.BASE_PATH)
  const stamp = readStamp()

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(stamp),
    },
    server: {
      port: 7173,
      strictPort: true,
    },
    plugins: [
      react(),
      versionFile(stamp),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon-32.png', 'apple-touch-icon.png'],
        manifest: {
          name: '拾焰 · 念行手记',
          short_name: '拾焰',
          description: '一个把念头、目标与一簇火留在本地的个人手记。',
          lang: 'zh-CN',
          dir: 'ltr',
          id: base,
          start_url: base,
          scope: base,
          display: 'standalone',
          orientation: 'any',
          theme_color: '#c9dcff',
          background_color: '#c9dcff',
          categories: ['productivity', 'lifestyle'],
          icons: [
            {
              src: `${base}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: `${base}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: `${base}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: '记一个念头',
              short_name: '记念头',
              url: `${base}#/ideas`,
              icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192' }],
            },
            {
              name: '看一眼目标',
              short_name: '看目标',
              url: `${base}#/goals`,
              icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192' }],
            },
            {
              name: '续一簇火',
              short_name: '续一焰',
              url: `${base}#/fire`,
              icons: [{ src: `${base}pwa-192x192.png`, sizes: '192x192' }],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          // 页面不再由预缓存直接应答：每次导航先问网络，push 之后刷新就能
          // 看到新页面；网络不通或太慢时才回落到预缓存里的那一份。
          navigateFallback: undefined,
          runtimeCaching: [
            {
              urlPattern: (context: { request: Request }) => context.request.mode === 'navigate',
              handler: 'NetworkFirst' as const,
              options: {
                cacheName: 'shiyan-pages',
                networkTimeoutSeconds: 3,
                precacheFallback: { fallbackURL: `${base}index.html` },
              },
            },
          ],
        },
      }),
    ],
  }
})
