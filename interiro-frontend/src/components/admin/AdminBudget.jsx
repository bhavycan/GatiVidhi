import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import moment from 'moment'
import axios from 'axios'
import PageShell from '../common/PageShell.jsx'
import AnimatedDropdown from '../common/AnimatedDropdown.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { usePopcard } from '../../context/PopCardContext.jsx'
import { inr, inrShort, CATEGORIES, categoryOf, ROOMS, card, fieldBase, fieldCls } from '../../lib/finance.js'

// Budget vs actual (owners and managers). Figures come from the server (budget.controller.js):
// revenue is the accepted quotations' value before GST; spent includes received purchase orders;
// committed is orders placed with vendors but not received yet.

const FLAG = {
  'over-budget': { label: 'Over budget', cls: 'bg-red-100 text-red-700', icon: 'ri-error-warning-line' },
  loss: { label: 'Heading for a loss', cls: 'bg-red-100 text-red-700', icon: 'ri-arrow-down-line' },
  'no-contract': { label: 'No accepted quotation', cls: 'bg-amber-100 text-amber-700', icon: 'ri-file-warning-line' },
}

const STATUS_CLS = {
  ongoing: 'bg-[#883bbc]/10 text-[#883bbc]',
  completed: 'bg-emerald-100 text-emerald-700',
  'on-hold': 'bg-amber-100 text-amber-700',
  cancelled: 'bg-gray-100 text-gray-500',
}

// Spent (solid) + committed (light) against the cost budget, or against revenue when no budget is set.
const CostBar = ({ spent, committed, limit, label }) => {
  const total = spent + committed
  const max = Math.max(limit || 0, total, 1)
  const over = limit > 0 && total > limit
  return (
    <div>
      <div className='h-2.5 rounded-full bg-black/5 overflow-hidden flex' role='img' aria-label={`${inr(total)} of ${inr(limit)} ${label}`}>
        <div className={over ? 'bg-red-500' : 'bg-[#883bbc]'} style={{ width: `${(spent / max) * 100}%` }} />
        <div className={over ? 'bg-red-300' : 'bg-[#883bbc]/35'} style={{ width: `${(committed / max) * 100}%` }} />
      </div>
      <div className='flex justify-between text-[11px] font-semibold opacity-60 mt-1'>
        <span>{inr(total)} {committed > 0 ? `(${inrShort(committed)} on order)` : ''}</span>
        <span>{limit > 0 ? `${label} ${inr(limit)}` : 'No budget set'}</span>
      </div>
    </div>
  )
}

const Figure = ({ label, value, tone = '', hint }) => (
  <div className='rounded-xl bg-white/60 border border-white px-3 py-2 min-w-0'>
    <p className={`text-lg font-bold truncate ${tone}`}>{value}</p>
    <p className='text-[11px] font-bold uppercase opacity-60 leading-tight'>{label}</p>
    {hint && <p className='text-[10px] font-semibold opacity-50 leading-tight mt-0.5'>{hint}</p>}
  </div>
)

