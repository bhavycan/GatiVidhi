import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import moment from 'moment'
import axios from 'axios'
import AnimatedDropdown from '../common/AnimatedDropdown.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { usePopcard } from '../../context/PopCardContext.jsx'

// Attendance on the Workers screen: days on site per worker for a month, a calendar per worker,
// and marking/removing a day by hand. Rows come from check-in, check-out and site photos
// (worker.controller.js → attendance).

const SOURCE = { 'check-in': 'Checked in', photos: 'Sent photos', team: 'Marked by team' }
const field = 'rounded-lg border border-[#883bbc]/25 bg-white/90 px-2.5 py-2 text-sm font-semibold outline-none focus:border-[#883bbc] min-w-0'

const hours = (r) => {
  if (!r.checkInAt || !r.checkOutAt) return null
  const h = (new Date(r.checkOutAt) - new Date(r.checkInAt)) / 36e5
  return h > 0 ? `${h.toFixed(1)} h` : null
}

const MonthCalendar = ({ month, records, onPick, picked }) => {
  const start = moment(`${month}-01`)
  const days = start.daysInMonth()
  const offset = (start.day() + 6) % 7 // Monday first
  const present = new Set(records.map((r) => r.day))
  const today = moment().format('YYYY-MM-DD')
  return (
    <div>
      <div className='grid grid-cols-7 gap-1 text-[10px] font-bold opacity-50 text-center mb-1'>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}
      </div>
      <div className='grid grid-cols-7 gap-1'>
        {Array.from({ length: offset }).map((_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: days }).map((_, i) => {
          const key = start.clone().date(i + 1).format('YYYY-MM-DD')
          const isPresent = present.has(key)
          const future = key > today
          return (
            <button
              key={key}
              type='button'
              disabled={future}
              onClick={() => onPick(key)}
              aria-label={`${moment(key).format('D MMMM')}${isPresent ? ', present' : ''}`}
              className={`aspect-square rounded-lg text-xs font-bold flex items-center justify-center border
                ${isPresent ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/70 border-white'}
                ${picked === key ? 'ring-2 ring-offset-1 ring-[#883bbc]' : ''}
                ${key === today && !isPresent ? 'border-[#883bbc]' : ''}
                ${future ? 'opacity-30' : ''}`}
            >
              {i + 1}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const WorkerAttendance = ({ workers, projects, canEdit }) => {
  const { showPopcard } = usePopcard()
  const [month, setMonth] = useState(moment().format('YYYY-MM'))
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [workerId, setWorkerId] = useState(null)
  const [pickedDay, setPickedDay] = useState(null)
  const [markProject, setMarkProject] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async (m = month) => {
    setLoading(true)
    try {
      const { data } = await axios.get(`${API_BASE}/worker/attendance/team?month=${m}`)
      setRecords(data.records || [])
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not load attendance'), false, 3000)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load(month)
    setPickedDay(null)
  }, [month]) // eslint-disable-line react-hooks/exhaustive-deps

  const perWorker = useMemo(() => {
    const map = new Map()
    records.forEach((r) => {
      const k = String(r.workerId)
      if (!map.has(k)) map.set(k, [])
      map.get(k).push(r)
    })
    return map
  }, [records])

  const worker = workers.find((w) => w._id === workerId)
  const mine = workerId ? perWorker.get(workerId) || [] : []
  const dayRows = pickedDay ? mine.filter((r) => r.day === pickedDay) : []
  const workerProjects = worker ? (worker.assignedProjectIds || []).filter(Boolean) : []
  const markable = workerProjects.length ? workerProjects : projects

  const shift = (n) => setMonth((m) => moment(`${m}-01`).add(n, 'month').format('YYYY-MM'))
  const isCurrentMonth = month === moment().format('YYYY-MM')

  const mark = async () => {
    const project = markProject || markable[0]
    if (!project) return showPopcard('Assign the worker to a project first', false, 2500)
    setBusy(true)
    try {
      await axios.post(`${API_BASE}/worker/attendance/team`, { workerId, projectId: project._id, day: pickedDay })
      showPopcard('Marked present', true, 1800)
      await load()
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not mark the day'), false, 3000)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (r) => {
    setBusy(true)
    try {
      await axios.delete(`${API_BASE}/worker/attendance/team/${r._id}`)
      await load()
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not remove'), false, 3000)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='border border-[#883bbc] rounded-lg px-3 py-4 backdrop-blur-sm bg-gradient-to-br from-[#F7D6F3]/30 to-transparent'>
      <div className='flex items-center justify-between mb-3'>
        <button type='button' onClick={() => shift(-1)} aria-label='Previous month' className='w-9 h-9 rounded-full bg-white/70 flex items-center justify-center text-[#883bbc]'><i className='ri-arrow-left-s-line text-xl'></i></button>
        <p className='font-bold'>{moment(`${month}-01`).format('MMMM YYYY')}</p>
        <button type='button' onClick={() => shift(1)} disabled={isCurrentMonth} aria-label='Next month' className='w-9 h-9 rounded-full bg-white/70 flex items-center justify-center text-[#883bbc] disabled:opacity-30'><i className='ri-arrow-right-s-line text-xl'></i></button>
      </div>

      {loading ? (
        <div className='flex justify-center py-6'><i className='ri-loader-4-line animate-spin text-2xl text-[#883bbc]'></i></div>
      ) : workers.length === 0 ? (
        <p className='text-sm font-semibold opacity-60 text-center py-3'>No workers yet.</p>
      ) : (
        <div className='flex flex-col gap-2'>
          {workers.map((w) => {
            const rows = perWorker.get(w._id) || []
            const days = new Set(rows.map((r) => r.day)).size
            const open = workerId === w._id
            return (
              <div key={w._id} className={`rounded-xl border bg-white/70 ${open ? 'border-[#883bbc]' : 'border-white'}`}>
                <button type='button' onClick={() => { setWorkerId(open ? null : w._id); setPickedDay(null); setMarkProject(null) }} className='w-full flex items-center justify-between gap-3 px-3 py-2.5 text-left'>
                  <span className='font-semibold truncate'>{w.name}</span>
                  <span className='flex items-center gap-2 shrink-0'>
                    <span className='text-sm font-bold text-[#883bbc]'>{days} day{days === 1 ? '' : 's'}</span>
                    <i className={`ri-arrow-${open ? 'up' : 'down'}-s-line opacity-60`}></i>
                  </span>
                </button>
                <AnimatePresence>
                  {open && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className='overflow-hidden px-3 pb-3'>
                      <MonthCalendar month={month} records={mine} picked={pickedDay} onPick={setPickedDay} />
                      <p className='text-[11px] font-semibold opacity-60 mt-2'>Tap a day to see or change it.</p>
                      {pickedDay && (
                        <div className='mt-2 rounded-lg bg-white/80 border border-[#883bbc]/15 px-3 py-2'>
                          <p className='text-sm font-bold'>{moment(pickedDay).format('dddd, D MMM')}</p>
                          {dayRows.length === 0 && <p className='text-xs font-semibold opacity-60'>Not on site.</p>}
                          {dayRows.map((r) => (
                            <div key={r._id} className='flex items-center justify-between gap-2 py-1'>
                              <div className='min-w-0'>
                                <p className='text-xs font-bold truncate'>{r.projectName}</p>
                                <p className='text-[11px] font-semibold opacity-60'>
                                  {SOURCE[r.source] || r.source}{r.source === 'team' && r.markedBy ? ` (${r.markedBy})` : ''}
                                  {r.source !== 'team' && r.checkInAt ? ` · in ${moment(r.checkInAt).format('h:mm a')}` : ''}
                                  {r.checkOutAt ? ` · out ${moment(r.checkOutAt).format('h:mm a')}` : ''}
                                  {hours(r) ? ` · ${hours(r)}` : ''}
                                  {r.photoUploads ? ` · ${r.photoUploads} photo update${r.photoUploads === 1 ? '' : 's'}` : ''}
                                </p>
                              </div>
                              {canEdit && (
                                <button type='button' disabled={busy} onClick={() => remove(r)} aria-label='Remove this day' className='w-7 h-7 rounded-full text-red-500 hover:bg-red-50 flex items-center justify-center shrink-0'>
                                  <i className='ri-delete-bin-line text-sm'></i>
                                </button>
                              )}
                            </div>
                          ))}
                          {canEdit && (
                            <div className='flex gap-2 mt-2'>
                              {markable.length > 1 && (
                                <div className='flex-1 min-w-0'>
                                  <AnimatedDropdown
                                    compact
                                    ariaLabel='Project'
                                    label='Project'
                                    options={markable}
                                    selected={markProject || markable[0]}
                                    onSelect={setMarkProject}
                                    renderSelected={(p) => p.projectName}
                                    renderOption={(p) => <span className='font-semibold'>{p.projectName}</span>}
                                    buttonClassName={`${field} w-full text-left text-xs`}
                                  />
                                </div>
                              )}
                              <button type='button' disabled={busy} onClick={mark} className='px-3 py-2 rounded-lg bg-[#883bbc] text-white text-xs font-bold disabled:opacity-60 shrink-0'>
                                <i className='ri-user-follow-line'></i> Mark present
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default WorkerAttendance
