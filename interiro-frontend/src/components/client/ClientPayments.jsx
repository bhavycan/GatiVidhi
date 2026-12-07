import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useNavigate } from 'react-router-dom'
import moment from 'moment'
import axios from 'axios'
import Butterfly from '../../templates/Butterfly'
import Navbar from '../../templates/Navbar'
import { API_BASE } from '../../config.js'
import { BRAND } from '../../brand.js'
import DocumentViewer from '../common/DocumentViewer.jsx'

const inr = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN')}`

// Human friendly status for one installment.
const describe = (ins) => {
  if (ins.status === 'paid') {
    return {
      label: ins.paidAt ? `Paid on ${moment(ins.paidAt).format('D MMM YYYY')}` : 'Paid',
      cls: 'bg-emerald-100 text-emerald-700',
      icon: 'ri-checkbox-circle-fill',
    }
  }
  const days = moment(ins.dueDate).startOf('day').diff(moment().startOf('day'), 'days')
  if (days < 0) return { label: `Overdue by ${-days} day${days === -1 ? '' : 's'}`, cls: 'bg-red-100 text-red-600', icon: 'ri-error-warning-fill' }
  if (days === 0) return { label: 'Due today', cls: 'bg-amber-100 text-amber-700', icon: 'ri-time-fill' }
  return { label: `Due in ${days} day${days === 1 ? '' : 's'}`, cls: 'bg-[#883bbc]/10 text-[#883bbc]', icon: 'ri-calendar-event-line' }
}

