import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
import { currentLocale } from './i18n'
import { registerSW } from 'virtual:pwa-register'
import { watchForUpdates } from './lib/swUpdate'

document.documentElement.lang = currentLocale()

// 새 버전이 나오면 받아서 화면을 새로고침 (홈 화면 아이콘으로 연 앱 포함)
registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, reg) {
    if (reg) watchForUpdates(reg)
  },
})

const root = document.getElementById('root')
if (!root) throw new Error('root element not found')

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
