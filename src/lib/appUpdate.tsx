import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useApp } from './store'

export interface BuildInfo {
  id: string
  builtAt: string
}

/** 这次构建自己的标记，由 vite 在打包时写进代码。 */
export const BUILD: BuildInfo = __APP_VERSION__

export type UpdatePhase = 'idle' | 'checking' | 'latest' | 'applying' | 'offline' | 'unsaved' | 'failed'

interface UpdateValue {
  build: BuildInfo
  phase: UpdatePhase
  /** 线上那一份的标记，只在确实有新版时才有值。 */
  next: BuildInfo | null
  /** 已经备好的新版本：让 Service Worker 接手并换到新的那一份。 */
  needRefresh: boolean
  check: () => void
  applyReady: () => void
}

const UpdateContext = createContext<UpdateValue | null>(null)

const RETURN_FLAG = 'shiyan:update-return'

/**
 * 换版本时带一个一次性参数重新进来：参数不同，GitHub Pages 那份十分钟的
 * 缓存就让开了，页面拿到的就一定是刚部署上去的 HTML。
 */
function reloadInto(tag: string) {
  const next = new URL(window.location.href)
  next.searchParams.set('v', tag)
  window.location.replace(next.toString())
}

/** 从设置里换的版本，回来就把设置接着摊开，让人看见版本确实动了。 */
function markReturn() {
  try {
    sessionStorage.setItem(RETURN_FLAG, '1')
  } catch {
    // 存不进去只影响回来后要不要展开设置，更新本身照做。
  }
}

/** 刚刚是更新完回来的话，把标记取走，让设置页接着展开。 */
export function takeUpdateReturn(): boolean {
  try {
    if (sessionStorage.getItem(RETURN_FLAG) !== '1') return false
    sessionStorage.removeItem(RETURN_FLAG)
    return true
  } catch {
    return false
  }
}

async function currentRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? null
  } catch {
    return null
  }
}

async function fetchRemote(): Promise<BuildInfo> {
  // 每次带一个新的参数，避开 GitHub Pages 对 version.json 的那份缓存。
  const url = new URL(`${import.meta.env.BASE_URL}version.json`, window.location.origin)
  url.searchParams.set('t', Date.now().toString(36))
  const response = await fetch(url, { cache: 'no-store' })
  if (!response.ok) throw new Error(String(response.status))
  const data = (await response.json()) as Partial<BuildInfo>
  if (typeof data?.id !== 'string' || !data.id) throw new Error('version file has no stamp')
  return { id: data.id, builtAt: typeof data.builtAt === 'string' ? data.builtAt : '' }
}

/**
 * 请浏览器现在就去问一次 sw.js：拿到的是一份装好待命的新 Service Worker，
 * 等不到就是线上那份跟手里的一样，或者旧文件还卡在缓存里。
 */
function waitForUpdate(reg: ServiceWorkerRegistration, timeout: number): Promise<ServiceWorker | null> {
  if (reg.waiting) return Promise.resolve(reg.waiting)
  return new Promise((resolve) => {
    let settled = false
    let timer = 0
    const finish = (worker: ServiceWorker | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(worker)
    }
    timer = window.setTimeout(() => finish(reg.waiting ?? null), timeout)
    reg.addEventListener('updatefound', () => {
      const installing = reg.installing
      if (!installing) return
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') finish(installing)
        else if (installing.state === 'redundant') finish(reg.waiting ?? null)
      })
    })
    void reg
      .update()
      .then(() => {
        // 问完了还没开始装，就是没有新的那份，不用把这几秒耗满。
        if (reg.installing) return
        window.setTimeout(() => finish(reg.waiting ?? null), 300)
      })
      .catch(() => finish(reg.waiting ?? null))
  })
}

/** 让待命的新 Service Worker 立刻接手；换手了、或者本来就没人管这个页面，都算成。 */
function handOver(worker: ServiceWorker, timeout = 4000): Promise<void> {
  if (!navigator.serviceWorker.controller) return Promise.resolve()
  return new Promise((resolve) => {
    let settled = false
    let timer = 0
    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      navigator.serviceWorker.removeEventListener('controllerchange', finish)
      resolve()
    }
    timer = window.setTimeout(finish, timeout)
    navigator.serviceWorker.addEventListener('controllerchange', finish)
    worker.postMessage({ type: 'SKIP_WAITING' })
  })
}

/**
 * 新 Service Worker 一直等不到，多半是旧的 sw.js 还压在浏览器或 CDN 里。
 * 把登记和缓存都清掉，下一次进来就不会再被旧的应答挡住。
 */
async function dropEverything() {
  if ('caches' in window) {
    const keys = await caches.keys().catch(() => [] as string[])
    await Promise.all(keys.map((key) => caches.delete(key).catch(() => false)))
  }
  const reg = await currentRegistration()
  await reg?.unregister().catch(() => false)
}

export function UpdateProvider({ children }: { children: ReactNode }) {
  const { needRefresh: [needRefresh] } = useRegisterSW()
  const { flushSave } = useApp()
  const [phase, setPhase] = useState<UpdatePhase>('idle')
  const [next, setNext] = useState<BuildInfo | null>(null)
  const running = useRef(false)

  const check = useCallback(() => {
    if (running.current) return
    running.current = true
    setPhase('checking')
    void (async () => {
      try {
        if (!navigator.onLine) {
          setPhase('offline')
          return
        }
        const remote = await fetchRemote()
        if (remote.id === BUILD.id) {
          setNext(null)
          setPhase('latest')
          return
        }
        setNext(remote)
        setPhase('applying')
        if (!(await flushSave())) {
          setPhase('unsaved')
          return
        }
        // 页面本来就不受 Service Worker 管，刷新一定是问网络的，直接走。
        if (navigator.serviceWorker.controller) {
          const reg = await currentRegistration()
          if (reg) {
            const worker = await waitForUpdate(reg, 6000)
            if (worker) await handOver(worker)
            else await dropEverything()
          }
        }
        markReturn()
        reloadInto(remote.id)
      } catch {
        setPhase('failed')
      } finally {
        running.current = false
      }
    })()
  }, [flushSave])

  const applyReady = useCallback(() => {
    void (async () => {
      if (running.current) return
      running.current = true
      try {
        if (!(await flushSave())) {
          setPhase('unsaved')
          return
        }
        const reg = await currentRegistration()
        if (reg?.waiting) await handOver(reg.waiting)
        reloadInto(Date.now().toString(36))
      } catch {
        setPhase('failed')
      } finally {
        running.current = false
      }
    })()
  }, [flushSave])

  const value = useMemo<UpdateValue>(
    () => ({ build: BUILD, phase, next, needRefresh, check, applyReady }),
    [phase, next, needRefresh, check, applyReady],
  )

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>
}

export function useAppUpdate(): UpdateValue {
  const value = useContext(UpdateContext)
  if (!value) throw new Error('useAppUpdate must be used inside UpdateProvider')
  return value
}
