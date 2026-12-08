// Push notifications for the three roles ('user' = client, 'admin', 'worker').
//
// Browser / installed PWA: Web Push through public/sw.js (server needs VAPID keys).
// Native app (Capacitor): Firebase Cloud Messaging through @capacitor/push-notifications.
//   Only enabled when the build sets VITE_NATIVE_PUSH=true, because calling the plugin
//   without google-services.json in the Android project crashes the app.
//
// The same device can be subscribed as client and as admin, so each role keeps its own
// flag in localStorage and its own row on the server.
import axios from 'axios'
import { Capacitor } from '@capacitor/core'
import { API_BASE } from '../config.js'

const isNative = Capacitor.isNativePlatform()
const nativePushBuild = import.meta.env.VITE_NATIVE_PUSH === 'true'
const storageKey = (role) => `push:${role}`

let configPromise = null
const getConfig = () => {
  if (!configPromise) {
    configPromise = axios.get(`${API_BASE}/push/config`).then((r) => r.data).catch((error) => {
      configPromise = null
      throw error
    })
  }
  return configPromise
}

const webSupported = () =>
  !isNative && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const base64ToBytes = (base64) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

// The browser's push service can hang on a bad connection; don't spin forever.
const withTimeout = (promise, ms = 20000) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('The notification service is taking too long. Check your connection and try again.')), ms)),
  ])

const registration = async () => (await navigator.serviceWorker.getRegistration('/')) || navigator.serviceWorker.register('/sw.js')

// ── Keeping the in-app bell and the phone's notifications in step ──────────
// Every push carries a tag "<role>:<key>" (see the backend's utils/push.js); the in-app entry
// behind it stores the same key. Tapping a push tells the server it was seen (POST /push/seen),
// clearing in the app removes the matching notifications from the phone, and screens that show
// a bell re-load whenever a push arrives or the app comes back to the foreground.
const CHANGED = 'gv:notifications-changed'
const ROLES = ['user', 'admin', 'worker']

const splitTag = (tag) => {
  const match = typeof tag === 'string' ? tag.match(/^(user|admin|worker):(.+)$/) : null
  return match ? { role: match[1], key: match[2] } : null
}

export const notificationsChanged = () => window.dispatchEvent(new Event(CHANGED))

// Calls `reload` whenever the role's notifications may have changed. Returns the unsubscribe.
export const onNotificationsChanged = (reload) => {
  window.addEventListener(CHANGED, reload)
  return () => window.removeEventListener(CHANGED, reload)
}

const pushTapped = async (url, tag) => {
  const parsed = splitTag(tag)
  if (parsed && parsed.key !== 'test') {
    await axios.post(`${API_BASE}/push/seen`, { role: parsed.role, tag: parsed.key }).catch(() => {})
  }
  notificationsChanged()
  if (typeof url === 'string' && url.startsWith('/')) window.location.hash = `#${url}`
}

// Removes the role's notifications from the phone / browser. `keys` limits it to those tags
// (the stored key, without the role prefix); without `keys` every notification of the role goes.
export const clearSystemNotifications = async (role, keys) => {
  if (!ROLES.includes(role)) return
  const wanted = keys ? new Set([].concat(keys).filter(Boolean)) : null
  const matches = (tag) => {
    const parsed = splitTag(tag)
    return parsed?.role === role && (!wanted || wanted.has(parsed.key))
  }
  try {
    if (webSupported()) {
      const reg = await navigator.serviceWorker.getRegistration('/')
      const shown = reg ? await reg.getNotifications() : []
      shown.filter((n) => matches(n.tag)).forEach((n) => n.close())
    } else if (isNative && nativePushBuild) {
      const { PushNotifications } = await import('@capacitor/push-notifications')
      const { notifications } = await PushNotifications.getDeliveredNotifications()
      const mine = (notifications || []).filter((n) => matches(n.tag))
      if (mine.length) await PushNotifications.removeDeliveredNotifications({ notifications: mine })
    }
  } catch {
    // nothing to clear, or the platform does not allow it
  }
}

