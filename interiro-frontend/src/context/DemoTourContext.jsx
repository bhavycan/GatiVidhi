import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import axios from 'axios'
import { API_BASE } from '../config.js'
import { BRAND, assistantName } from '../brand.js'

// "See the demo": a guided walk through every client screen. Each step opens the real
// screen and explains it in a card at the bottom; `target` (a CSS selector) puts a
// pulsing ring around one control on that screen when it is on the page.
const STEPS = [
  {
    path: '/user/profile', icon: 'ri-home-smile-line', title: 'Your home screen',
    body: 'This is where you land every time. See your project dates, overall progress, the rooms being worked on and the latest site update at a glance.',
  },
  {
    path: '/user/profile', target: '[aria-label="Notifications"]', icon: 'ri-notification-3-line', title: 'Notifications',
    body: 'The bell collects everything new: site updates, finished tasks, approvals, quotations and payments. The red badge shows how many you haven\'t seen.',
  },
  {
    path: '/user/projectview', icon: 'ri-artboard-line', title: 'Design View',
    body: 'Open your design drawings, look at the 3D model of your home and, on supported phones, place the designs in your own room with AR.',
  },
  {
    path: '/user/update', icon: 'ri-camera-line', title: 'Daily updates',
    body: 'Each day\'s progress from site: photos, videos, what was done, what\'s next and which rooms are active. Comment on or share any update.',
  },
  {
    path: '/user/gallery', icon: 'ri-gallery-line', title: 'Gallery',
    body: 'Every photo and video of your project in one place. Tap any of them to see it full screen.',
  },
  {
    path: '/user/report', icon: 'ri-file-chart-line', title: 'Weekly reports',
    body: 'Every week you get a short, easy-to-read summary of the work done on your home, so you never lose track.',
  },
  {
    path: '/user/approval', icon: 'ri-checkbox-circle-line', title: 'Approvals',
    body: 'When the team needs your decision on a material, colour or layout, it appears here. Approve or reject it with a note.',
  },
  {
    path: '/user/quotations', icon: 'ri-file-list-3-line', title: 'Quotations',
    body: 'Go through your quotation room by room, open the PDF, then accept it or ask for changes right in the app.',
  },
  {
    path: '/user/payments', icon: 'ri-money-rupee-circle-line', title: 'Payments',
    body: 'Your payment plan with every installment and its due date. Download the invoice for each one, and the receipt once it\'s paid.',
  },
  {
    path: '/user/support', icon: 'ri-chat-smile-3-line', title: 'Chat with the team',
    body: 'Message your design team directly. Attach photos and point to a specific update or ticket so everyone talks about the same thing.',
  },
  {
    path: '/user/chat', icon: 'ri-robot-2-line', title: assistantName,
    body: 'Have a quick question about your project? Ask the assistant any time, day or night, and get an instant answer.',
  },
  {
    path: '/user/ticket', icon: 'ri-coupon-3-line', title: 'Tickets',
    body: 'Something not right on site? Raise a ticket with photos and follow it until it\'s resolved.',
  },
  {
    path: '/user/account', icon: 'ri-user-settings-line', title: 'Your profile',
    body: 'Update your name and phone number, change your password and choose whether to get notifications on this device.',
  },
  {
    path: '/user/profile', target: '.menuicon', icon: 'ri-menu-line', title: 'That\'s the tour!',
    body: 'Everything you just saw is in this menu. Want to see it again? Tap "See the demo" at the bottom of the menu any time.',
  },
]

const seenKey = (userId) => `demoTourSeen:${userId}`

// Remembered on the server (so a new phone doesn't ask again) and on this device
// (so the prompt stays away even if the request fails).
const wasTourSeen = (user) => {
  if (user?.tourSeenAt) return true
  if (!user?._id) return false
  try { return localStorage.getItem(seenKey(user._id)) === '1' } catch { return false }
}

