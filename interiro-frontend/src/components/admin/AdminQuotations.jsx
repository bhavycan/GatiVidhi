import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import moment from 'moment'
import axios from 'axios'
import PageShell from '../common/PageShell.jsx'
import DocumentViewer from '../common/DocumentViewer.jsx'
import AnimatedDropdown from '../common/AnimatedDropdown.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { useAdminMe } from '../../lib/adminMe.js'
import { usePopcard } from '../../context/PopCardContext.jsx'

const UNITS = ['nos', 'sq ft', 'rft', 'sqm', 'set', 'lot', 'pcs', 'kg']
const ROOMS = ['Living room', 'Dining', 'Kitchen', 'Master bedroom', 'Bedroom 2', 'Kids room', 'Guest room', 'Bathroom', 'Foyer', 'Pooja room', 'Study', 'Balcony', 'General']

const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const toDateInput = (d) => (d ? moment(d).format('YYYY-MM-DD') : '')

const STATUS = {
  draft: { label: 'Draft', cls: 'bg-gray-100 text-gray-600', icon: 'ri-draft-line' },
  sent: { label: 'Awaiting client', cls: 'bg-[#883bbc]/10 text-[#883bbc]', icon: 'ri-send-plane-line' },
  accepted: { label: 'Accepted', cls: 'bg-emerald-100 text-emerald-700', icon: 'ri-checkbox-circle-fill' },
  rejected: { label: 'Changes requested', cls: 'bg-red-100 text-red-600', icon: 'ri-close-circle-line' },
  superseded: { label: 'Revised', cls: 'bg-gray-100 text-gray-500', icon: 'ri-history-line' },
  expired: { label: 'Expired', cls: 'bg-amber-100 text-amber-700', icon: 'ri-time-line' },
}

// Same arithmetic as the server (the server's numbers are the ones that count).
const computeTotals = (items, discount, taxPercent) => {
  const subtotal = round2(items.reduce((s, i) => s + round2((Number(i.quantity) || 0) * (Number(i.rate) || 0)), 0))
  const disc = round2(Math.min(Number(discount) || 0, subtotal))
  const tax = round2(((subtotal - disc) * (Number(taxPercent) || 0)) / 100)
  return { subtotal, discount: disc, tax, total: round2(subtotal - disc + tax) }
}

const fieldBase = 'rounded-lg border border-[#883bbc]/25 bg-white/90 px-2.5 py-2 text-sm font-semibold outline-none focus:border-[#883bbc]'
const fieldCls = `${fieldBase} w-full`
let rowKey = 0
const newItem = (room = '') => ({ key: ++rowKey, room, description: '', quantity: 1, unit: 'nos', rate: '' })

