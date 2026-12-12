import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useLocation } from 'react-router-dom'
import moment from 'moment'
import axios from 'axios'
import PageShell from '../common/PageShell.jsx'
import DocumentViewer from '../common/DocumentViewer.jsx'
import AnimatedDropdown from '../common/AnimatedDropdown.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { usePopcard } from '../../context/PopCardContext.jsx'
import { inr, round2, CATEGORIES, categoryOf, UNITS, ROOMS, card, fieldBase, fieldCls } from '../../lib/finance.js'

// Vendors and purchase orders (owners and managers). Receiving an order books its cost on the
// project's budget; "Undo received" takes it off again (purchase.controller.js).

const STATUS = {
  draft: { label: 'Draft', cls: 'bg-gray-100 text-gray-600', icon: 'ri-draft-line' },
  ordered: { label: 'Ordered', cls: 'bg-[#883bbc]/10 text-[#883bbc]', icon: 'ri-truck-line' },
  received: { label: 'Received', cls: 'bg-emerald-100 text-emerald-700', icon: 'ri-checkbox-circle-fill' },
  cancelled: { label: 'Cancelled', cls: 'bg-red-100 text-red-600', icon: 'ri-close-circle-line' },
}

let rowKey = 0
const newItem = (room = '') => ({ key: ++rowKey, room, description: '', quantity: 1, unit: 'nos', rate: '' })
const toDateInput = (d) => (d ? moment(d).format('YYYY-MM-DD') : '')

// ── Vendor form ─────────────────────────────────────────────────────────────

const emptyVendor = { name: '', contactPerson: '', phone: '', email: '', gstin: '', address: '', category: 'material', notes: '' }