const ProjectCard = ({ p, onOpen }) => (
  <motion.button
    layout
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    onClick={() => onOpen(p)}
    className='w-full text-left rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-sm px-4 py-3 active:scale-[0.99] transition-transform'
  >
    <div className='flex items-start justify-between gap-3'>
      <div className='min-w-0'>
        <p className='font-bold truncate'>{p.projectName}</p>
        <div className='flex flex-wrap gap-1 mt-1'>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full capitalize ${STATUS_CLS[p.status] || STATUS_CLS.ongoing}`}>{p.status}</span>
          {p.flags.map((f) => FLAG[f] && (
            <span key={f} className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${FLAG[f].cls}`}><i className={FLAG[f].icon}></i>{FLAG[f].label}</span>
          ))}
        </div>
      </div>
      <div className='text-right shrink-0'>
        <p className={`font-bold ${p.projectedProfit < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{inr(p.projectedProfit)}</p>
        <p className='text-[11px] font-semibold opacity-60'>{p.margin === null ? 'profit' : `${p.margin}% margin`}</p>
      </div>
    </div>
    <div className='grid grid-cols-3 gap-2 mt-3 text-xs font-semibold'>
      <div><p className='opacity-50'>Revenue</p><p className='font-bold'>{inrShort(p.revenue)}</p></div>
      <div><p className='opacity-50'>Cost</p><p className='font-bold'>{inrShort(p.spent + p.committed)}</p></div>
      <div><p className='opacity-50'>Collected</p><p className='font-bold'>{inrShort(p.collected)}</p></div>
    </div>
    <div className='mt-2'>
      <CostBar spent={p.spent} committed={p.committed} limit={p.costBudget} label='budget' />
    </div>
  </motion.button>
)

const SpendingForm = ({ projectId, rooms, onAdded }) => {
  const { showPopcard } = usePopcard()
  const [form, setForm] = useState({ name: '', amount: '', date: moment().format('YYYY-MM-DD'), category: 'material', room: '' })
  const [saving, setSaving] = useState(false)
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))

  const submit = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !(Number(form.amount) > 0)) return showPopcard('Add what it was for and an amount', false, 2500)
    setSaving(true)
    try {
      const { data } = await axios.post(`${API_BASE}/payment/spending`, { ...form, amount: Number(form.amount), projectId })
      onAdded(data.spending)
      setForm((f) => ({ ...f, name: '', amount: '' }))
      showPopcard('Cost added', true, 1800)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not add the cost'), false, 3000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className='flex flex-col gap-2'>
      <input className={fieldCls} placeholder='What was it? e.g. Electrician — wiring' value={form.name} onChange={(e) => set({ name: e.target.value })} />
      <div className='grid grid-cols-2 gap-2'>
        <input type='number' min='0' step='any' inputMode='decimal' className={`${fieldBase} min-w-0`} placeholder='Amount ₹' value={form.amount} onChange={(e) => set({ amount: e.target.value })} />
        <input type='date' className={`${fieldBase} min-w-0`} value={form.date} onChange={(e) => set({ date: e.target.value })} aria-label='Date' />
      </div>
      <div className='grid grid-cols-2 gap-2'>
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
        <input list='budget-rooms' className={`${fieldBase} min-w-0`} placeholder='Room (optional)' value={form.room} onChange={(e) => set({ room: e.target.value })} aria-label='Room' />
        <datalist id='budget-rooms'>{rooms.map((r) => <option key={r} value={r} />)}</datalist>
      </div>
      <button type='submit' disabled={saving} className='py-2.5 rounded-xl bg-[#883bbc] text-white text-sm font-bold disabled:opacity-60 flex items-center justify-center gap-2'>
        {saving ? <i className='ri-loader-4-line animate-spin'></i> : <><i className='ri-add-line'></i> Add cost</>}
      </button>
    </form>
  )
}

const ProjectDetail = ({ projectId, onBack, onChanged }) => {
  const navigate = useNavigate()
  const { showPopcard } = usePopcard()
  const [data, setData] = useState(null)
  const [budgetInput, setBudgetInput] = useState('')
  const [savingBudget, setSavingBudget] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [deleting, setDeleting] = useState(null)

  const load = async () => {
    try {
      const { data: d } = await axios.get(`${API_BASE}/budget/project/${projectId}`)
      setData(d)
      setBudgetInput(d.summary.costBudget ?? '')
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not load the project budget'), false, 3000)
    }
  }
  useEffect(() => {
    load()
  }, [projectId]) // eslint-disable-line react-hooks/exhaustive-deps

  const saveBudget = async () => {
    setSavingBudget(true)
    try {
      await axios.put(`${API_BASE}/budget/project/${projectId}`, { costBudget: budgetInput === '' ? null : Number(budgetInput) })
      showPopcard('Cost budget saved', true, 1800)
      await load()
      onChanged()
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not save the budget'), false, 3000)
    } finally {
      setSavingBudget(false)
    }
  }

  const removeSpending = async (s) => {
    setDeleting(s._id)
    try {
      await axios.delete(`${API_BASE}/payment/spending/${s._id}`)
      await load()
      onChanged()
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not delete'), false, 4000)
    } finally {
      setDeleting(null)
    }
  }

  const rooms = useMemo(() => {
    const set = new Set((data?.byRoom || []).map((r) => r.room))
    ROOMS.forEach((r) => set.add(r))
    return [...set]
  }, [data])

  if (!data) return <div className='flex justify-center py-20'><i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i></div>

  const s = data.summary
  const maxCategory = Math.max(1, ...data.byCategory.map((c) => c.spent + c.committed))
  const spendings = showAll ? data.spendings : data.spendings.slice(0, 8)

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className='mt-5 flex flex-col gap-4'>
      <div className='flex items-center justify-between'>
        <button onClick={onBack} className='px-3 py-1.5 rounded-full bg-white/85 text-sm font-bold text-[#883bbc] flex items-center gap-1 shadow-sm'><i className='ri-arrow-left-line'></i> All projects</button>
        <button onClick={() => navigate('/admin/purchases', { state: { newOrderFor: projectId } })} className='px-3 py-1.5 rounded-full bg-white/85 text-[#883bbc] text-xs font-bold flex items-center gap-1 shadow-sm'>
          <i className='ri-shopping-cart-2-line'></i> New purchase order
        </button>
      </div>

      <div className={`${card} px-4 py-4`}>
        <p className='text-xl font-bold'>{s.projectName}</p>
        <div className='flex flex-wrap gap-1 mt-1'>
          {s.flags.map((f) => FLAG[f] && (
            <span key={f} className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${FLAG[f].cls}`}><i className={FLAG[f].icon}></i>{FLAG[f].label}</span>
          ))}
        </div>
        <div className='grid grid-cols-2 gap-2 mt-3'>
          <Figure label='Contract value' value={inr(s.contractValue)} hint={s.revenueSource === 'payment-plan' ? 'from the payment plan' : s.revenueSource === 'quotation' ? 'accepted quotations, incl. GST' : 'no quotation accepted yet'} />
          <Figure label='Revenue (before GST)' value={inr(s.revenue)} />
          <Figure label='Collected' value={inr(s.collected)} tone='text-emerald-700' hint={s.outstanding > 0 ? `${inr(s.outstanding)} still to collect` : undefined} />
          <Figure label='Spent' value={inr(s.spent)} hint={s.committed > 0 ? `+ ${inr(s.committed)} on order` : undefined} />
        </div>
        <div className={`mt-3 rounded-xl px-3 py-3 ${s.projectedProfit < 0 ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
          <div className='flex justify-between items-baseline'>
            <p className='text-xs font-bold uppercase opacity-70'>{s.committed > 0 ? 'Projected profit' : 'Profit so far'}</p>
            <p className='text-xl font-bold'>{inr(s.projectedProfit)}</p>
          </div>
          <p className='text-xs font-semibold opacity-70'>
            Revenue − spent{s.committed > 0 ? ' − on order' : ''}{s.margin !== null ? ` · ${s.margin}% margin` : ''}
          </p>
        </div>
      </div>

      <div className={`${card} px-4 py-4 flex flex-col gap-3`}>
        <div>
          <p className='font-bold'>Cost budget</p>
          <p className='text-xs font-semibold opacity-60'>What you plan to spend on this project. Only your team sees it.</p>
        </div>
        <div className='flex gap-2'>
          <input type='number' min='0' inputMode='decimal' className={`${fieldBase} flex-1 min-w-0`} placeholder='e.g. 450000' value={budgetInput} onChange={(e) => setBudgetInput(e.target.value)} aria-label='Cost budget' />
          <button onClick={saveBudget} disabled={savingBudget} className='px-4 rounded-lg bg-[#883bbc] text-white text-sm font-bold disabled:opacity-60'>
            {savingBudget ? <i className='ri-loader-4-line animate-spin'></i> : 'Save'}
          </button>
        </div>
        <CostBar spent={s.spent} committed={s.committed} limit={s.costBudget} label='budget' />
      </div>

      {data.byCategory.length > 0 && (
        <div className={`${card} px-4 py-4`}>
          <p className='font-bold mb-2'>Where the money went</p>
          <div className='flex flex-col gap-2'>
            {data.byCategory.map((c) => {
              const cat = categoryOf(c.category)
              return (
                <div key={c.category}>
                  <div className='flex justify-between text-sm font-semibold'>
                    <span><i className={`${cat.icon} text-[#883bbc] mr-1`}></i>{cat.label}</span>
                    <span>{inr(c.spent)}{c.committed > 0 && <span className='opacity-50 text-xs'> + {inrShort(c.committed)} on order</span>}</span>
                  </div>
                  <div className='h-2 rounded-full bg-black/5 overflow-hidden flex mt-1'>
                    <div className='bg-[#883bbc]' style={{ width: `${(c.spent / maxCategory) * 100}%` }} />
                    <div className='bg-[#883bbc]/35' style={{ width: `${(c.committed / maxCategory) * 100}%` }} />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {data.byRoom.length > 0 && (
        <div className={`${card} px-4 py-4`}>
          <p className='font-bold'>Room by room</p>
          <p className='text-xs font-semibold opacity-60 mb-2'>Quoted (before discount and GST) against what you spent there.</p>
          <div className='flex flex-col divide-y divide-black/5'>
            <div className='grid grid-cols-[1fr_auto_auto] gap-3 text-[11px] font-bold uppercase opacity-50 pb-1'>
              <span>Room</span><span className='text-right w-20'>Quoted</span><span className='text-right w-20'>Spent</span>
            </div>
            {data.byRoom.map((r) => (
              <div key={r.room} className='grid grid-cols-[1fr_auto_auto] gap-3 text-sm font-semibold py-1.5'>
                <span className='truncate'>{r.room}</span>
                <span className='text-right w-20'>{inrShort(r.quoted)}</span>
                <span className={`text-right w-20 ${r.quoted > 0 && r.spent > r.quoted ? 'text-red-600 font-bold' : ''}`}>{inrShort(r.spent)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`${card} px-4 py-4 flex flex-col gap-3`}>
        <p className='font-bold'>Add a cost</p>
        <SpendingForm projectId={projectId} rooms={rooms} onAdded={() => { load(); onChanged() }} />
        {data.spendings.length > 0 && (
          <div className='flex flex-col gap-2 mt-1'>
            {spendings.map((x) => {
              const cat = categoryOf(x.category)
              return (
                <div key={x._id} className='flex items-center gap-3 rounded-xl bg-white/70 border border-[#883bbc]/10 px-3 py-2'>
                  <i className={`${cat.icon} text-[#883bbc] text-lg shrink-0`}></i>
                  <div className='min-w-0 flex-1'>
                    <p className='text-sm font-bold leading-snug break-words'>{x.name}</p>
                    <p className='text-[11px] font-semibold opacity-60'>
                      {moment(x.date).format('D MMM YYYY')} · {cat.label}{x.room ? ` · ${x.room}` : ''}{x.purchaseOrderId ? ' · from a purchase order' : ''}
                    </p>
                  </div>
                  <span className='text-sm font-bold shrink-0'>{inr(x.amount)}</span>
                  {!x.purchaseOrderId && (
                    <button onClick={() => removeSpending(x)} disabled={deleting === x._id} aria-label='Delete cost' className='w-7 h-7 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center shrink-0 disabled:opacity-40'>
                      {deleting === x._id ? <i className='ri-loader-4-line animate-spin text-xs'></i> : <i className='ri-delete-bin-line text-sm'></i>}
                    </button>
                  )}
                </div>
              )
            })}
            {data.spendings.length > 8 && (
              <button onClick={() => setShowAll((v) => !v)} className='text-xs font-bold text-[#883bbc] py-1'>
                {showAll ? 'Show fewer' : `Show all ${data.spendings.length}`}
              </button>
            )}
          </div>
        )}
      </div>

      {data.orders.length > 0 && (
        <div className={`${card} px-4 py-4`}>
          <div className='flex items-center justify-between mb-2'>
            <p className='font-bold'>Purchase orders</p>
            <button onClick={() => navigate('/admin/purchases', { state: { projectId } })} className='text-xs font-bold text-[#883bbc]'>Open Purchases <i className='ri-arrow-right-line'></i></button>
          </div>
          <div className='flex flex-col gap-1.5'>
            {data.orders.map((o) => (
              <div key={o._id} className='flex items-center justify-between gap-3 text-sm font-semibold'>
                <span className='min-w-0 truncate'><span className='opacity-50 text-xs'>{o.number}</span> {o.vendor?.name}</span>
                <span className='shrink-0 flex items-center gap-2'>
                  <span className='text-[10px] font-bold uppercase opacity-60'>{o.status}</span>
                  <span className='font-bold'>{inrShort(o.total)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  )
}

const FILTERS = [
  { key: 'active', label: 'Running' },
  { key: 'attention', label: 'Needs attention' },
  { key: 'all', label: 'All' },
]

const AdminBudget = () => {
  const { showPopcard } = usePopcard()
  const [overview, setOverview] = useState(null)
  const [openId, setOpenId] = useState(null)
  const [filter, setFilter] = useState('active')

  const load = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/budget/overview`)
      setOverview(data)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not load budgets'), false, 3000)
      setOverview({ projects: [], totals: {}, overhead: 0 })
    }
  }
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const visible = (overview?.projects || []).filter((p) => {
    if (filter === 'active') return p.status === 'ongoing' || p.status === 'on-hold'
    if (filter === 'attention') return p.flags.some((f) => f === 'over-budget' || f === 'loss')
    return true
  })
  const t = overview?.totals || {}

  return (
    <PageShell title='Bud' titleWhite='get' subtitle='Plan costs, see what each project really earns'>
      <AnimatePresence mode='wait'>
        {openId ? (
          <ProjectDetail key={openId} projectId={openId} onBack={() => setOpenId(null)} onChanged={load} />
        ) : (
          <motion.div key='list' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {!overview && <div className='flex justify-center py-20'><i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i></div>}

            {overview && (
              <>
                <div className='mt-5 grid grid-cols-2 gap-3'>
                  <Figure label='Contract value' value={inrShort(t.contractValue)} />
                  <Figure label='Collected' value={inrShort(t.collected)} tone='text-emerald-700' />
                  <Figure label='Cost (spent + on order)' value={inrShort((t.spent || 0) + (t.committed || 0))} />
                  <Figure label='Projected profit' value={inrShort(t.projectedProfit)} tone={t.projectedProfit < 0 ? 'text-red-600' : 'text-emerald-700'} />
                </div>
                {overview.overhead > 0 && (
                  <p className='text-xs font-semibold opacity-70 mt-2 px-1'>
                    <i className='ri-building-line'></i> Plus {inr(overview.overhead)} of general costs not tied to a project (rent, salaries…).
                  </p>
                )}

                <div className='mt-4 flex gap-2 overflow-x-auto pb-1'>
                  {FILTERS.map((f) => (
                    <button key={f.key} onClick={() => setFilter(f.key)} className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 border ${filter === f.key ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/60 border-white text-[#883bbc]'}`}>
                      {f.label}
                    </button>
                  ))}
                </div>

                {visible.length === 0 && (
                  <div className='mt-6 px-4 py-8 rounded-2xl bg-white/60 backdrop-blur-md border border-white text-center'>
                    <i className='ri-scales-3-line text-4xl text-[#883bbc]'></i>
                    <p className='font-bold mt-2'>{overview.projects.length ? 'Nothing here' : 'No projects yet'}</p>
                    <p className='text-sm font-semibold opacity-60 mt-1'>
                      {filter === 'attention' ? 'No project is over budget or heading for a loss.' : 'Projects appear here once they are created.'}
                    </p>
                  </div>
                )}

                <div className='mt-4 flex flex-col gap-3'>
                  {visible.map((p) => <ProjectCard key={p.projectId} p={p} onOpen={(x) => setOpenId(x.projectId)} />)}
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </PageShell>
  )
}

export default AdminBudget
