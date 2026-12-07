// Keeps people signed in across app launches: the login cookie outlives the app
// process, so the home and login screens check for a live session and skip ahead
// to the dashboard instead of asking for the password again.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import { API_BASE } from '../config.js'

const ROLES = {
  admin: { check: '/admin/profile-info', home: '/admin/profile' },
  user: { check: '/user/profile', home: '/user/profile' },
  worker: { check: '/worker/profile', home: '/worker/profile' },
}

const LAST_ROLE_KEY = 'lastRole'

export const rememberRole = (role) => {
  try { localStorage.setItem(LAST_ROLE_KEY, role) } catch { /* storage unavailable */ }
}

const lastRole = () => {
  try { return localStorage.getItem(LAST_ROLE_KEY) } catch { return null }
}

// role: 'admin' | 'user' | 'worker', or 'last' for the role this device signed in as before.
// Gives up after a few seconds (a sleeping server must not yank someone off a login form
// they've started filling in).
export const useResumeSession = (role) => {
  const navigate = useNavigate()
  useEffect(() => {
    const resolved = role === 'last' ? lastRole() : role
    const target = ROLES[resolved]
    if (!target) return undefined
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)
    axios.get(`${API_BASE}${target.check}`, { signal: controller.signal })
      .then(() => {
        rememberRole(resolved)
        navigate(target.home, { replace: true })
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer))
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [role, navigate])
}
