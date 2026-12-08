/* Service worker: shows push notifications and opens the right screen when one is tapped.
   It deliberately does not cache anything (no fetch handler), so app updates are never stale. */
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  const title = data.title || 'New notification'
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body: data.body || '',
        icon: '/images/app-icon.png',
        tag: data.tag || undefined,
        renotify: Boolean(data.tag),
        data: { url: data.url || '/', tag: data.tag || '' },
      }),
      // Open app windows reload their notification bell.
      self.clients.matchAll({ type: 'window', includeUncontrolled: true })
        .then((windows) => windows.forEach((w) => w.postMessage({ type: 'push', tag: data.tag || '' }))),
    ])
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const route = (event.notification.data && event.notification.data.url) || '/'
  const tag = (event.notification.data && event.notification.data.tag) || ''
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(self.registration.scope))
      if (open) {
        open.postMessage({ type: 'navigate', url: route, tag })
        return open.focus()
      }
      // A new window cannot be told about the tap: it reads it from the address instead.
      return self.clients.openWindow(`${self.registration.scope}?seen=${encodeURIComponent(tag)}#${route}`)
    })
  )
})
