import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { enablePush, disablePush, pushStatus, sendTestPush } from '../../lib/push.js'
import { errorMessage } from '../../lib/http.js'

const DISMISS_DAYS = 14
const dismissKey = (role) => `push-prompt-dismissed:${role}`

const usePushStatus = (role) => {
  const [status, setStatus] = useState('loading')
  const refresh = () => pushStatus(role).then(setStatus).catch(() => setStatus('unsupported'))
  useEffect(() => {
    refresh()
  }, [role]) // eslint-disable-line react-hooks/exhaustive-deps
  return [status, refresh]
}

// Dashboard card that invites the user to turn notifications on. Hidden when they are
// already on, impossible here, or the card was dismissed in the last two weeks.
// `t` (optional) translates the fixed texts, e.g. on the worker screens.
export const PushPrompt = ({ role, message, t = (s) => s }) => {
  const [status, refresh] = usePushStatus(role)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState(() => {
    const at = Number(localStorage.getItem(dismissKey(role)) || 0)
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000
  })

  const turnOn = async () => {
    setBusy(true)
    setError('')
    try {
      await enablePush(role)
      await refresh()
    } catch (e) {
      setError(e?.response ? errorMessage(e) : e.message)
    } finally {
      setBusy(false)
    }
  }

  const dismiss = () => {
    localStorage.setItem(dismissKey(role), String(Date.now()))
    setDismissed(true)
  }

  const show = status === 'off' && !dismissed
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className='w-full rounded-2xl bg-white/75 backdrop-blur-md border border-white shadow-lg shadow-[#883bbc]/10 px-4 py-3 flex items-start gap-3'
        >
          <div className='w-10 h-10 rounded-full bg-[#883bbc] text-white flex items-center justify-center shrink-0'>
            <i className='ri-notification-3-line text-xl'></i>
          </div>
          <div className='flex-1 min-w-0'>
            <p className='font-bold text-sm'>{t('Turn on notifications')}</p>
            <p className='text-xs font-semibold opacity-60 leading-4 mt-0.5'>{message}</p>
            {error && <p className='text-xs font-semibold text-red-600 mt-1'>{error}</p>}
            <div className='flex gap-2 mt-2'>
              <button onClick={turnOn} disabled={busy} className='px-3 py-1.5 rounded-lg bg-[#883bbc] text-white text-xs font-bold disabled:opacity-60 flex items-center gap-1'>
                {busy ? <i className='ri-loader-4-line animate-spin'></i> : <i className='ri-check-line'></i>} {t('Turn on')}
              </button>
              <button onClick={dismiss} className='px-3 py-1.5 rounded-lg bg-white border border-[#883bbc]/20 text-xs font-bold text-[#883bbc]'>
                {t('Not now')}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const STATUS_TEXT = {
  loading: 'Checking…',
  on: 'On for this device',
  off: 'Off for this device',
  denied: 'Blocked — allow notifications for this app in your browser or phone settings',
  unavailable: 'Not set up on the server yet',
  unsupported: 'Not supported on this device or browser',
}

// Profile row: switch notifications on/off for this device and send a test.
export const PushSettings = ({ role, t = (s) => s }) => {
  const [status, refresh] = usePushStatus(role)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState({ text: '', ok: true })

  const toggle = async () => {
    setBusy(true)
    setNote({ text: '', ok: true })
    try {
      if (status === 'on') await disablePush(role)
      else await enablePush(role)
      await refresh()
    } catch (e) {
      setNote({ text: t(e?.response ? errorMessage(e) : e.message), ok: false })
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    setNote({ text: '', ok: true })
    try {
      await sendTestPush(role)
      setNote({ text: t('Test sent — it should arrive in a few seconds.'), ok: true })
    } catch (e) {
      setNote({ text: t(errorMessage(e, 'Could not send a test notification')), ok: false })
    }
  }

  const canToggle = status === 'on' || status === 'off'
  return (
    <div className='w-full rounded-xl bg-white/60 backdrop-blur-md border border-white px-4 py-3'>
      <div className='flex items-center gap-3'>
        <i className='ri-notification-3-line text-2xl text-[#883bbc]'></i>
        <div className='flex-1 min-w-0'>
          <p className='font-bold text-sm'>{t('Push notifications')}</p>
          <p className='text-xs font-semibold opacity-60 leading-4'>{t(STATUS_TEXT[status] || STATUS_TEXT.unsupported)}</p>
        </div>
        {canToggle && (
          <button
            onClick={toggle}
            disabled={busy}
            role='switch'
            aria-checked={status === 'on'}
            aria-label='Push notifications'
            className={`w-12 h-7 rounded-full relative transition-colors shrink-0 disabled:opacity-60 ${status === 'on' ? 'bg-[#883bbc]' : 'bg-gray-300'}`}
          >
            <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${status === 'on' ? 'left-6' : 'left-1'}`} />
          </button>
        )}
      </div>
      {status === 'on' && (
        <button onClick={test} className='mt-2 text-xs font-bold text-[#883bbc] underline'>{t('Send a test notification')}</button>
      )}
      {note.text && <p className={`text-xs font-semibold mt-1 ${note.ok ? 'text-emerald-700' : 'text-red-600'}`}>{note.text}</p>}
    </div>
  )
}