const QuotationEditor = ({ projects, defaults, initial, onCancel, onSaved }) => {
  const { showPopcard } = usePopcard()
  const editing = Boolean(initial?._id)
  const [projectId, setProjectId] = useState(initial?.projectId?._id || initial?.projectId || '')
  const [title, setTitle] = useState(initial?.title || '')
  const [validUntil, setValidUntil] = useState(toDateInput(initial?.validUntil || defaults?.validUntil))
  const [items, setItems] = useState(() =>
    initial?.items?.length ? initial.items.map((i) => ({ ...i, key: ++rowKey })) : [newItem(ROOMS[0])]
  )
  const [discount, setDiscount] = useState(initial?.discount ?? 0)
  const [taxPercent, setTaxPercent] = useState(initial?.taxPercent ?? defaults?.taxPercent ?? 18)
  const [notes, setNotes] = useState(initial?.notes || '')
  const [terms, setTerms] = useState((initial?.terms || defaults?.terms || []).join('\n'))
  const [saving, setSaving] = useState('')

  const totals = useMemo(() => computeTotals(items, discount, taxPercent), [items, discount, taxPercent])
  const update = (key, patch) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  const remove = (key) => setItems((list) => (list.length > 1 ? list.filter((i) => i.key !== key) : list))
  const addItem = () => setItems((list) => [...list, newItem(list[list.length - 1]?.room || '')])
  const addRoom = () => {
    const used = new Set(items.map((i) => i.room))
    setItems((list) => [...list, newItem(ROOMS.find((r) => !used.has(r)) || '')])
  }

  const save = async (andSend) => {
    if (!projectId) return showPopcard('Choose a project', false, 2500)
    if (!title.trim()) return showPopcard('Give the quotation a title', false, 2500)
    const clean = items.filter((i) => i.description.trim())
    if (!clean.length) return showPopcard('Add at least one item with a description', false, 2500)
    const body = {
      projectId,
      title,
      validUntil,
      discount: Number(discount) || 0,
      taxPercent: Number(taxPercent) || 0,
      notes,
      terms: terms.split('\n'),
      items: clean.map(({ room, description, quantity, unit, rate }) => ({ room, description, quantity: Number(quantity) || 0, unit, rate: Number(rate) || 0 })),
    }
    setSaving(andSend ? 'send' : 'save')
    try {
      let { data } = editing
        ? await axios.put(`${API_BASE}/quotation/${initial._id}`, body)
        : await axios.post(`${API_BASE}/quotation`, body)
      if (andSend) ({ data } = await axios.post(`${API_BASE}/quotation/${data.quotation._id}/send`, {}))
      showPopcard(andSend ? 'Quotation sent to the client' : 'Draft saved', true, 2200)
      onSaved(data.quotation)
    } catch (e) {
      showPopcard(errorMessage(e, 'Could not save the quotation'), false, 3500)
    } finally {
      setSaving('')
    }
  }

  // Rooms in order of first appearance, for the per-room subtotals.
  const roomTotals = useMemo(() => {
    const map = new Map()
    items.forEach((i) => {
      const room = i.room || 'General'
      map.set(room, (map.get(room) || 0) + round2((Number(i.quantity) || 0) * (Number(i.rate) || 0)))
    })
    return [...map.entries()]
  }, [items])

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className='mt-5 flex flex-col gap-4'>
      <div className='rounded-2xl bg-white/75 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10 px-4 py-4 flex flex-col gap-3'>
        <div className='flex items-center justify-between'>
          <p className='font-bold'>{editing ? `Edit ${initial.displayNumber}` : 'New quotation'}</p>
          <button onClick={onCancel} className='text-sm font-bold text-[#883bbc] flex items-center gap-1'><i className='ri-arrow-left-line'></i> Back</button>
        </div>
        <div>
          <p className='text-xs font-bold opacity-60 mb-1'>Project</p>
          <AnimatedDropdown
            label='Choose a project…'
            options={projects}
            selected={projects.find((p) => p._id === projectId)}
            onSelect={(p) => setProjectId(p._id)}
            disabled={editing}
            scrollable
            renderSelected={(p) => p.projectName}
            renderOption={(p) => (
              <>
                <p className='font-semibold text-base'>{p.projectName}</p>
                <p className='text-xs opacity-50 font-semibold mt-[2px]'>{p.clientId?.name || 'No client yet'}</p>
              </>
            )}
          />
        </div>
        <label className='text-xs font-bold opacity-60'>Title
          <input className={`${fieldCls} mt-1`} placeholder='e.g. 3BHK full interiors — phase 1' value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className='text-xs font-bold opacity-60'>Valid until
          <input type='date' className={`${fieldCls} mt-1`} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </label>
      </div>

      <div className='rounded-2xl bg-white/75 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10 px-3 py-4'>
        <div className='flex items-center justify-between px-1 mb-2'>
          <p className='font-bold'>Items</p>
          <p className='text-xs font-semibold opacity-60'>{items.length} item{items.length === 1 ? '' : 's'}</p>
        </div>
        <datalist id='quotation-rooms'>{ROOMS.map((r) => <option key={r} value={r} />)}</datalist>
        <div className='flex flex-col gap-2'>
          {items.map((item, idx) => (
            <div key={item.key} className='rounded-xl border border-[#883bbc]/15 bg-white/70 px-2.5 py-2.5'>
              <div className='flex gap-2 items-center'>
                <span className='w-6 h-6 rounded-full bg-[#883bbc]/10 text-[#883bbc] text-[11px] font-bold flex items-center justify-center shrink-0'>{idx + 1}</span>
                <input list='quotation-rooms' className={`${fieldBase} flex-1 min-w-0`} placeholder='Room (e.g. Kitchen)' aria-label='Room' value={item.room} onChange={(e) => update(item.key, { room: e.target.value })} />
                <button onClick={() => remove(item.key)} aria-label='Remove item' className='w-8 h-8 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center shrink-0'>
                  <i className='ri-delete-bin-line'></i>
                </button>
              </div>
              <input className={`${fieldCls} mt-2`} placeholder={`Item ${idx + 1} — e.g. Wardrobe, laminate finish`} aria-label='Description' value={item.description} onChange={(e) => update(item.key, { description: e.target.value })} />
              <div className='grid grid-cols-[4.5rem_5.5rem_1fr] gap-2 mt-2'>
                <input type='number' min='0' step='any' inputMode='decimal' aria-label='Quantity' placeholder='Qty' className={`${fieldBase} min-w-0`} value={item.quantity} onChange={(e) => update(item.key, { quantity: e.target.value })} />
                <AnimatedDropdown
                  compact
                  ariaLabel='Unit'
                  label='Unit'
                  options={UNITS}
                  selected={item.unit}
                  onSelect={(unit) => update(item.key, { unit })}
                  buttonClassName={`${fieldBase} px-2`}
                />
                <input type='number' min='0' step='any' inputMode='decimal' aria-label='Rate' placeholder='Rate ₹' className={`${fieldBase} min-w-0`} value={item.rate} onChange={(e) => update(item.key, { rate: e.target.value })} />
              </div>
              <p className='text-right text-xs font-bold text-[#883bbc] mt-1.5'>
                <span className='opacity-50 font-semibold'>{item.quantity || 0} × {inr(item.rate)} = </span>{inr((Number(item.quantity) || 0) * (Number(item.rate) || 0))}
              </p>
            </div>
          ))}
        </div>
        <div className='flex gap-2 mt-3'>
          <button onClick={addItem} className='flex-1 py-2 rounded-xl border-2 border-dashed border-[#883bbc]/40 text-[#883bbc] text-sm font-bold'><i className='ri-add-line'></i> Add item</button>
          <button onClick={addRoom} className='flex-1 py-2 rounded-xl border-2 border-dashed border-[#883bbc]/40 text-[#883bbc] text-sm font-bold'><i className='ri-door-open-line'></i> Add room</button>
        </div>
      </div>

      <div className='rounded-2xl bg-white/75 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10 px-4 py-4 flex flex-col gap-3'>
        {roomTotals.length > 1 && (
          <div className='flex flex-col gap-1 pb-3 border-b border-black/5'>
            {roomTotals.map(([room, amount]) => (
              <div key={room} className='flex justify-between text-xs font-semibold opacity-70'><span>{room}</span><span>{inr(amount)}</span></div>
            ))}
          </div>
        )}
        <div className='grid grid-cols-2 gap-3'>
          <label className='text-xs font-bold opacity-60'>Discount (₹)
            <input type='number' min='0' inputMode='decimal' className={`${fieldCls} mt-1`} value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </label>
          <label className='text-xs font-bold opacity-60'>GST %
            <input type='number' min='0' max='100' inputMode='decimal' className={`${fieldCls} mt-1`} value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} />
          </label>
        </div>
        <div className='flex flex-col gap-1 text-sm font-semibold'>
          <div className='flex justify-between opacity-70'><span>Subtotal</span><span>{inr(totals.subtotal)}</span></div>
          {totals.discount > 0 && <div className='flex justify-between opacity-70'><span>Discount</span><span>− {inr(totals.discount)}</span></div>}
          {Number(taxPercent) > 0 && <div className='flex justify-between opacity-70'><span>GST @ {taxPercent}%</span><span>{inr(totals.tax)}</span></div>}
          <div className='flex justify-between text-lg font-bold text-[#883bbc] pt-1 border-t border-black/5'><span>Total</span><span>{inr(totals.total)}</span></div>
        </div>
        <label className='text-xs font-bold opacity-60'>Notes for the client (optional)
          <textarea rows={2} className={`${fieldCls} mt-1 resize-none`} placeholder='Brands, finishes, exclusions…' value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <label className='text-xs font-bold opacity-60'>Terms &amp; conditions (one per line)
          <textarea rows={4} className={`${fieldCls} mt-1`} value={terms} onChange={(e) => setTerms(e.target.value)} />
        </label>
      </div>

      <div className='flex gap-2'>
        <button onClick={() => save(false)} disabled={Boolean(saving)} className='flex-1 py-3 rounded-xl bg-white border border-[#883bbc]/30 text-[#883bbc] font-bold disabled:opacity-60'>
          {saving === 'save' ? <i className='ri-loader-4-line animate-spin'></i> : 'Save draft'}
        </button>
        <button onClick={() => save(true)} disabled={Boolean(saving)} className='flex-1 py-3 rounded-xl bg-[#883bbc] text-white font-bold disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg shadow-[#883bbc]/30'>
          {saving === 'send' ? <i className='ri-loader-4-line animate-spin'></i> : <><i className='ri-send-plane-fill'></i> Send to client</>}
        </button>
      </div>
    </motion.div>
  )
}

