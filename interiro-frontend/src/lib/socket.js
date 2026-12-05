import { io } from 'socket.io-client'
import { API_BASE } from '../config.js'

// Sockets authenticate with the same cookies as the REST API, so they must be
// opened with credentials. `role` tells the server which login cookie to check
// ('user' for clients, 'admin' for the admin panel).
export const createSocket = (namespace = '/', role = 'user') =>
  io(API_BASE ? `${API_BASE}${namespace === '/' ? '' : namespace}` : namespace, {
    withCredentials: true,
    auth: { role },
  })
