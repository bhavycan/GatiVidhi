// Android hardware / gesture back button inside the Capacitor app.
//
// Without a handler the WebView just walks back through its history, so from a dashboard it
// went back to the login page, which signs the person straight in again: the app never closed.
// Now:
//   • on a dashboard or the home page  → close the app
//   • on a login page                  → home page (the role picker)
//   • anywhere else                    → previous screen, or the section's dashboard if there is none
// Pages with an open sheet or menu can close it first: they register a handler with
// `onBack(handler)`; a handler that returns true has used the press.
import { Capacitor } from '@capacitor/core'
import { currentRoute } from './http.js'

const EXIT_ROUTES = new Set(['/', '/admin/profile', '/user/profile', '/worker/profile'])
const LOGIN_ROUTES = new Set(['/admin/login', '/user/login', '/worker/login'])
const HOMES = { admin: '/admin/profile', user: '/user/profile', worker: '/worker/profile' }

const handlers = []

// Registers a handler that runs before the default behaviour (latest first). Returns the unsubscribe.
export const onBack = (handler) => {
  handlers.push(handler)
  return () => {
    const i = handlers.lastIndexOf(handler)
    if (i !== -1) handlers.splice(i, 1)
  }
}

export const initBackButton = () => {
  if (!Capacitor.isNativePlatform()) return
  import('@capacitor/app').then(({ App }) => {
    App.addListener('backButton', ({ canGoBack }) => {
      for (let i = handlers.length - 1; i >= 0; i -= 1) {
        if (handlers[i]() === true) return
      }
      const route = currentRoute()
      if (EXIT_ROUTES.has(route)) {
        App.exitApp()
      } else if (LOGIN_ROUTES.has(route)) {
        window.location.hash = '#/'
      } else if (canGoBack && window.history.length > 1) {
        window.history.back()
      } else {
        window.location.hash = `#${HOMES[route.split('/')[1]] || '/'}`
      }
    })
  }).catch(() => {})
}
