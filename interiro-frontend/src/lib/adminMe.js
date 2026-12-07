// The logged-in team member and what their role allows, fetched once and shared by
// every admin screen (menus hide what the role cannot use; the API enforces it anyway).
import { useEffect, useState } from 'react'
import axios from 'axios'
import { API_BASE } from '../config.js'

const FULL = { allProjects: true, manageTeam: false, finance: true, manageClients: true, manageWorkers: true }
let cache = null

export const loadAdminMe = (force = false) => {
  if (!cache || force) {
    cache = axios.get(`${API_BASE}/admin/profile-info`).then(({ data }) => data).catch((error) => {
      cache = null
      throw error
    })
  }
  return cache
}

// Forget the cached member (call on login and logout).
export const clearAdminMe = () => {
  cache = null
}

export const ROLE_LABELS = { owner: 'Owner', manager: 'Project manager', designer: 'Designer' }

// { admin, permissions, ready } — permissions default to "full" until loaded so screens
// don't flash; the server still refuses anything the role may not do.
export const useAdminMe = ({ refresh = false } = {}) => {
  const [state, setState] = useState({ admin: null, permissions: FULL, ready: false })
  useEffect(() => {
    let active = true
    loadAdminMe(refresh)
      .then((data) => active && setState({ admin: data.admin, permissions: data.permissions || FULL, ready: true }))
      .catch(() => active && setState((s) => ({ ...s, ready: true })))
    return () => {
      active = false
    }
  }, [refresh])
  return state
}