const QuotationCard = ({ q, canFinance, onEdit, onSend, onRevise, onDelete, onPdf, onPlan }) => {
  const status = STATUS[q.expired ? 'expired' : q.status] || STATUS.draft
  const [confirmDelete, setConfirmDelete] = useState(false)
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className='rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-sm px-4 py-3'>
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <p className='text-[11px] font-bold opacity-50'>{q.displayNumber} · {q.projectId?.projectName}</p>
          <p className='font-bold truncate'>{q.title}</p>
          <p className='text-xs font-semibold opacity-60'>
            {q.items.length} item{q.items.length === 1 ? '' : 's'} · {q.sentAt ? `sent ${moment(q.sentAt).format('D MMM')}` : `created ${moment(q.createdAt).format('D MMM')}`}
            {q.createdByName ? ` · by ${q.createdByName}` : ''}
          </p>
        </div>
        <div className='text-right shrink-0'>
          <p className='font-bold text-[#883bbc]'>{inr(q.total)}</p>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 mt-1 ${status.cls}`}><i className={status.icon}></i>{status.label}</span>
        </div>
      </div>
      {q.clientNote && (q.status === 'accepted' || q.status === 'rejected') && (
        <p className={`text-xs font-semibold mt-2 px-3 py-2 rounded-lg ${q.status === 'accepted' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
          <i className='ri-chat-quote-line'></i> “{q.clientNote}”
        </p>
      )}
      <div className='flex flex-wrap gap-2 mt-3'>
        <button onClick={() => onPdf(q)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-file-pdf-2-line'></i> PDF</button>
        {q.status === 'draft' && <button onClick={() => onEdit(q)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-edit-line'></i> Edit</button>}
        {q.status === 'draft' && <button onClick={() => onSend(q)} className='px-3 py-1.5 rounded-lg bg-[#883bbc] text-white text-xs font-bold flex items-center gap-1'><i className='ri-send-plane-fill'></i> Send</button>}
        {['sent', 'rejected'].includes(q.status) && <button onClick={() => onRevise(q)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-git-branch-line'></i> Revise</button>}
        {q.status === 'accepted' && canFinance && <button onClick={() => onPlan(q)} className='px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1'><i className='ri-money-rupee-circle-line'></i> Payment plan</button>}
        {q.status !== 'accepted' && !confirmDelete && <button onClick={() => setConfirmDelete(true)} aria-label='Delete quotation' className='ml-auto px-2 py-1.5 rounded-lg text-red-500 text-xs font-bold'><i className='ri-delete-bin-line'></i></button>}
        {confirmDelete && (
          <span className='ml-auto flex items-center gap-2'>
            <span className='text-xs font-bold text-red-600'>Delete?</span>
            <button onClick={() => onDelete(q)} className='px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold'>Yes</button>
            <button onClick={() => setConfirmDelete(false)} className='px-2.5 py-1 rounded-lg border text-xs font-bold'>No</button>
          </span>
        )}
      </div>
    </motion.div>
  )
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'draft', label: 'Drafts' },
  { key: 'sent', label: 'Awaiting' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'rejected', label: 'Changes' },
]

const AdminQuotations = () => {
  const navigate = useNavigate()
  const { showPopcard } = usePopcard()
  const { permissions } = useAdminMe()
  const [quotations, setQuotations] = useState([])
  const [projects, setProjects] = useState([])
  const [defaults, setDefaults] = useState(null)
  const [loading, setLoading] = useState(true)
  const [editor, setEditor] = useState(null) // null | {} (new) | quotation (edit)
  const [filter, setFilter] = useState('all')
  const [projectFilter, setProjectFilter] = useState('')
  const [doc, setDoc] = useState(null)

  const load = async () => {
    try {
      const [q, p, d] = await Promise.all([
        axios.get(`${API_BASE}/quotation/all`),
        axios.get(`${API_BASE}/project/all`),
        axios.get(`${API_BASE}/quotation/defaults`),
      ])
      setQuotations(q.data.quotations || [])
      setProjects((p.data.projects || []).filter((x) => x.status !== 'cancelled'))
      setDefaults(d.data)
    } catch (e) {
      showPopcard(errorMessage(e, 'Could not load quotations'), false, 3000)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const upsert = (q) => setQuotations((list) => [q, ...list.filter((x) => x._id !== q._id)])

  const act = async (fn, ok) => {
    try {
      await fn()
      if (ok) showPopcard(ok, true, 2200)
    } catch (e) {
      showPopcard(errorMessage(e), false, 3500)
    }
  }
  const send = (q) => act(async () => {
    const { data } = await axios.post(`${API_BASE}/quotation/${q._id}/send`, {})
    await load()
    return data
  }, 'Quotation sent to the client')
  const revise = (q) => act(async () => {
    const { data } = await axios.post(`${API_BASE}/quotation/${q._id}/revise`, {})
    upsert(data.quotation)
    setEditor(data.quotation)
  }, 'Revision created — edit it and send')
  const remove = (q) => act(async () => {
    await axios.delete(`${API_BASE}/quotation/${q._id}`)
    setQuotations((list) => list.filter((x) => x._id !== q._id))
  }, 'Quotation deleted')
  const pdf = (q) => setDoc({ url: `${API_BASE}/quotation/${q._id}/pdf`, title: `Quotation ${q.displayNumber}`, filename: `Quotation-${q.displayNumber}.pdf` })
  const plan = (q) => navigate('/admin/payments', { state: { fromQuotation: true, projectId: q.projectId?._id, totalAmount: q.total } })

  const visible = quotations
    .filter((q) => q.status !== 'superseded' || filter === 'all')
    .filter((q) => filter === 'all' || q.status === filter)
    .filter((q) => !projectFilter || q.projectId?._id === projectFilter)

  const summary = useMemo(() => {
    const accepted = quotations.filter((q) => q.status === 'accepted')
    return {
      awaiting: quotations.filter((q) => q.status === 'sent').length,
      acceptedValue: accepted.reduce((s, q) => s + q.total, 0),
      acceptedCount: accepted.length,
    }
  }, [quotations])

  return (
    <PageShell
      title='Quo'
      titleWhite='tations'
      subtitle='Price the work room by room and get the client’s go-ahead in the app'
      actions={!editor && (
        <button onClick={() => setEditor({})} className='shrink-0 mb-[4%] px-3 py-2 rounded-xl bg-[#883bbc] text-white text-sm font-bold flex items-center gap-1 shadow-lg shadow-[#883bbc]/30'>
          <i className='ri-add-line'></i> New
        </button>
      )}
    >
      <AnimatePresence>
        {doc && <DocumentViewer key={doc.url} url={doc.url} title={doc.title} filename={doc.filename} onClose={() => setDoc(null)} />}
      </AnimatePresence>

      {editor ? (
        <QuotationEditor
          key={editor._id || 'new'}
          projects={projects}
          defaults={defaults}
          initial={editor._id ? editor : null}
          onCancel={() => setEditor(null)}
          onSaved={(q) => {
            upsert(q)
            setEditor(null)
            load()
          }}
        />
      ) : (
        <>
          {!loading && quotations.length > 0 && (
            <div className='mt-5 grid grid-cols-2 gap-3'>
              <div className='rounded-xl bg-white/60 border border-white px-3 py-2'>
                <p className='text-xl font-bold'>{summary.awaiting}</p>
                <p className='text-[11px] font-bold uppercase opacity-60'>Awaiting client</p>
              </div>
              <div className='rounded-xl bg-emerald-50/80 border border-emerald-100 px-3 py-2'>
                <p className='text-xl font-bold text-emerald-700'>{inr(summary.acceptedValue)}</p>
                <p className='text-[11px] font-bold uppercase text-emerald-700/70'>Accepted ({summary.acceptedCount})</p>
              </div>
            </div>
          )}

          <div className='mt-4 flex gap-2 overflow-x-auto pb-1'>
            {FILTERS.map((f) => (
              <button key={f.key} onClick={() => setFilter(f.key)} className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 border ${filter === f.key ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/60 border-white text-[#883bbc]'}`}>
                {f.label}
              </button>
            ))}
          </div>
          {projects.length > 1 && (
            <div className='mt-3'>
              <AnimatedDropdown
                label='All projects'
                options={[{ _id: '', projectName: 'All projects' }, ...projects]}
                selected={projects.find((p) => p._id === projectFilter)}
                onSelect={(p) => setProjectFilter(p._id)}
                scrollable
                renderSelected={(p) => p.projectName}
                renderOption={(p) => <p className='font-semibold text-base'>{p.projectName}</p>}
              />
            </div>
          )}

          {loading && <div className='flex justify-center py-20'><i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i></div>}

          {!loading && visible.length === 0 && (
            <div className='mt-6 px-4 py-8 rounded-2xl bg-white/60 backdrop-blur-md border border-white text-center'>
              <i className='ri-file-list-3-line text-4xl text-[#883bbc]'></i>
              <p className='font-bold mt-2'>{quotations.length ? 'Nothing here' : 'No quotations yet'}</p>
              <p className='text-sm font-semibold opacity-60 mt-1'>
                {quotations.length ? 'Try another filter.' : 'Create one, send it, and the client can accept it right in the app.'}
              </p>
              {!quotations.length && (
                <button onClick={() => setEditor({})} className='mt-4 px-4 py-2 rounded-xl bg-[#883bbc] text-white text-sm font-bold'>Create a quotation</button>
              )}
            </div>
          )}

          <div className='mt-4 flex flex-col gap-3'>
            {visible.map((q) => (
              <QuotationCard key={q._id} q={q} canFinance={permissions.finance} onEdit={setEditor} onSend={send} onRevise={revise} onDelete={remove} onPdf={pdf} onPlan={plan} />
            ))}
          </div>
        </>
      )}
    </PageShell>
  )
}

export default AdminQuotations
