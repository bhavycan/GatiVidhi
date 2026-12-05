// Global axios setup — imported once from main.jsx.
// Auth is cookie based, so every request must send credentials. When the API
// answers 401 (not logged in / session expired) we send the user to the login
// page of the section they are in (/admin, /user or /worker).
import axios from 'axios'

axios.defaults.withCredentials = true

const LOGIN_PATHS = {
  admin: '/admin/login',
  user: '/user/login',
  worker: '/worker/login',
}

// HashRouter keeps the route in location.hash ("#/admin/task").
export const currentRoute = () => window.location.hash.replace(/^#/, '').split('?')[0] || '/'

axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const route = currentRoute()
      const loginPath = LOGIN_PATHS[route.split('/')[1]]
      if (loginPath && route !== loginPath) window.location.hash = `#${loginPath}`
    }
    return Promise.reject(error)
  }
)

// Pull a human readable message out of an axios error (API sends text or { message }).
export const errorMessage = (error, fallback = 'Something went wrong.') => {
  const data = error?.response?.data
  if (typeof data === 'string' && data.trim() && !data.trim().startsWith('<')) return data
  if (data && typeof data.message === 'string') return data.message
  if (error?.response?.status === 429) return 'Too many attempts. Please wait a few minutes and try again.'
  if (!error?.response) return 'Cannot reach the server. Check your internet connection.'
  return fallback
}