// userId is unknown when the tour is started from the menu; the server call still covers it.
const markTourSeen = (userId) => {
  if (userId) {
    try { localStorage.setItem(seenKey(userId), '1') } catch { /* storage unavailable */ }
  }
  axios.post(`${API_BASE}/user/tour-seen`, {}).catch(() => { /* the local flag covers it */ })
}

const DemoTourCtx = createContext({ active: false, startTour: () => {}, dismissTour: () => {} })

export const DemoTourProvider = ({ children }) => {
  const [index, setIndex] = useState(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const active = index !== null
  const step = active ? STEPS[index] : null

  const startTour = useCallback((userId) => {
    markTourSeen(userId)
    setIndex(0)
    navigate(STEPS[0].path)
  }, [navigate])

  const dismissTour = useCallback((userId) => markTourSeen(userId), [])

  const goTo = (next) => {
    if (next < 0) return
    if (next >= STEPS.length) {
      setIndex(null)
      navigate('/user/profile')
      return
    }
    setIndex(next)
    if (STEPS[next].path !== pathname) navigate(STEPS[next].path)
  }

  // Leaving the client area (logout, session expired) ends the tour.
  useEffect(() => {
    if (active && (!pathname.startsWith('/user/') || pathname === '/user/login')) setIndex(null)
  }, [active, pathname])

  return (
    <DemoTourCtx.Provider value={{ active, startTour, dismissTour }}>
      {children}
      <AnimatePresence>
        {active && (
          <TourCard
            key='demo-tour'
            step={step}
            index={index}
            total={STEPS.length}
            onBack={() => goTo(index - 1)}
            onNext={() => goTo(index + 1)}
            onSkip={() => setIndex(null)}
          />
        )}
      </AnimatePresence>
      {active && step.target && step.path === pathname && <TargetRing key={`${index}`} selector={step.target} />}
    </DemoTourCtx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useDemoTour = () => useContext(DemoTourCtx)

// Pulsing ring around the control a step talks about. Pages are lazy-loaded and
// fill in after their data arrives, so the position is re-measured for a while.
const TargetRing = ({ selector }) => {
  const [rect, setRect] = useState(null)

  useEffect(() => {
    const measure = () => {
      const el = document.querySelector(selector)
      const r = el?.getBoundingClientRect()
      setRect(r && r.width ? { top: r.top, left: r.left, width: r.width, height: r.height } : null)
    }
    measure()
    const timer = setInterval(measure, 400)
    window.addEventListener('resize', measure)
    return () => { clearInterval(timer); window.removeEventListener('resize', measure) }
  }, [selector])

  if (!rect) return null
  const pad = 8
  return (
    <div
      aria-hidden='true'
      className='fixed z-[70] pointer-events-none rounded-full border-4 border-[#883bbc] animate-pulse shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]'
      style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
    />
  )
}

const TourCard = ({ step, index, total, onBack, onNext, onSkip }) => {
  const last = index === total - 1
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 40 }}
      transition={{ duration: 0.25 }}
      className='fixed inset-x-0 bottom-0 z-[80] pointer-events-none px-3 pb-[max(1rem,env(safe-area-inset-bottom))]'
    >
      <div
        role='dialog'
        aria-label={`${BRAND.appName} demo, step ${index + 1} of ${total}`}
        className='pointer-events-auto max-w-md mx-auto rounded-2xl bg-white/95 backdrop-blur-md border-2 border-[#883bbc] shadow-2xl shadow-[#883bbc]/40 p-4'
      >
        <div className='flex items-center justify-between gap-2'>
          <span className='text-xs font-bold uppercase tracking-wide text-[#883bbc]'>
            Demo · {index + 1} of {total}
          </span>
          <button onClick={onSkip} className='text-sm font-semibold text-zinc-500 hover:text-zinc-800 px-2 py-1 -mr-2'>
            {last ? 'Close' : 'Skip demo'}
          </button>
        </div>

        <div className='w-full h-1.5 bg-[#F7D6F3] rounded-full mt-2 overflow-hidden'>
          <motion.div
            className='h-full bg-[#883bbc] rounded-full'
            initial={false}
            animate={{ width: `${((index + 1) / total) * 100}%` }}
            transition={{ duration: 0.3 }}
          />
        </div>

        <AnimatePresence mode='wait'>
          <motion.div
            key={index}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.2 }}
            className='flex gap-3 mt-3'
          >
            <div className='w-11 h-11 rounded-full bg-[#883bbc] flex items-center justify-center shrink-0'>
              <i className={`${step.icon} text-2xl text-white`}></i>
            </div>
            <div className='min-w-0'>
              <h2 className='text-lg font-bold leading-6'>{step.title}</h2>
              <p className='text-sm text-zinc-700 leading-5 mt-1'>{step.body}</p>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className='flex items-center gap-2 mt-4'>
          <button
            onClick={onBack}
            disabled={index === 0}
            className='flex-1 py-2.5 rounded-lg border border-[#883bbc] text-[#883bbc] font-bold disabled:opacity-30 transition-opacity'
          >
            Back
          </button>
          <button
            onClick={onNext}
            className='flex-[2] py-2.5 rounded-lg bg-[#883bbc] text-white font-bold flex items-center justify-center gap-1'
          >
            {last ? 'Finish' : 'Next'} <i className={last ? 'ri-check-line' : 'ri-arrow-right-line'}></i>
          </button>
        </div>
      </div>
    </motion.div>
  )
}

