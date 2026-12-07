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

// Registers the service worker at startup (web) and routes notification taps to the right
// screen. In the native app it listens for taps on FCM notifications instead.
export const initPush = () => {
  if (webSupported()) {
    registration().catch(() => {})
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.type === 'navigate' && typeof event.data.url === 'string') window.location.hash = `#${event.data.url}`
    })
  } else if (isNative && nativePushBuild) {
    import('@capacitor/push-notifications').then(({ PushNotifications }) => {
      PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
        const url = notification?.data?.url
        if (typeof url === 'string' && url.startsWith('/')) window.location.hash = `#${url}`
      })
    }).catch(() => {})
  }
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
