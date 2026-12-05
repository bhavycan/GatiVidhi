import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'

// Slim banner while the device has no connection (common on construction sites).
const OfflineBanner = () => {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  return (
    <AnimatePresence>
      {!online && (
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          role='status'
          className='fixed top-0 inset-x-0 z-[60] flex justify-center pt-[env(safe-area-inset-top)] pointer-events-none'
        >
          <div className='mt-2 px-4 py-1.5 rounded-full bg-zinc-900/85 text-white text-xs font-semibold flex items-center gap-2 shadow-lg'>
            <i className='ri-wifi-off-line'></i> You're offline — changes will fail until you reconnect
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export default OfflineBanner