// First-login prompt on the client dashboard, shown like an in-app notification.
export const DemoWelcome = ({ user }) => {
  const { active, startTour, dismissTour } = useDemoTour()
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!user?._id || wasTourSeen(user)) return
    const timer = setTimeout(() => setVisible(true), 700)
    return () => clearTimeout(timer)
  }, [user])

  const close = (start) => {
    setVisible(false)
    if (start) startTour(user._id)
    else dismissTour(user._id)
  }

  return (
    <AnimatePresence>
      {visible && !active && (
        <motion.div
          initial={{ opacity: 0, y: -40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -40 }}
          transition={{ duration: 0.4, ease: [0.34, 1.56, 0.64, 1] }}
          className='fixed inset-x-0 top-0 z-[80] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pointer-events-none'
        >
          <div role='alertdialog' aria-label='See the demo' className='pointer-events-auto max-w-md mx-auto rounded-2xl bg-white/95 backdrop-blur-md border border-[#f3a9de] shadow-2xl shadow-[#883bbc]/40 p-4'>
            <div className='flex items-start gap-3'>
              <div className='w-11 h-11 rounded-full bg-gradient-to-br from-[#883bbc] to-[#f3a9de] flex items-center justify-center shrink-0'>
                <i className='ri-play-circle-line text-2xl text-white'></i>
              </div>
              <div className='flex-1 min-w-0'>
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-xs font-semibold opacity-60'>{BRAND.appName} · now</span>
                  <button onClick={() => close(false)} aria-label='Dismiss' className='-mr-1 -mt-1 p-1 opacity-50 hover:opacity-100'>
                    <i className='ri-close-line text-lg'></i>
                  </button>
                </div>
                <h3 className='font-bold leading-5 mt-0.5'>Welcome{user.name ? `, ${user.name.split(' ')[0]}` : ''}! See the demo</h3>
                <p className='text-sm text-zinc-700 leading-5 mt-1'>
                  Take a quick tour of everything you can do in the app. It takes about a minute.
                </p>
              </div>
            </div>
            <div className='flex gap-2 mt-3'>
              <button onClick={() => close(false)} className='flex-1 py-2 rounded-lg border border-zinc-300 font-semibold text-zinc-600'>
                Maybe later
              </button>
              <button onClick={() => close(true)} className='flex-[2] py-2 rounded-lg bg-[#883bbc] text-white font-bold flex items-center justify-center gap-1'>
                <i className='ri-play-fill'></i> Start the demo
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