// Registers the service worker at startup (web) and routes notification taps to the right
// screen. In the native app it listens for FCM notifications instead.
export const initPush = () => {
  if (webSupported()) {
    registration().catch(() => {})
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'navigate' && typeof event.data.url === 'string') pushTapped(event.data.url, event.data.tag)
      else if (event.data?.type === 'push') notificationsChanged()
    })
    // Opened by tapping a push while no window was open (public/sw.js adds ?seen=<tag>).
    const seen = new URLSearchParams(window.location.search).get('seen')
    if (seen !== null) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`)
      pushTapped(null, seen)
    }
  } else if (isNative && nativePushBuild) {
    import('@capacitor/push-notifications').then(({ PushNotifications }) => {
      PushNotifications.addListener('pushNotificationReceived', () => notificationsChanged())
      PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        pushTapped(notification?.data?.url, notification?.data?.tag)
      })
    }).catch(() => {})
  }
  // Pushes that arrived while the app was in the background: refresh the bell on return.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') notificationsChanged()
  })
}

// 'unsupported' | 'unavailable' (server not configured) | 'denied' | 'on' | 'off'
export const pushStatus = async (role) => {
  if (isNative) {
    if (!nativePushBuild) return 'unsupported'
    const config = await getConfig().catch(() => null)
    if (!config?.nativePush) return 'unavailable'
    const { PushNotifications } = await import('@capacitor/push-notifications')
    const { receive } = await PushNotifications.checkPermissions()
    if (receive === 'denied') return 'denied'
    return localStorage.getItem(storageKey(role)) ? 'on' : 'off'
  }
  if (!webSupported()) return 'unsupported'
  const config = await getConfig().catch(() => null)
  if (!config?.webPush) return 'unavailable'
  if (Notification.permission === 'denied') return 'denied'
  const saved = localStorage.getItem(storageKey(role))
  if (!saved || Notification.permission !== 'granted') return 'off'
  const sub = await (await registration()).pushManager.getSubscription()
  return sub && sub.endpoint === saved ? 'on' : 'off'
}

const nativeToken = async () => {
  const { PushNotifications } = await import('@capacitor/push-notifications')
  let { receive } = await PushNotifications.checkPermissions()
  if (receive === 'prompt' || receive === 'prompt-with-rationale') receive = (await PushNotifications.requestPermissions()).receive
  if (receive !== 'granted') throw new Error('Notifications are blocked for this app. Allow them in your phone settings.')
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (fn, value) => {
      if (done) return
      done = true
      ok.then((h) => h.remove())
      fail.then((h) => h.remove())
      fn(value)
    }
    const ok = PushNotifications.addListener('registration', ({ value }) => finish(resolve, value))
    const fail = PushNotifications.addListener('registrationError', ({ error }) => finish(reject, new Error(error || 'Could not register for notifications')))
    PushNotifications.register().catch((e) => finish(reject, e))
    setTimeout(() => finish(reject, new Error('Timed out while registering for notifications')), 15000)
  })
}

// Asks for permission (must be called from a tap) and subscribes this device for `role`.
export const enablePush = async (role) => {
  if (isNative) {
    const token = await nativeToken()
    await axios.post(`${API_BASE}/push/subscribe`, { role, token, platform: Capacitor.getPlatform() })
    localStorage.setItem(storageKey(role), token)
    return
  }
  const config = await getConfig()
  if (!config.webPush) throw new Error('Notifications are not set up on the server yet.')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser settings.')
  const reg = await registration()
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  const key = base64ToBytes(config.publicKey)
  // A subscription made with another server key cannot be reused.
  const existingKey = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null
  const sameKey = existingKey && existingKey.length === key.length && existingKey.every((b, i) => b === key[i])
  if (sub && !sameKey) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub) sub = await withTimeout(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }))
  await axios.post(`${API_BASE}/push/subscribe`, { role, subscription: sub.toJSON() })
  localStorage.setItem(storageKey(role), sub.endpoint)
}

// Stops pushes for `role` on this device (the browser subscription stays, other roles may use it).
export const disablePush = async (role) => {
  const saved = localStorage.getItem(storageKey(role))
  localStorage.removeItem(storageKey(role))
  if (!saved) return
  await axios.post(`${API_BASE}/push/unsubscribe`, isNative ? { role, token: saved } : { role, endpoint: saved })
}

// Called on logout: never blocks the logout for more than a moment.
export const disablePushOnLogout = (role) =>
  Promise.race([disablePush(role).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1500))])

export const sendTestPush = (role) => axios.post(`${API_BASE}/push/test`, { role })
