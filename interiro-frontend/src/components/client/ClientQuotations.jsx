import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import moment from 'moment'
import axios from 'axios'
import PageShell from '../common/PageShell.jsx'
import DocumentViewer from '../common/DocumentViewer.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { BRAND } from '../../brand.js'
import { usePopcard } from '../../context/PopCardContext.jsx'

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`

const statusOf = (q) => {
  if (q.status === 'accepted') return { label: `Accepted ${moment(q.respondedAt).format('D MMM')}`, cls: 'bg-emerald-100 text-emerald-700', icon: 'ri-checkbox-circle-fill' }
  if (q.status === 'rejected') return { label: 'Changes requested', cls: 'bg-red-100 text-red-600', icon: 'ri-chat-forward-line' }
  if (q.expired) return { label: 'Expired', cls: 'bg-amber-100 text-amber-700', icon: 'ri-time-line' }
  return { label: 'Waiting for you', cls: 'bg-[#883bbc]/10 text-[#883bbc]', icon: 'ri-hourglass-line' }
}

// Items grouped by room, in the order the rooms first appear.
const byRoom = (items) => {
  const map = new Map()
  items.forEach((i) => {
    const room = i.room || 'General'
    if (!map.has(room)) map.set(room, [])
    map.get(room).push(i)
  })
  return [...map.entries()]
}

const RespondSheet = ({ mode, quotation, onClose, onDone }) => {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const accept = mode === 'accept'
  const submit = async () => {
    if (!accept && !note.trim()) return setError('Please tell us what you would like changed')
    setBusy(true)
    setError('')
    try {
      const { data } = await axios.post(`${API_BASE}/quotation/my/${quotation._id}/${accept ? 'accept' : 'decline'}`, { note })
      onDone(data.quotation)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return createPortal(
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className='fixed inset-0 z-[70] bg-black/40 flex items-end md:items-center justify-center'>
      <motion.div initial={{ y: 60 }} animate={{ y: 0 }} exit={{ y: 60 }} onClick={(e) => e.stopPropagation()} className='w-full md:max-w-md bg-white rounded-t-3xl md:rounded-3xl px-5 py-5'>
        <p className='text-lg font-bold'>{accept ? 'Accept this quotation?' : 'Request changes'}</p>
        <p className='text-sm font-semibold opacity-60 mt-1'>
          {accept
            ? `You are agreeing to ${quotation.displayNumber} for ${inr(quotation.total)}. ${BRAND.companyName} will plan the next steps with you.`
            : 'Tell us what to change — items, finishes or budget — and we will send a revised quotation.'}
        </p>
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={accept ? 'Anything you want to add? (optional)' : 'e.g. Please use a cheaper laminate in the kitchen'}
          className='w-full mt-3 rounded-xl border border-[#883bbc]/30 px-3 py-2 text-sm font-semibold outline-none focus:border-[#883bbc] resize-none'
        />
        {error && <p className='text-sm font-semibold text-red-600 mt-1'>{error}</p>}
        <div className='flex gap-2 mt-4'>
          <button onClick={onClose} className='flex-1 py-2.5 rounded-xl border border-[#883bbc]/30 font-bold text-[#883bbc]'>Cancel</button>
          <button onClick={submit} disabled={busy} className={`flex-1 py-2.5 rounded-xl text-white font-bold disabled:opacity-60 ${accept ? 'bg-emerald-600' : 'bg-[#883bbc]'}`}>
            {busy ? <i className='ri-loader-4-line animate-spin'></i> : accept ? 'Yes, accept' : 'Send request'}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  )
}

const QuotationDetail = ({ q, onPdf, onRespond }) => {
  const rooms = useMemo(() => byRoom(q.items), [q.items])
  const canRespond = q.status === 'sent' && !q.expired
  return (
    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className='overflow-hidden'>
      <div className='pt-3 mt-3 border-t border-black/5'>
        {rooms.map(([room, items]) => (
          <div key={room} className='mb-3'>
            <div className='flex justify-between items-baseline'>
              <p className='text-sm font-bold text-[#883bbc]'>{room}</p>
              <p className='text-xs font-bold opacity-50'>{inr(items.reduce((s, i) => s + (i.amount || 0), 0))}</p>
            </div>
            {items.map((i) => (
              <div key={i._id || i.description} className='flex justify-between gap-3 py-1.5 border-b border-black/5 last:border-0'>
                <div className='min-w-0'>
                  <p className='text-sm font-semibold'>{i.description}</p>
                  <p className='text-[11px] font-semibold opacity-50'>{i.quantity} {i.unit} × {inr(i.rate)}</p>
                </div>
                <p className='text-sm font-bold shrink-0'>{inr(i.amount)}</p>
              </div>
            ))}
          </div>
        ))}
        <div className='rounded-xl bg-[#883bbc]/5 px-3 py-2 text-sm font-semibold flex flex-col gap-0.5'>
          <div className='flex justify-between opacity-70'><span>Subtotal</span><span>{inr(q.subtotal)}</span></div>
          {q.discount > 0 && <div className='flex justify-between text-emerald-700'><span>Discount</span><span>− {inr(q.discount)}</span></div>}
          {q.taxPercent > 0 && <div className='flex justify-between opacity-70'><span>GST @ {q.taxPercent}%</span><span>{inr(q.taxAmount)}</span></div>}
          <div className='flex justify-between text-base font-bold text-[#883bbc] pt-1'><span>Total</span><span>{inr(q.total)}</span></div>
        </div>
        {q.notes && <p className='text-xs font-semibold opacity-70 mt-3'><span className='font-bold'>Notes: </span>{q.notes}</p>}
        {q.terms?.length > 0 && (
          <details className='mt-2'>
            <summary className='text-xs font-bold text-[#883bbc] cursor-pointer'>Terms &amp; conditions</summary>
            <ol className='list-decimal pl-5 mt-1 text-xs font-semibold opacity-70 space-y-0.5'>
              {q.terms.map((t) => <li key={t}>{t}</li>)}
            </ol>
          </details>
        )}
        <p className='text-[11px] font-semibold opacity-50 mt-2'>Valid until {moment(q.validUntil).format('D MMMM YYYY')}</p>
        {q.expired && q.status === 'sent' && (
          <p className='mt-2 text-xs font-semibold text-amber-800 bg-amber-50 rounded-lg px-3 py-2'>This quotation has expired. Message us and we will send an updated one.</p>
        )}
        <div className='flex flex-wrap gap-2 mt-3'>
          <button onClick={() => onPdf(q)} className='px-3 py-2 rounded-xl bg-white border border-[#883bbc]/30 text-[#883bbc] text-sm font-bold flex items-center gap-1'><i className='ri-file-pdf-2-line'></i> PDF</button>
          {canRespond && <button onClick={() => onRespond('decline', q)} className='px-3 py-2 rounded-xl bg-white border border-[#883bbc]/30 text-[#883bbc] text-sm font-bold'>Request changes</button>}
          {canRespond && <button onClick={() => onRespond('accept', q)} className='flex-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-1'><i className='ri-check-double-line'></i> Accept</button>}
        </div>
        {q.clientNote && <p className='text-xs font-semibold opacity-60 mt-2'>Your note: “{q.clientNote}”</p>}
      </div>
    </motion.div>
  )
}

const ClientQuotations = () => {
  const navigate = useNavigate()
  const { showPopcard } = usePopcard()
  const [quotations, setQuotations] = useState([])
  const [projectName, setProjectName] = useState('')
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [respond, setRespond] = useState(null)
  const [doc, setDoc] = useState(null)

  useEffect(() => {
    axios.get(`${API_BASE}/quotation/my`)
      .then(({ data }) => {
        const list = data.quotations || []
        setQuotations(list)
        setProjectName(data.projectName || '')
        const waiting = list.find((q) => q.status === 'sent' && !q.expired)
        setOpenId((waiting || list[0])?._id || null)
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }, [])

  const done = (updated) => {
    setQuotations((list) => list.map((q) => (q._id === updated._id ? { ...q, ...updated } : q)))
    setRespond(null)
    showPopcard(updated.status === 'accepted' ? 'Thank you! We have let the team know.' : 'Sent — we will get back to you with a revised quotation.', true, 3000)
  }

  return (
    <PageShell
      section='client'
      title='Quo'
      titleWhite='tations'
      subtitle={projectName ? `Detailed pricing for ${projectName}` : 'Detailed pricing for your project'}
    >
      <AnimatePresence>
        {doc && <DocumentViewer key={doc.url} url={doc.url} title={doc.title} filename={doc.filename} onClose={() => setDoc(null)} />}
        {respond && <RespondSheet mode={respond.mode} quotation={respond.q} onClose={() => setRespond(null)} onDone={done} />}
      </AnimatePresence>

      {loading && <div className='flex justify-center py-20'><i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i></div>}

      {!loading && (failed || quotations.length === 0) && (
        <div className='mt-[8%] px-4 py-8 rounded-2xl bg-white/60 backdrop-blur-md border border-white text-center'>
          <i className='ri-file-list-3-line text-4xl text-[#883bbc]'></i>
          <p className='font-bold mt-2'>{failed ? 'Could not load your quotations' : 'No quotations yet'}</p>
          <p className='text-sm font-semibold opacity-60 mt-1'>
            {failed ? 'Please check your connection and try again.' : `${BRAND.companyName} will share detailed pricing here.`}
          </p>
        </div>
      )}

      <div className='mt-6 flex flex-col gap-3'>
        {quotations.map((q) => {
          const status = statusOf(q)
          const open = openId === q._id
          return (
            <motion.div key={q._id} layout className={`rounded-2xl bg-white/75 backdrop-blur-md border shadow-sm px-4 py-3 ${q.status === 'sent' && !q.expired ? 'border-[#883bbc]/40 shadow-[#883bbc]/10' : 'border-white'}`}>
              <button onClick={() => setOpenId(open ? null : q._id)} className='w-full text-left flex items-start justify-between gap-3'>
                <div className='min-w-0'>
                  <p className='text-[11px] font-bold opacity-50'>{q.displayNumber} · {moment(q.sentAt || q.createdAt).format('D MMM YYYY')}</p>
                  <p className='font-bold'>{q.title}</p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 mt-1 ${status.cls}`}><i className={status.icon}></i>{status.label}</span>
                </div>
                <div className='text-right shrink-0'>
                  <p className='font-bold text-lg text-[#883bbc]'>{inr(q.total)}</p>
                  <i className={`ri-arrow-down-s-line text-xl opacity-50 inline-block transition-transform ${open ? 'rotate-180' : ''}`}></i>
                </div>
              </button>
              <AnimatePresence initial={false}>
                {open && (
                  <QuotationDetail
                    q={q}
                    onPdf={(x) => setDoc({ url: `${API_BASE}/quotation/my/${x._id}/pdf`, title: `Quotation ${x.displayNumber}`, filename: `Quotation-${x.displayNumber}.pdf` })}
                    onRespond={(mode, x) => setRespond({ mode, q: x })}
                  />
                )}
              </AnimatePresence>
            </motion.div>
          )
        })}
      </div>

      {!loading && quotations.length > 0 && (
        <button onClick={() => navigate('/user/support')} className='w-full mt-8 py-3 rounded-xl bg-white/70 border border-[#883bbc]/30 font-semibold text-[#883bbc] flex items-center justify-center gap-2'>
          <i className='ri-chat-3-line'></i> Questions about a quotation? Chat with us
        </button>
      )}
    </PageShell>
  )
}

export default ClientQuotations
