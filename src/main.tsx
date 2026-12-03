import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans/wght.css'
import './styles/index.css'
import App from './App'
import { AppProvider } from './lib/store'

// 换版本那一次进来会带一个版本参数，好让页面缓存让开；落地就抹掉它，
// 免得地址栏里一直挂着这串东西。
const landing = new URL(window.location.href)
if (landing.searchParams.has('v')) {
  landing.searchParams.delete('v')
  window.history.replaceState(null, '', `${landing.pathname}${landing.search}${landing.hash}`)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
)
