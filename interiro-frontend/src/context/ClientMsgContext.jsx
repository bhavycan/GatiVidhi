import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { createSocket } from '../lib/socket.js'

// Unread admin-message badge for the client menu.
const ClientMsgCtx = createContext({ count: 0, clearCount: () => {} })

const CHAT_PATH = '/user/support'

export const ClientMsgProvider = ({ children }) => {
  const [count, setCount] = useState(0)
  const { pathname } = useLocation()
  const pathRef = useRef(pathname)
  const inClientArea = pathname.startsWith('/user/') && pathname !== '/user/login'

  useEffect(() => {
    pathRef.current = pathname
    if (pathname === CHAT_PATH) setCount(0)
  }, [pathname])

  // The server identifies the client from the login cookie — no id needed here.
  useEffect(() => {
    if (!inClientArea) return
    const socket = createSocket('/dm', 'user')
    socket.on('dm:message', (msg) => {
      if (msg.senderRole === 'admin' && pathRef.current !== CHAT_PATH) setCount((c) => c + 1)
    })
    return () => socket.disconnect()
  }, [inClientArea])

  return (
    <ClientMsgCtx.Provider value={{ count, clearCount: () => setCount(0) }}>
      {children}
    </ClientMsgCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useClientMsg = () => useContext(ClientMsgCtx)
