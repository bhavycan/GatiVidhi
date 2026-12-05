import moment from 'moment'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import CallMessage from '../Portals/CallMessage'
import { usePopcard } from '../context/PopCardContext'
import { API_BASE } from '../config.js'
import { errorMessage } from '../lib/http.js'

const PRIORITIES = [
  { key: 'low', label: 'Low', cls: 'bg-green-100 text-green-700 border-green-300' },
  { key: 'medium', label: 'Medium', cls: 'bg-yellow-100 text-yellow-700 border-yellow-300' },
  { key: 'high', label: 'High', cls: 'bg-red-100 text-red-600 border-red-300' },
]

// Dashboard "Having Issue?" box — files a support ticket the admin sees in Tickets.
const IssueWindow = ({ hasProject = true }) => {
  const { showPopcard } = usePopcard()
  const navigate = useNavigate()
  const box = useRef(null)
  const [issue, setIssue] = useState('')
  const [priority, setPriority] = useState('medium')
  const [sending, setSending] = useState(false)
  const [sentAt, setSentAt] = useState(null)
  const [error, setError] = useState('')
  const [isMessageOpen, setMessageOpen] = useState(false)
  const textmessage = 'Thank you! Your issue has been raised as a ticket. Our team will get back to you within 24 hours.'

  const canSend = issue.trim().length >= 3 && !sending && hasProject

  useEffect(() => {
    const input = box.current
    if (!input) return
    const handleFocus = () => input.scrollIntoView({ behavior: 'smooth', block: 'center' })
    input.addEventListener('focusin', handleFocus)
    return () => input.removeEventListener('focusin', handleFocus)
  }, [])

  const handleSend = async () => {
    if (!canSend) return
    setSending(true)
    setError('')
    try {
      await axios.post(`${API_BASE}/comment/create`, { note: issue.trim(), priorityLevel: priority })
      setIssue('')
      setPriority('medium')
      setSentAt(new Date())
      setMessageOpen(true)
      showPopcard('Sent!', true)
    } catch (err) {
      setError(errorMessage(err, 'Could not send your issue. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className='w-full backdrop-blur-md border-1 px-3 py-2 border-[#883bbc] mb-[10%] rounded-md overflow-hidden'>
      <div ref={box} className='textarea'>
        <textarea
          name='issue'
          id='issue'
          value={issue}
          disabled={!hasProject}
          placeholder={hasProject ? 'Type Your Issue Here...' : 'You can raise issues once your project is set up.'}
          className='w-full h-[20vh] outline-none bg-transparent text-md font-semibold resize-none disabled:opacity-50'
          onChange={(e) => setIssue(e.target.value)}
        ></textarea>
      </div>

      <div className='flex items-center gap-2 mb-2'>
        <span className='text-xs font-bold opacity-60'>Priority:</span>
        {PRIORITIES.map((p) => (
          <button
            key={p.key}
            type='button'
            onClick={() => setPriority(p.key)}
            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border transition-opacity
              ${p.cls} ${priority === p.key ? 'opacity-100 ring-1 ring-[#883bbc]' : 'opacity-50'}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && <p className='text-xs font-semibold text-red-500 mb-2'>{error}</p>}

      <div className='w-full min-h-[5.7vh] mb-[2%] flex items-center gap-2'>
        <AnimatePresence mode='wait'>
          {canSend ? (
            <motion.button
              key='send'
              type='button'
              onClick={handleSend}
              whileTap={{ scale: 0.9, transition: { duration: 0.2 } }}
              initial={{ opacity: 0, x: -50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50, transition: { duration: 0.2 } }}
              transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
              className='w-[50%] px-2 py-2 h-[5.7vh] bg-[#883bbc] flex items-center justify-center text-white rounded-md'
              aria-label='Send issue'
            >
              {sending ? <i className='ri-loader-4-line animate-spin text-2xl'></i> : <i className='ri-send-plane-fill text-2xl'></i>}
            </motion.button>
          ) : (
            <motion.h4
              key='hint'
              initial={{ opacity: 0, x: -50 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 50 }}
              transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
              className='text-black text-[2vh] font-bold flex-1'
            >
              {sentAt
                ? `Your issue was sent on ${moment(sentAt).format('LL')}.`
                : 'You can also ask our chatBot for update related questions.'}
            </motion.h4>
          )}
        </AnimatePresence>

        <button
          type='button'
          onClick={() => navigate('/user/ticket')}
          className='ml-auto text-xs font-bold text-[#883bbc] flex items-center gap-1 shrink-0'
        >
          My tickets <i className='ri-arrow-right-up-line'></i>
        </button>
      </div>

      <AnimatePresence mode='wait'>
        {isMessageOpen && <CallMessage message={{ isMessageOpen, setMessageOpen, textmessage, showPopcard }} />}
      </AnimatePresence>
    </div>
  )
}

export default IssueWindow
