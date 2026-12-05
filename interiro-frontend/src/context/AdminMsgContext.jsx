import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { createSocket } from '../lib/socket.js'

// Unread client-message badge for the admin menu.
const AdminMsgCtx = createContext({ count: 0, clearCount: () => {} })

const CHAT_PATH = '/admin/chat'

export const AdminMsgProvider = ({ children }) => {
  const [count, setCount] = useState(0)
  const { pathname } = useLocation()
  const pathRef = useRef(pathname)
  const inAdminArea = pathname.startsWith('/admin/') && pathname !== '/admin/login'

  useEffect(() => {
    pathRef.current = pathname
    if (pathname === CHAT_PATH) setCount(0)
  }, [pathname])

  // Only hold a socket while the admin is inside the admin panel.
  useEffect(() => {
    if (!inAdminArea) return
    const socket = createSocket('/dm', 'admin')
    socket.on('dm:notify', ({ lastRole }) => {
      if (lastRole === 'client' && pathRef.current !== CHAT_PATH) setCount((c) => c + 1)
    })
    return () => socket.disconnect()
  }, [inAdminArea])

  return (
    <AdminMsgCtx.Provider value={{ count, clearCount: () => setCount(0) }}>
      {children}
    </AdminMsgCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAdminMsg = () => useContext(AdminMsgCtx)