const ClientPayments = () => {
  const parent = useRef(null)
  const navigate = useNavigate()
  const [isopen, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [plan, setPlan] = useState(null)
  const [projectName, setProjectName] = useState('')
  const [failed, setFailed] = useState(false)
  const [doc, setDoc] = useState(null)

  useEffect(() => {
    axios.get(`${API_BASE}/payment/my`)
      .then(({ data }) => {
        setPlan(data?.plan || null)
        setProjectName(data?.projectName || '')
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }, [])

  const installments = plan?.installments || []
  const pct = plan?.totalAmount > 0 ? Math.min(100, Math.round((plan.paidAmount / plan.totalAmount) * 100)) : 0
  const nextDue = installments.find((i) => i.status !== 'paid')
  const nextOverdue = Boolean(nextDue) && moment(nextDue.dueDate).isBefore(moment(), 'day')

  return (
    <div className='w-screen h-screen relative overflow-hidden'>
      <nav className='z-10 fixed mt-[10%] right-4 md:top-6 md:right-8'>
        <motion.div
          onClick={() => setOpen(!isopen)}
          role='button'
          aria-label='Open menu'
          className='menuicon w-10 h-10 md:w-12 md:h-12 items-center justify-center flex cursor-pointer'
        >
          <i className='ri-menu-fill text-3xl text-white opacity-90'></i>
        </motion.div>
      </nav>

      <AnimatePresence mode='wait'>
        {isopen && <Navbar value={{ isopen, setOpen }} />}
      </AnimatePresence>

      <AnimatePresence>
        {doc && <DocumentViewer key={doc.url} url={doc.url} title={doc.title} filename={doc.filename} onClose={() => setDoc(null)} />}
      </AnimatePresence>

      <section className='overflow-hidden -z-10'>
        <figure className='w-screen h-full absolute'>
          <img className='w-full h-full object-cover' src='/images/background.png' alt='' />
        </figure>
        <Butterfly parent={parent} x={8} y={9} />
      </section>

      <main ref={parent} className='w-full h-full px-[8%] pt-[4%] relative overflow-y-auto overflow-x-hidden'>
        <div className='max-w-3xl w-full mx-auto pb-16'>
          <header>
            <div className='title w-full text-4xl md:text-5xl font-semibold tracking-tight mt-[6%] flex'>
              <h1>Pay</h1>
              <h1 className='text-white'>ments</h1>
            </div>
            <div className='subtitle w-full mt-[2%] font-semibold text-md opacity-70 leading-5 pl-[1%]'>
              <h4 className='w-[70%] border-b-2 pb-[6%] border-white'>
                {projectName ? `Payment schedule for ${projectName}` : 'Your project payment schedule'}
              </h4>
            </div>
          </header>

          {loading && (
            <div className='flex items-center justify-center py-20'>
              <i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i>
            </div>
          )}

          {!loading && (failed || !plan) && (
            <div className='mt-[8%] px-4 py-8 rounded-2xl bg-white/60 backdrop-blur-md border border-white text-center'>
              <i className='ri-money-rupee-circle-line text-4xl text-[#883bbc]'></i>
              <p className='font-bold mt-2'>{failed ? 'Could not load your payments' : 'No payment schedule yet'}</p>
              <p className='text-sm font-semibold opacity-60 mt-1'>
                {failed
                  ? 'Please check your connection and try again.'
                  : `${BRAND.companyName} will share your installment plan here once it is ready.`}
              </p>
            </div>
          )}

          {!loading && plan && (
            <>
              {/* Summary */}
              <section className='mt-[6%] rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10 overflow-hidden'>
                <div className='h-1 w-full bg-gradient-to-r from-[#883bbc] via-[#c084fc] to-[#F7D6F3]' />
                <div className='px-5 py-5'>
                  <p className='text-xs font-bold uppercase tracking-wider text-[#883bbc]/70'>Project value</p>
                  <p className='text-3xl font-bold'>{inr(plan.totalAmount)}</p>

                  <div className='w-full h-3 rounded-full bg-[#883bbc]/10 overflow-hidden mt-4'>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.9, ease: 'easeOut' }}
                      className='h-full rounded-full bg-gradient-to-r from-[#883bbc] to-[#c084fc]'
                    />
                  </div>
                  <p className='text-xs font-semibold opacity-60 mt-1.5'>{pct}% paid</p>

                  <div className='grid grid-cols-2 gap-3 mt-4'>
                    <div className='rounded-xl bg-emerald-50 border border-emerald-100 px-3 py-2'>
                      <p className='text-[11px] font-bold uppercase text-emerald-700/70'>Paid</p>
                      <p className='font-bold text-emerald-700'>{inr(plan.paidAmount)}</p>
                    </div>
                    <div className='rounded-xl bg-[#883bbc]/5 border border-[#883bbc]/15 px-3 py-2'>
                      <p className='text-[11px] font-bold uppercase text-[#883bbc]/70'>Balance</p>
                      <p className='font-bold text-[#883bbc]'>{inr(plan.balance)}</p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Next payment */}
              {nextDue ? (
                <section className={`mt-5 rounded-2xl text-white px-5 py-4 shadow-lg ${nextOverdue
                  ? 'bg-gradient-to-br from-rose-500 to-red-600 shadow-red-500/30'
                  : 'bg-gradient-to-br from-[#883bbc] to-[#a855f7] shadow-[#883bbc]/30'}`}>
                  <p className='text-xs font-bold uppercase tracking-wider opacity-80'>{nextOverdue ? 'Payment overdue' : 'Next payment'}</p>
                  <div className='flex items-end justify-between gap-3 mt-1'>
                    <p className='text-2xl font-bold'>{inr(nextDue.amount)}</p>
                    <p className='text-sm font-semibold opacity-90'>{moment(nextDue.dueDate).format('D MMM YYYY')}</p>
                  </div>
                  <p className='text-xs font-semibold opacity-80 mt-1'>{describe(nextDue).label}</p>
                </section>
              ) : (
                <section className='mt-5 rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-4 flex items-center gap-3'>
                  <i className='ri-checkbox-circle-fill text-3xl text-emerald-500'></i>
                  <div>
                    <p className='font-bold text-emerald-700'>All payments complete</p>
                    <p className='text-xs font-semibold text-emerald-700/70'>Thank you! Every installment has been received.</p>
                  </div>
                </section>
              )}

              {/* Installments */}
              <section className='mt-8'>
                <h2 className='text-lg font-bold mb-3'>Installments</h2>
                <div className='flex flex-col gap-3'>
                  {installments.map((ins, i) => {
                    const status = describe(ins)
                    return (
                      <motion.div
                        key={ins._id || i}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: i * 0.05 }}
                        className='rounded-xl bg-white/60 backdrop-blur-md border border-white px-4 py-3 shadow-sm'
                      >
                        <div className='flex items-center justify-between gap-3'>
                          <div className='flex items-center gap-3 min-w-0'>
                            <div className='w-9 h-9 rounded-full bg-[#883bbc] text-white text-sm font-bold flex items-center justify-center shrink-0'>
                              {i + 1}
                            </div>
                            <div className='min-w-0'>
                              <p className='font-bold'>{inr(ins.amount)}</p>
                              <p className='text-xs font-semibold opacity-60'>Due {moment(ins.dueDate).format('D MMM YYYY')}</p>
                            </div>
                          </div>
                          <span className={`text-[11px] font-bold px-2 py-1 rounded-full flex items-center gap-1 shrink-0 ${status.cls}`}>
                            <i className={status.icon}></i>{status.label}
                          </span>
                        </div>
                        {ins.notes && <p className='text-xs font-semibold opacity-60 mt-2 pl-12'>{ins.notes}</p>}
                        <div className='pl-12 mt-2'>
                          <button
                            onClick={() => setDoc({
                              url: `${API_BASE}/payment/my/document/${ins._id}`,
                              title: `${ins.status === 'paid' ? 'Receipt' : 'Invoice'} · installment ${i + 1}`,
                              filename: `${ins.status === 'paid' ? 'Receipt' : 'Invoice'}-${i + 1}.pdf`,
                            })}
                            className='text-xs font-bold text-[#883bbc] flex items-center gap-1'
                          >
                            <i className={ins.status === 'paid' ? 'ri-receipt-line' : 'ri-file-text-line'}></i>
                            {ins.status === 'paid' ? 'View receipt' : 'View invoice'}
                          </button>
                        </div>
                      </motion.div>
                    )
                  })}
                </div>
              </section>

              <button
                onClick={() => navigate('/user/support')}
                className='w-full mt-8 py-3 rounded-xl bg-white/70 border border-[#883bbc]/30 font-semibold text-[#883bbc] flex items-center justify-center gap-2'
              >
                <i className='ri-chat-3-line'></i> Questions about a payment? Chat with us
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

export default ClientPayments