const VendorForm = ({ initial, onCancel, onSaved }) => {
  const { showPopcard } = usePopcard()
  const [form, setForm] = useState({ ...emptyVendor, ...(initial || {}) })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const save = async (e) => {
    e.preventDefault()
    if (!form.name.trim()) return showPopcard('Vendor name is required', false, 2500)
    setSaving(true)
    try {
      const body = Object.fromEntries(Object.keys(emptyVendor).map((k) => [k, form[k]]))
      const { data } = initial?._id
        ? await axios.put(`${API_BASE}/purchase/vendors/${initial._id}`, body)
        : await axios.post(`${API_BASE}/purchase/vendors`, body)
      showPopcard(initial?._id ? 'Vendor updated' : 'Vendor added', true, 1800)
      onSaved(data.vendor)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not save the vendor'), false, 3000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className={`${card} px-4 py-4 flex flex-col gap-2 mt-4`}>
      <div className='flex items-center justify-between'>
        <p className='font-bold'>{initial?._id ? 'Edit vendor' : 'New vendor'}</p>
        <button type='button' onClick={onCancel} className='text-sm font-bold text-[#883bbc]'>Cancel</button>
      </div>
      <input className={fieldCls} placeholder='Business name *' value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <div className='grid grid-cols-2 gap-2'>
        <input className={`${fieldBase} min-w-0`} placeholder='Contact person' value={form.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} />
        <input type='tel' inputMode='tel' className={`${fieldBase} min-w-0`} placeholder='Phone' value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
      </div>
      <div className='grid grid-cols-2 gap-2'>
        <input type='email' className={`${fieldBase} min-w-0`} placeholder='Email' value={form.email} onChange={(e) => set({ email: e.target.value })} />
        <input className={`${fieldBase} min-w-0 uppercase`} placeholder='GSTIN' value={form.gstin} onChange={(e) => set({ gstin: e.target.value })} />
      </div>
      <textarea rows={2} className={`${fieldCls} resize-none`} placeholder='Address' value={form.address} onChange={(e) => set({ address: e.target.value })} />
      <div>
        <p className='text-xs font-bold opacity-60 mb-1'>Usually supplies</p>
        <AnimatedDropdown
          compact
          ariaLabel='Category'
          label='Category'
          options={CATEGORIES}
          selected={categoryOf(form.category)}
          onSelect={(c) => set({ category: c.key })}
          renderSelected={(c) => c.label}
          renderOption={(c) => <span className='font-semibold'><i className={`${c.icon} mr-1`}></i>{c.label}</span>}
          buttonClassName={`${fieldBase} w-full text-left`}
        />
      </div>
      <textarea rows={2} className={`${fieldCls} resize-none`} placeholder='Notes (payment terms, brands…)' value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      <button type='submit' disabled={saving} className='py-2.5 rounded-xl bg-[#883bbc] text-white font-bold disabled:opacity-60'>
        {saving ? <i className='ri-loader-4-line animate-spin'></i> : 'Save vendor'}
      </button>
    </form>
  )
}

// ── Import items from the accepted quotation ────────────────────────────────

const QuotationImport = ({ projectId, onImport, onClose }) => {
  const [quotations, setQuotations] = useState(null)
  const [picked, setPicked] = useState(new Set())

  useEffect(() => {
    axios.get(`${API_BASE}/purchase/quotation-items/${projectId}`)
      .then(({ data }) => setQuotations(data.quotations || []))
      .catch(() => setQuotations([]))
  }, [projectId])

  const keyOf = (qi, ii) => `${qi}:${ii}`
  const toggle = (k) => setPicked((s) => {
    const next = new Set(s)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    return next
  })

  const apply = () => {
    const items = []
    quotations.forEach((q, qi) => q.items.forEach((item, ii) => {
      if (picked.has(keyOf(qi, ii))) items.push(item)
    }))
    onImport(items, quotations.length === 1 ? quotations[0]._id : null)
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className='fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-end md:items-center justify-center p-4' onClick={onClose}>
      <motion.div initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }} onClick={(e) => e.stopPropagation()} className='w-full max-w-md max-h-[80vh] flex flex-col bg-white rounded-2xl overflow-hidden shadow-xl'>
        <div className='px-4 py-3 border-b border-[#883bbc]/15 flex items-center justify-between bg-gradient-to-r from-[#F7D6F3] to-transparent'>
          <div>
            <p className='font-bold'>Items from the quotation</p>
            <p className='text-xs font-semibold opacity-60'>Pick what to order. Enter your cost rate after.</p>
          </div>
          <button onClick={onClose} aria-label='Close' className='w-8 h-8 rounded-full bg-white/70 flex items-center justify-center'><i className='ri-close-line text-lg'></i></button>
        </div>
        <div className='flex-1 overflow-y-auto px-4 py-3'>
          {!quotations && <div className='flex justify-center py-10'><i className='ri-loader-4-line animate-spin text-2xl text-[#883bbc]'></i></div>}
          {quotations?.length === 0 && <p className='text-sm font-semibold opacity-60 text-center py-8'>This project has no accepted quotation yet.</p>}
          {quotations?.map((q, qi) => (
            <div key={q._id} className='mb-3'>
              <p className='text-xs font-bold opacity-50 mb-1'>{q.displayNumber} · {q.title}</p>
              {q.items.map((item, ii) => {
                const k = keyOf(qi, ii)
                return (
                  <label key={k} className='flex items-start gap-3 py-2 border-b border-black/5 cursor-pointer'>
                    <input type='checkbox' checked={picked.has(k)} onChange={() => toggle(k)} className='mt-1 accent-[#883bbc] w-4 h-4' />
                    <span className='min-w-0'>
                      <span className='block text-sm font-semibold'>{item.description}</span>
                      <span className='block text-xs opacity-60 font-semibold'>{item.room || 'General'} · {item.quantity} {item.unit}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          ))}
        </div>
        <div className='px-4 py-3 border-t border-black/5 flex gap-2'>
          <button onClick={() => setPicked(new Set(quotations?.flatMap((q, qi) => q.items.map((_, ii) => keyOf(qi, ii))) || []))} className='flex-1 py-2.5 rounded-xl border border-[#883bbc]/30 text-[#883bbc] font-bold text-sm'>Select all</button>
          <button onClick={apply} disabled={!picked.size} className='flex-1 py-2.5 rounded-xl bg-[#883bbc] text-white font-bold text-sm disabled:opacity-50'>Add {picked.size || ''} item{picked.size === 1 ? '' : 's'}</button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Order editor ────────────────────────────────────────────────────────────

const OrderEditor = ({ projects, vendors, initial, presetProjectId, onCancel, onSaved, onAddVendor }) => {
  const { showPopcard } = usePopcard()
  const editing = Boolean(initial?._id)
  const [projectId, setProjectId] = useState(initial?.projectId || presetProjectId || '')
  const [vendorId, setVendorId] = useState(initial?.vendorId || '')
  const [category, setCategory] = useState(initial?.category || 'material')
  const [expectedDate, setExpectedDate] = useState(toDateInput(initial?.expectedDate))
  const [deliveryAddress, setDeliveryAddress] = useState(initial?.deliveryAddress || '')
  const [taxPercent, setTaxPercent] = useState(initial?.taxPercent ?? 18)
  const [notes, setNotes] = useState(initial?.notes || '')
  const [quotationId, setQuotationId] = useState(initial?.quotationId || null)
  const [items, setItems] = useState(() => (initial?.items?.length ? initial.items.map((i) => ({ ...i, key: ++rowKey })) : [newItem()]))
  const [importOpen, setImportOpen] = useState(false)
  const [saving, setSaving] = useState('')

  const subtotal = round2(items.reduce((s, i) => s + round2((Number(i.quantity) || 0) * (Number(i.rate) || 0)), 0))
  const tax = round2((subtotal * (Number(taxPercent) || 0)) / 100)
  const update = (key, patch) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  const remove = (key) => setItems((list) => (list.length > 1 ? list.filter((i) => i.key !== key) : list))

  // Vendor picked → its usual category, unless the order already has items of another kind.
  const pickVendor = (v) => {
    setVendorId(v._id)
    if (!editing && v.category) setCategory(v.category)
  }

  const importItems = (picked, fromQuotation) => {
    const rows = picked.map((p) => ({ ...newItem(p.room), description: p.description, quantity: p.quantity, unit: p.unit || 'nos' }))
    setItems((list) => [...list.filter((i) => i.description.trim()), ...rows])
    if (fromQuotation) setQuotationId(fromQuotation)
    setImportOpen(false)
  }

  const save = async (andOrder) => {
    if (!projectId) return showPopcard('Choose a project', false, 2500)
    if (!vendorId) return showPopcard('Choose a vendor', false, 2500)
    const clean = items.filter((i) => i.description.trim())
    if (!clean.length) return showPopcard('Add at least one item', false, 2500)
    if (clean.some((i) => i.rate === '' || Number(i.rate) < 0)) return showPopcard('Enter a rate for every item', false, 2500)
    const body = {
      projectId, vendorId, category, expectedDate: expectedDate || null, deliveryAddress, notes, quotationId,
      taxPercent: Number(taxPercent) || 0,
      items: clean.map(({ room, description, quantity, unit, rate }) => ({ room, description, quantity: Number(quantity) || 0, unit, rate: Number(rate) || 0 })),
    }
    setSaving(andOrder ? 'order' : 'save')
    try {
      let { data } = editing
        ? await axios.put(`${API_BASE}/purchase/orders/${initial._id}`, body)
        : await axios.post(`${API_BASE}/purchase/orders`, body)
      if (andOrder) ({ data } = await axios.post(`${API_BASE}/purchase/orders/${data.order._id}/status`, { status: 'ordered' }))
      showPopcard(andOrder ? `Order ${data.order.number} placed` : 'Draft saved', true, 2200)
      onSaved(data.order)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not save the order'), false, 3500)
    } finally {
      setSaving('')
    }
  }

  const vendor = vendors.find((v) => v._id === vendorId)

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className='mt-5 flex flex-col gap-4'>
      <AnimatePresence>
        {importOpen && projectId && <QuotationImport projectId={projectId} onImport={importItems} onClose={() => setImportOpen(false)} />}
      </AnimatePresence>

      <div className={`${card} px-4 py-4 flex flex-col gap-3`}>
        <div className='flex items-center justify-between'>
          <p className='font-bold'>{editing ? `Edit ${initial.number}` : 'New purchase order'}</p>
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
            renderOption={(p) => <p className='font-semibold text-base'>{p.projectName}</p>}
          />
        </div>
        <div>
          <div className='flex items-center justify-between mb-1'>
            <p className='text-xs font-bold opacity-60'>Vendor</p>
            <button type='button' onClick={onAddVendor} className='text-xs font-bold text-[#883bbc]'><i className='ri-add-line'></i> New vendor</button>
          </div>
          {vendors.length ? (
            <AnimatedDropdown
              label='Choose a vendor…'
              options={vendors}
              selected={vendor}
              onSelect={pickVendor}
              scrollable
              renderSelected={(v) => v.name}
              renderOption={(v) => (
                <>
                  <p className='font-semibold text-base'>{v.name}</p>
                  <p className='text-xs opacity-50 font-semibold mt-[2px]'>{categoryOf(v.category).label}{v.phone ? ` · ${v.phone}` : ''}</p>
                </>
              )}
            />
          ) : (
            <p className='text-sm font-semibold opacity-60'>No vendors yet — add one first.</p>
          )}
        </div>
        <div className='grid grid-cols-2 gap-2'>
          <div>
            <p className='text-xs font-bold opacity-60 mb-1'>Books as</p>
            <AnimatedDropdown
              compact
              ariaLabel='Cost category'
              label='Category'
              options={CATEGORIES}
              selected={categoryOf(category)}
              onSelect={(c) => setCategory(c.key)}
              renderSelected={(c) => c.label}
              renderOption={(c) => <span className='font-semibold'><i className={`${c.icon} mr-1`}></i>{c.label}</span>}
              buttonClassName={`${fieldBase} w-full text-left`}
            />
          </div>
          <label className='text-xs font-bold opacity-60'>Deliver by
            <input type='date' className={`${fieldCls} mt-1`} value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          </label>
        </div>
        <label className='text-xs font-bold opacity-60'>Delivery address (optional)
          <textarea rows={2} className={`${fieldCls} mt-1 resize-none`} placeholder='Site address, floor, landmark…' value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
        </label>
      </div>

      <div className={`${card} px-3 py-4`}>
        <div className='flex items-center justify-between px-1 mb-2 gap-2'>
          <p className='font-bold'>Items</p>
          <button type='button' onClick={() => (projectId ? setImportOpen(true) : showPopcard('Choose a project first', false, 2000))} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'>
            <i className='ri-file-list-3-line'></i> From quotation
          </button>
        </div>
        <datalist id='po-rooms'>{ROOMS.map((r) => <option key={r} value={r} />)}</datalist>
        <div className='flex flex-col gap-2'>
          {items.map((item, idx) => (
            <div key={item.key} className='rounded-xl border border-[#883bbc]/15 bg-white/70 px-2.5 py-2.5'>
              <div className='flex gap-2 items-center'>
                <span className='w-6 h-6 rounded-full bg-[#883bbc]/10 text-[#883bbc] text-[11px] font-bold flex items-center justify-center shrink-0'>{idx + 1}</span>
                <input list='po-rooms' className={`${fieldBase} flex-1 min-w-0`} placeholder='Room (optional)' aria-label='Room' value={item.room} onChange={(e) => update(item.key, { room: e.target.value })} />
                <button onClick={() => remove(item.key)} aria-label='Remove item' className='w-8 h-8 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center shrink-0'><i className='ri-delete-bin-line'></i></button>
              </div>
              <input className={`${fieldCls} mt-2`} placeholder='e.g. BWP plywood 18 mm' aria-label='Description' value={item.description} onChange={(e) => update(item.key, { description: e.target.value })} />
              <div className='grid grid-cols-[4.5rem_5.5rem_1fr] gap-2 mt-2'>
                <input type='number' min='0' step='any' inputMode='decimal' aria-label='Quantity' placeholder='Qty' className={`${fieldBase} min-w-0`} value={item.quantity} onChange={(e) => update(item.key, { quantity: e.target.value })} />
                <AnimatedDropdown compact ariaLabel='Unit' label='Unit' options={UNITS} selected={item.unit} onSelect={(unit) => update(item.key, { unit })} buttonClassName={`${fieldBase} px-2`} />
                <input type='number' min='0' step='any' inputMode='decimal' aria-label='Cost rate' placeholder='Cost rate ₹' className={`${fieldBase} min-w-0 ${item.rate === '' ? 'border-amber-400' : ''}`} value={item.rate} onChange={(e) => update(item.key, { rate: e.target.value })} />
              </div>
              <p className='text-right text-xs font-bold text-[#883bbc] mt-1.5'>{inr((Number(item.quantity) || 0) * (Number(item.rate) || 0))}</p>
            </div>
          ))}
        </div>
        <button onClick={() => setItems((l) => [...l, newItem(l[l.length - 1]?.room || '')])} className='w-full mt-3 py-2 rounded-xl border-2 border-dashed border-[#883bbc]/40 text-[#883bbc] text-sm font-bold'><i className='ri-add-line'></i> Add item</button>
      </div>

      <div className={`${card} px-4 py-4 flex flex-col gap-3`}>
        <label className='text-xs font-bold opacity-60'>GST %
          <input type='number' min='0' max='100' inputMode='decimal' className={`${fieldCls} mt-1`} value={taxPercent} onChange={(e) => setTaxPercent(e.target.value)} />
        </label>
        <div className='flex flex-col gap-1 text-sm font-semibold'>
          <div className='flex justify-between opacity-70'><span>Subtotal</span><span>{inr(subtotal)}</span></div>
          {Number(taxPercent) > 0 && <div className='flex justify-between opacity-70'><span>GST @ {taxPercent}%</span><span>{inr(tax)}</span></div>}
          <div className='flex justify-between text-lg font-bold text-[#883bbc] pt-1 border-t border-black/5'><span>Total</span><span>{inr(subtotal + tax)}</span></div>
        </div>
        <label className='text-xs font-bold opacity-60'>Notes for the vendor (optional)
          <textarea rows={2} className={`${fieldCls} mt-1 resize-none`} placeholder='Brand, finish, delivery timing…' value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>

      <div className='flex gap-2'>
        <button onClick={() => save(false)} disabled={Boolean(saving)} className='flex-1 py-3 rounded-xl bg-white border border-[#883bbc]/30 text-[#883bbc] font-bold disabled:opacity-60'>
          {saving === 'save' ? <i className='ri-loader-4-line animate-spin'></i> : 'Save draft'}
        </button>
        <button onClick={() => save(true)} disabled={Boolean(saving)} className='flex-1 py-3 rounded-xl bg-[#883bbc] text-white font-bold disabled:opacity-60 flex items-center justify-center gap-2 shadow-lg shadow-[#883bbc]/30'>
          {saving === 'order' ? <i className='ri-loader-4-line animate-spin'></i> : <><i className='ri-truck-line'></i> Place order</>}
        </button>
      </div>
    </motion.div>
  )
}

// ── Lists ───────────────────────────────────────────────────────────────────

const OrderCard = ({ o, onPdf, onEdit, onStatus, onDelete }) => {
  const status = STATUS[o.status] || STATUS.draft
  const [confirm, setConfirm] = useState(null) // 'cancel' | 'delete'
  const late = o.status === 'ordered' && o.expectedDate && moment(o.expectedDate).isBefore(moment(), 'day')
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className='rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-sm px-4 py-3'>
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <p className='text-[11px] font-bold opacity-50'>{o.number} · {o.projectName}</p>
          <p className='font-bold truncate'>{o.vendor?.name}</p>
          <p className='text-xs font-semibold opacity-60'>
            {o.items.length} item{o.items.length === 1 ? '' : 's'} · {categoryOf(o.category).label}
            {o.expectedDate && o.status !== 'received' ? ` · by ${moment(o.expectedDate).format('D MMM')}` : ''}
            {o.receivedAt ? ` · received ${moment(o.receivedAt).format('D MMM')}` : ''}
          </p>
        </div>
        <div className='text-right shrink-0'>
          <p className='font-bold text-[#883bbc]'>{inr(o.total)}</p>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 mt-1 ${late ? 'bg-amber-100 text-amber-700' : status.cls}`}>
            <i className={late ? 'ri-time-line' : status.icon}></i>{late ? 'Late' : status.label}
          </span>
        </div>
      </div>
      <div className='flex flex-wrap gap-2 mt-3 items-center'>
        <button onClick={() => onPdf(o)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-file-pdf-2-line'></i> PDF</button>
        {o.status === 'draft' && <button onClick={() => onEdit(o)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-edit-line'></i> Edit</button>}
        {o.status === 'draft' && <button onClick={() => onStatus(o, 'ordered')} className='px-3 py-1.5 rounded-lg bg-[#883bbc] text-white text-xs font-bold flex items-center gap-1'><i className='ri-truck-line'></i> Place order</button>}
        {o.status === 'ordered' && <button onClick={() => onStatus(o, 'received')} className='px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold flex items-center gap-1'><i className='ri-checkbox-circle-line'></i> Mark received</button>}
        {o.status === 'received' && <button onClick={() => onStatus(o, 'ordered')} className='px-3 py-1.5 rounded-lg bg-white border border-[#883bbc]/30 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-arrow-go-back-line'></i> Undo received</button>}
        {!confirm && ['draft', 'ordered'].includes(o.status) && (
          <button onClick={() => setConfirm('cancel')} className='ml-auto px-2 py-1.5 rounded-lg text-red-500 text-xs font-bold'>Cancel order</button>
        )}
        {!confirm && o.status === 'cancelled' && (
          <button onClick={() => setConfirm('delete')} aria-label='Delete order' className='ml-auto px-2 py-1.5 rounded-lg text-red-500 text-xs font-bold'><i className='ri-delete-bin-line'></i></button>
        )}
        {confirm && (
          <span className='ml-auto flex items-center gap-2'>
            <span className='text-xs font-bold text-red-600'>{confirm === 'cancel' ? 'Cancel this order?' : 'Delete?'}</span>
            <button onClick={() => { setConfirm(null); confirm === 'cancel' ? onStatus(o, 'cancelled') : onDelete(o) }} className='px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold'>Yes</button>
            <button onClick={() => setConfirm(null)} className='px-2.5 py-1 rounded-lg border text-xs font-bold'>No</button>
          </span>
        )}
      </div>
    </motion.div>
  )
}

const VendorCard = ({ v, onEdit, onDelete }) => {
  const [confirm, setConfirm] = useState(false)
  const cat = categoryOf(v.category)
  return (
    <div className='rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-sm px-4 py-3'>
      <div className='flex items-start justify-between gap-3'>
        <div className='min-w-0'>
          <p className='font-bold truncate'>{v.name}</p>
          <p className='text-xs font-semibold opacity-60 truncate'><i className={`${cat.icon} mr-1`}></i>{cat.label}{v.contactPerson ? ` · ${v.contactPerson}` : ''}</p>
          {v.gstin && <p className='text-[11px] font-semibold opacity-50'>GSTIN {v.gstin}</p>}
        </div>
        <div className='text-right shrink-0'>
          <p className='text-sm font-bold'>{inr(v.orderValue)}</p>
          <p className='text-[11px] font-semibold opacity-60'>{v.orderCount} order{v.orderCount === 1 ? '' : 's'}</p>
        </div>
      </div>
      <div className='flex flex-wrap gap-2 mt-3 items-center'>
        {v.phone && <a href={`tel:${v.phone}`} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-phone-line'></i> Call</a>}
        <button onClick={() => onEdit(v)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'><i className='ri-edit-line'></i> Edit</button>
        {!confirm && <button onClick={() => setConfirm(true)} aria-label='Delete vendor' className='ml-auto px-2 py-1.5 rounded-lg text-red-500 text-xs font-bold'><i className='ri-delete-bin-line'></i></button>}
        {confirm && (
          <span className='ml-auto flex items-center gap-2'>
            <span className='text-xs font-bold text-red-600'>Delete vendor?</span>
            <button onClick={() => onDelete(v)} className='px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold'>Yes</button>
            <button onClick={() => setConfirm(false)} className='px-2.5 py-1 rounded-lg border text-xs font-bold'>No</button>
          </span>
        )}
      </div>
    </div>
  )
}

const ORDER_FILTERS = [
  { key: 'open', label: 'Open' },
  { key: 'draft', label: 'Drafts' },
  { key: 'ordered', label: 'Ordered' },
  { key: 'received', label: 'Received' },
  { key: 'all', label: 'All' },
]

const AdminPurchases = () => {
  const location = useLocation()
  const { showPopcard } = usePopcard()
  const [tab, setTab] = useState('orders')
  const [orders, setOrders] = useState([])
  const [vendors, setVendors] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [editor, setEditor] = useState(location.state?.newOrderFor ? {} : null) // null | {} | order
  const [vendorForm, setVendorForm] = useState(null) // null | {} | vendor
  const [returnToEditor, setReturnToEditor] = useState(false)
  const [filter, setFilter] = useState('open')
  const [projectFilter, setProjectFilter] = useState(location.state?.projectId || '')
  const [doc, setDoc] = useState(null)

  const load = async () => {
    try {
      const [o, v, p] = await Promise.all([
        axios.get(`${API_BASE}/purchase/orders`),
        axios.get(`${API_BASE}/purchase/vendors`),
        axios.get(`${API_BASE}/project/all`),
      ])
      setOrders(o.data.orders || [])
      setVendors(v.data.vendors || [])
      setProjects((p.data.projects || []).filter((x) => x.status !== 'cancelled'))
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not load purchases'), false, 3000)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = async (o, status) => {
    try {
      const { data } = await axios.post(`${API_BASE}/purchase/orders/${o._id}/status`, { status })
      setOrders((list) => list.map((x) => (x._id === o._id ? data.order : x)))
      const msg = { ordered: o.status === 'received' ? 'Cost taken off the budget' : 'Order placed', received: 'Received — cost added to the budget', cancelled: 'Order cancelled' }[status]
      showPopcard(msg, true, 2200)
      load()
    } catch (err) {
      showPopcard(errorMessage(err), false, 3500)
    }
  }
  const removeOrder = async (o) => {
    try {
      await axios.delete(`${API_BASE}/purchase/orders/${o._id}`)
      setOrders((list) => list.filter((x) => x._id !== o._id))
    } catch (err) {
      showPopcard(errorMessage(err), false, 3500)
    }
  }
  const removeVendor = async (v) => {
    try {
      await axios.delete(`${API_BASE}/purchase/vendors/${v._id}`)
      setVendors((list) => list.filter((x) => x._id !== v._id))
      showPopcard('Vendor deleted (its orders keep their details)', true, 2500)
    } catch (err) {
      showPopcard(errorMessage(err), false, 3500)
    }
  }

  const visible = orders
    .filter((o) => (filter === 'all' ? true : filter === 'open' ? ['draft', 'ordered'].includes(o.status) : o.status === filter))
    .filter((o) => !projectFilter || o.projectId === projectFilter)

  const summary = useMemo(() => {
    const open = orders.filter((o) => o.status === 'ordered')
    return { openCount: open.length, openValue: open.reduce((s, o) => s + o.total, 0), late: open.filter((o) => o.expectedDate && moment(o.expectedDate).isBefore(moment(), 'day')).length }
  }, [orders])

  const showingForm = editor || vendorForm

  return (
    <PageShell
      title='Pur'
      titleWhite='chases'
      subtitle='Order from vendors and track what has arrived on site'
      actions={!showingForm && (
        <button onClick={() => (tab === 'orders' ? setEditor({}) : setVendorForm({}))} className='shrink-0 mb-[4%] px-3 py-2 rounded-xl bg-[#883bbc] text-white text-sm font-bold flex items-center gap-1 shadow-lg shadow-[#883bbc]/30'>
          <i className='ri-add-line'></i> {tab === 'orders' ? 'Order' : 'Vendor'}
        </button>
      )}
    >
      <AnimatePresence>
        {doc && <DocumentViewer key={doc.url} url={doc.url} title={doc.title} filename={doc.filename} onClose={() => setDoc(null)} />}
      </AnimatePresence>

      {vendorForm ? (
        <VendorForm
          key={vendorForm._id || 'new'}
          initial={vendorForm._id ? vendorForm : null}
          onCancel={() => { setVendorForm(null); setReturnToEditor(false) }}
          onSaved={(v) => {
            setVendors((list) => [...list.filter((x) => x._id !== v._id), { orderCount: 0, orderValue: 0, ...v }].sort((a, b) => a.name.localeCompare(b.name)))
            setVendorForm(null)
            if (returnToEditor) setReturnToEditor(false)
          }}
        />
      ) : null}

      {editor && (
        <div className={vendorForm ? 'hidden' : ''}>
          <OrderEditor
            key={editor._id || 'new'}
            projects={projects}
            vendors={vendors}
            initial={editor._id ? editor : null}
            presetProjectId={location.state?.newOrderFor}
            onCancel={() => setEditor(null)}
            onAddVendor={() => { setReturnToEditor(true); setVendorForm({}) }}
            onSaved={() => { setEditor(null); load() }}
          />
        </div>
      )}

      {!showingForm && (
        <>
          <div className='mt-5 grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/50 border border-white'>
            {[['orders', 'Orders'], ['vendors', 'Vendors']].map(([key, label]) => (
              <button key={key} onClick={() => setTab(key)} className={`py-2 rounded-lg text-sm font-bold ${tab === key ? 'bg-[#883bbc] text-white' : 'text-[#883bbc]'}`}>{label}</button>
            ))}
          </div>

          {loading && <div className='flex justify-center py-20'><i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i></div>}

          {!loading && tab === 'orders' && (
            <>
              {summary.openCount > 0 && (
                <div className='mt-4 grid grid-cols-2 gap-3'>
                  <div className='rounded-xl bg-white/60 border border-white px-3 py-2'>
                    <p className='text-xl font-bold'>{inr(summary.openValue)}</p>
                    <p className='text-[11px] font-bold uppercase opacity-60'>On order ({summary.openCount})</p>
                  </div>
                  <div className={`rounded-xl border px-3 py-2 ${summary.late ? 'bg-amber-50/80 border-amber-100' : 'bg-white/60 border-white'}`}>
                    <p className={`text-xl font-bold ${summary.late ? 'text-amber-700' : ''}`}>{summary.late}</p>
                    <p className='text-[11px] font-bold uppercase opacity-60'>Past delivery date</p>
                  </div>
                </div>
              )}
              <div className='mt-4 flex gap-2 overflow-x-auto pb-1'>
                {ORDER_FILTERS.map((f) => (
                  <button key={f.key} onClick={() => setFilter(f.key)} className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 border ${filter === f.key ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/60 border-white text-[#883bbc]'}`}>{f.label}</button>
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
              {visible.length === 0 && (
                <div className='mt-6 px-4 py-8 rounded-2xl bg-white/60 backdrop-blur-md border border-white text-center'>
                  <i className='ri-shopping-cart-2-line text-4xl text-[#883bbc]'></i>
                  <p className='font-bold mt-2'>{orders.length ? 'Nothing here' : 'No purchase orders yet'}</p>
                  <p className='text-sm font-semibold opacity-60 mt-1'>
                    {orders.length ? 'Try another filter.' : 'Raise one from the accepted quotation, send the PDF to the vendor, and mark it received when it arrives.'}
                  </p>
                  {!orders.length && <button onClick={() => setEditor({})} className='mt-4 px-4 py-2 rounded-xl bg-[#883bbc] text-white text-sm font-bold'>Create a purchase order</button>}
                </div>
              )}
              <div className='mt-4 flex flex-col gap-3'>
                {visible.map((o) => (
                  <OrderCard
                    key={o._id}
                    o={o}
                    onPdf={(x) => setDoc({ url: `${API_BASE}/purchase/orders/${x._id}/document`, title: `Purchase order ${x.number}`, filename: `Purchase-Order-${x.number}.pdf` })}
                    onEdit={setEditor}
                    onStatus={setStatus}
                    onDelete={removeOrder}
                  />
                ))}
              </div>
            </>
          )}

          {!loading && tab === 'vendors' && (
            <>
              {vendors.length === 0 && (
                <div className='mt-6 px-4 py-8 rounded-2xl bg-white/60 backdrop-blur-md border border-white text-center'>
                  <i className='ri-store-2-line text-4xl text-[#883bbc]'></i>
                  <p className='font-bold mt-2'>No vendors yet</p>
                  <p className='text-sm font-semibold opacity-60 mt-1'>Add your suppliers and contractors once; every order fills in their details.</p>
                  <button onClick={() => setVendorForm({})} className='mt-4 px-4 py-2 rounded-xl bg-[#883bbc] text-white text-sm font-bold'>Add a vendor</button>
                </div>
              )}
              <div className='mt-4 flex flex-col gap-3'>
                {vendors.map((v) => <VendorCard key={v._id} v={v} onEdit={setVendorForm} onDelete={removeVendor} />)}
              </div>
            </>
          )}
        </>
      )}
    </PageShell>
  )
}

export default AdminPurchases
