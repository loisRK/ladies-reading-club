/// <reference lib="webworker" />
import { precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { parsePushPayload } from './lib/push-payload'

declare const self: ServiceWorkerGlobalScope

precacheAndRoute(self.__WB_MANIFEST)
// 같은 사이트의 모든 화면 이동은 index.html 로 (오프라인에서도 앱 껍데기가 뜸)
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')))

self.addEventListener('install', () => {
  void self.skipWaiting()
})
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let raw: unknown
  try {
    raw = event.data?.json()
  } catch {
    raw = undefined
  }
  const { title, body, url, badge } = parsePushPayload(raw)
  const tasks: Promise<unknown>[] = [
    self.registration.showNotification(title, { body, data: { url }, icon: '/icon-192.png' }),
  ]
  if (badge !== undefined && 'setAppBadge' in navigator) {
    tasks.push(navigator.setAppBadge(badge).catch(() => undefined))
  }
  event.waitUntil(Promise.all(tasks))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data: unknown = event.notification.data
  const target =
    typeof data === 'object' && data !== null && 'url' in data && typeof data.url === 'string'
      ? parsePushPayload({ url: data.url }).url
      : parsePushPayload(undefined).url
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const own = windows.find((c) => new URL(c.url).origin === self.location.origin)
      if (own) {
        await own.focus()
        try {
          await own.navigate(target)
        } catch {
          // navigate 가 없거나 거부되면 새 창으로 연다
          await self.clients.openWindow(target)
        }
      } else {
        await self.clients.openWindow(target)
      }
    })(),
  )
})
