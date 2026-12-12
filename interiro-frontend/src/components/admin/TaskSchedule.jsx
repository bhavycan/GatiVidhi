import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import moment from 'moment'
import axios from 'axios'
import AnimatedDropdown from '../common/AnimatedDropdown.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { usePopcard } from '../../context/PopCardContext.jsx'

// Task schedule for the Task screen: planned start, due date and who does each task, a
// timeline, and whether the project is on track (schedule computed by the server, utils/schedule.js).

const DAY = 864e5
const dayKey = (d) => (d ? String(d).slice(0, 10) : '')
const fmt = (key) => (key ? moment(key).format('D MMM') : '')
const field = 'rounded-lg border border-[#883bbc]/25 bg-white/90 px-2 py-1.5 text-xs font-semibold outline-none focus:border-[#883bbc] min-w-0 w-full'

export const ScheduleBadge = ({ schedule, compact = false }) => {
  if (!schedule) return null
  const map = {
    delayed: { cls: 'bg-red-100 text-red-700', icon: 'ri-alarm-warning-line', text: `Delayed by ${schedule.delayDays} day${schedule.delayDays === 1 ? '' : 's'}` },
    'on-track': { cls: 'bg-emerald-100 text-emerald-700', icon: 'ri-checkbox-circle-line', text: 'On track' },
    completed: { cls: 'bg-emerald-100 text-emerald-700', icon: 'ri-trophy-line', text: 'All tasks done' },
    unplanned: { cls: 'bg-gray-100 text-gray-600', icon: 'ri-calendar-line', text: 'No dates yet' },
  }
  const s = map[schedule.state] || map.unplanned
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-bold ${compact ? 'text-[10px] px-2 py-0.5' : 'text-xs px-2.5 py-1'} ${s.cls}`}>
      <i className={s.icon}></i>{s.text}
    </span>
  )
}

const barColor = (task, todayKey) => {
  if (task.status === 'completed') return 'bg-emerald-500'
  if (task.dueDate && dayKey(task.dueDate) < todayKey) return 'bg-red-500'
  if (task.status === 'ongoing') return 'bg-[#883bbc]'
  return 'bg-[#883bbc]/40'
}

// Gantt-style bars: one row per task with a date; today as a vertical line.
const Timeline = ({ tasks, project, todayKey }) => {
  const rows = tasks.filter((t) => t.dueDate)
  const range = useMemo(() => {
    const keys = rows.flatMap((t) => [dayKey(t.plannedStart || t.dueDate), dayKey(t.dueDate)])
    if (project?.startDate) keys.push(dayKey(project.startDate))
    if (project?.estimatedEndDate) keys.push(dayKey(project.estimatedEndDate))
    keys.push(todayKey)
    const sorted = keys.filter(Boolean).sort()
    const start = Date.parse(sorted[0])
    const end = Date.parse(sorted[sorted.length - 1]) + DAY
    return { start, span: Math.max(end - start, DAY) }
  }, [rows, project, todayKey])

  if (!rows.length) {
    return <p className='text-xs font-semibold opacity-60 py-3 text-center'>Give tasks a due date to see the timeline.</p>
  }
  const pos = (key) => ((Date.parse(key) - range.start) / range.span) * 100
  const todayPos = pos(todayKey)
  const endPos = project?.estimatedEndDate ? pos(dayKey(project.estimatedEndDate)) + (DAY / range.span) * 100 : null

  return (
    <div className='relative'>
      <div className='flex justify-between text-[10px] font-bold opacity-50 mb-1'>
        <span>{moment(range.start).format('D MMM YY')}</span>
        <span>{moment(range.start + range.span - DAY).format('D MMM YY')}</span>
      </div>
      <div className='relative flex flex-col gap-1.5'>
        <div className='absolute top-0 bottom-0 w-px bg-red-400 z-10' style={{ left: `${todayPos}%` }} aria-hidden='true'>
          <span className='absolute -top-4 -translate-x-1/2 text-[9px] font-bold text-red-500'>Today</span>
        </div>
        {endPos !== null && (
          <div className='absolute top-0 bottom-0 border-l-2 border-dashed border-[#883bbc]/50 z-10' style={{ left: `${Math.min(endPos, 100)}%` }} aria-hidden='true' title='Handover date' />
        )}
        {rows.map((t) => {
          const startKey = dayKey(t.plannedStart || t.dueDate)
          const left = pos(startKey)
          const width = Math.max(((Date.parse(dayKey(t.dueDate)) - Date.parse(startKey) + DAY) / range.span) * 100, 1.5)
          return (
            <div key={t.name}>
              <p className='text-[10px] font-bold text-black/75 truncate leading-tight'>
                {t.name} <span className='opacity-60'>· {t.plannedStart ? `${fmt(dayKey(t.plannedStart))} – ` : ''}{fmt(dayKey(t.dueDate))}</span>
              </p>
              <div className='relative h-2.5 rounded-full bg-black/[0.06] mt-0.5'>
                <div className={`absolute top-0 bottom-0 rounded-full ${barColor(t, todayKey)}`} style={{ left: `${left}%`, width: `${width}%` }} />
              </div>
            </div>
          )
        })}
      </div>
      <div className='flex flex-wrap gap-3 mt-2 text-[10px] font-bold opacity-70'>
        <span><i className='inline-block w-2 h-2 rounded-sm bg-emerald-500 mr-1'></i>Done</span>
        <span><i className='inline-block w-2 h-2 rounded-sm bg-[#883bbc] mr-1'></i>In progress</span>
        <span><i className='inline-block w-2 h-2 rounded-sm bg-[#883bbc]/40 mr-1'></i>Not started</span>
        <span><i className='inline-block w-2 h-2 rounded-sm bg-red-500 mr-1'></i>Overdue</span>
        {endPos !== null && <span><i className='inline-block w-2 h-0 border-t-2 border-dashed border-[#883bbc] mr-1 align-middle'></i>Handover</span>}
      </div>
    </div>
  )
}

const NOBODY = { key: '', label: 'Nobody yet' }

const TaskSchedule = ({ projects, initialProjectId }) => {
  const { showPopcard } = usePopcard()
  const [project, setProject] = useState(null)
  const [tasks, setTasks] = useState([])
  const [schedule, setSchedule] = useState(null)
  const [assignees, setAssignees] = useState({ team: [], workers: [] })
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [view, setView] = useState('plan') // plan | timeline
  const [dirty, setDirty] = useState(false)

  const people = useMemo(() => [
    NOBODY,
    ...assignees.team.map((a) => ({ key: `admin:${a._id}`, type: 'admin', id: a._id, label: a.name, sub: 'Team' })),
    ...assignees.workers.map((w) => ({ key: `worker:${w._id}`, type: 'worker', id: w._id, label: w.name, sub: 'Site worker' })),
  ], [assignees])

  const open = async (p) => {
    setProject(p)
    setLoading(true)
    setDirty(false)
    try {
      const [t, a] = await Promise.all([
        axios.get(`${API_BASE}/task/${p._id}`).catch((e) => (e.response?.status === 404 ? { data: { tasks: [], schedule: null } } : Promise.reject(e))),
        axios.get(`${API_BASE}/task/assignees/${p._id}`),
      ])
      setTasks((t.data.tasks || []).map((x) => ({ ...x, plannedStart: dayKey(x.plannedStart), dueDate: dayKey(x.dueDate) })))
      setSchedule(t.data.schedule || null)
      setAssignees(a.data)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not load the schedule'), false, 3000)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!initialProjectId || project) return
    const p = projects.find((x) => x._id === initialProjectId)
    if (p) open(p)
  }, [initialProjectId, projects]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (name, patch) => {
    setTasks((list) => list.map((t) => (t.name === name ? { ...t, ...patch } : t)))
    setDirty(true)
  }

  // Spread due dates evenly between the project start and handover for tasks without one.
  const autoPlan = () => {
    const start = dayKey(project?.startDate) || moment().format('YYYY-MM-DD')
    const end = dayKey(project?.estimatedEndDate)
    if (!end) return showPopcard('Set the project’s estimated end date first (Project screen)', false, 3000)
    const span = Math.max(Date.parse(end) - Date.parse(start), DAY)
    const step = span / Math.max(tasks.length, 1)
    setTasks((list) => list.map((t, i) => {
      if (t.dueDate) return t
      const s = moment(Date.parse(start) + step * i).format('YYYY-MM-DD')
      const d = moment(Date.parse(start) + step * (i + 1) - DAY).format('YYYY-MM-DD')
      return { ...t, plannedStart: t.plannedStart || s, dueDate: d < s ? s : d }
    }))
    setDirty(true)
  }

  const save = async () => {
    const bad = tasks.find((t) => t.plannedStart && t.dueDate && t.plannedStart > t.dueDate)
    if (bad) return showPopcard(`"${bad.name}" starts after it is due`, false, 3000)
    setSaving(true)
    try {
      const { data } = await axios.post(`${API_BASE}/task/update`, {
        projectId: project._id,
        tasks: tasks.map((t) => {
          // Someone no longer on the project stays as they were (undefined = keep) instead of failing the save.
          const known = !t.assigneeType || people.some((p) => p.key === `${t.assigneeType}:${t.assigneeId}`)
          return {
            name: t.name,
            status: t.status,
            plannedStart: t.plannedStart || null,
            dueDate: t.dueDate || null,
            assigneeType: known ? t.assigneeType || null : undefined,
            assigneeId: known ? t.assigneeId || null : undefined,
          }
        }),
      })
      setTasks((data.tasks || []).map((x) => ({ ...x, plannedStart: dayKey(x.plannedStart), dueDate: dayKey(x.dueDate) })))
      setSchedule(data.schedule)
      setDirty(false)
      showPopcard('Schedule saved', true, 2000)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not save the schedule'), false, 3500)
    } finally {
      setSaving(false)
    }
  }

  const todayKey = schedule?.today || moment().format('YYYY-MM-DD')

  return (
    <div className='flex flex-col gap-3'>
      <AnimatedDropdown
        label='Choose a project…'
        options={projects}
        selected={project}
        onSelect={open}
        scrollable
        renderSelected={(p) => p.projectName}
        renderOption={(p) => (
          <>
            <p className='font-semibold text-base'>{p.projectName}</p>
            {p.estimatedEndDate && <p className='text-xs opacity-50 font-semibold mt-[2px]'>Handover {moment(p.estimatedEndDate).format('D MMM YYYY')}</p>}
          </>
        )}
      />

      {loading && <div className='flex justify-center py-6'><i className='ri-loader-4-line animate-spin text-2xl text-[#883bbc]'></i></div>}

      {project && !loading && (
        <>
          {schedule && (
            <div className='rounded-xl bg-white/70 border border-white px-3 py-3'>
              <div className='flex items-center justify-between gap-2 flex-wrap'>
                <ScheduleBadge schedule={schedule} />
                <span className='text-[11px] font-semibold opacity-60'>
                  {schedule.scheduledCount}/{schedule.totalCount} tasks dated
                  {schedule.estimatedEndDate ? ` · handover ${fmt(schedule.estimatedEndDate)}` : ''}
                </span>
              </div>
              {schedule.planSlipDays > 0 && (
                <p className='text-xs font-semibold text-amber-700 mt-2'><i className='ri-error-warning-line'></i> The plan ends {schedule.planSlipDays} day{schedule.planSlipDays === 1 ? '' : 's'} after the handover date ({fmt(schedule.plannedEnd)}).</p>
              )}
              {schedule.overdue.length > 0 && (
                <p className='text-xs font-semibold text-red-700 mt-2'>
                  <i className='ri-alarm-warning-line'></i> Overdue: {schedule.overdue.map((t) => `${t.name} (${-t.daysLeft}d)`).join(', ')}
                </p>
              )}
              {schedule.dueSoon.length > 0 && (
                <p className='text-xs font-semibold text-amber-700 mt-1'>
                  <i className='ri-time-line'></i> Due soon: {schedule.dueSoon.map((t) => `${t.name} (${t.daysLeft === 0 ? 'today' : `${t.daysLeft}d`})`).join(', ')}
                </p>
              )}
            </div>
          )}

          {tasks.length === 0 ? (
            <p className='text-sm font-semibold opacity-60 text-center py-3'>This project has no tasks yet — build the task list above first.</p>
          ) : (
            <>
              <div className='grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/50 border border-white'>
                {[['plan', 'Dates & people'], ['timeline', 'Timeline']].map(([key, label]) => (
                  <button key={key} type='button' onClick={() => setView(key)} className={`py-1.5 rounded-lg text-sm font-bold ${view === key ? 'bg-[#883bbc] text-white' : 'text-[#883bbc]'}`}>{label}</button>
                ))}
              </div>

              <AnimatePresence mode='wait'>
                {view === 'timeline' ? (
                  <motion.div key='timeline' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className='rounded-xl bg-white/70 border border-white px-3 pt-5 pb-3'>
                    <Timeline tasks={tasks} project={project} todayKey={todayKey} />
                  </motion.div>
                ) : (
                  <motion.div key='plan' initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className='flex flex-col gap-2'>
                    <button type='button' onClick={autoPlan} className='self-start text-xs font-bold text-[#883bbc] flex items-center gap-1'>
                      <i className='ri-magic-line'></i> Fill missing dates up to handover
                    </button>
                    {tasks.map((t, i) => {
                      const overdue = t.status !== 'completed' && t.dueDate && t.dueDate < todayKey
                      const selected = people.find((p) => p.key === (t.assigneeType ? `${t.assigneeType}:${t.assigneeId}` : '')) || (t.assigneeName ? { key: 'gone', label: t.assigneeName } : NOBODY)
                      return (
                        <div key={t.name} className={`rounded-xl border px-2.5 py-2.5 bg-white/70 ${overdue ? 'border-red-300' : 'border-[#883bbc]/15'}`}>
                          <div className='flex items-center gap-2'>
                            <span className='w-6 h-6 rounded-full bg-[#883bbc]/10 text-[#883bbc] text-[11px] font-bold flex items-center justify-center shrink-0'>{i + 1}</span>
                            <p className='font-semibold text-sm flex-1 min-w-0 truncate'>{t.name}</p>
                            <span className={`text-[10px] font-bold capitalize shrink-0 ${t.status === 'completed' ? 'text-emerald-700' : t.status === 'ongoing' ? 'text-amber-700' : 'opacity-50'}`}>{t.status}</span>
                            {overdue && <span className='text-[10px] font-bold text-red-600 shrink-0'>Overdue</span>}
                          </div>
                          <div className='grid grid-cols-2 gap-2 mt-2'>
                            <label className='text-[10px] font-bold opacity-60'>Start
                              <input type='date' className={`${field} mt-0.5`} value={t.plannedStart || ''} onChange={(e) => update(t.name, { plannedStart: e.target.value })} />
                            </label>
                            <label className='text-[10px] font-bold opacity-60'>Due
                              <input type='date' className={`${field} mt-0.5 ${overdue ? 'border-red-400' : ''}`} value={t.dueDate || ''} onChange={(e) => update(t.name, { dueDate: e.target.value })} />
                            </label>
                          </div>
                          <div className='mt-2'>
                            <p className='text-[10px] font-bold opacity-60 mb-0.5'>Who does it</p>
                            <AnimatedDropdown
                              compact
                              ariaLabel={`Who does ${t.name}`}
                              label='Nobody yet'
                              options={people}
                              selected={selected}
                              onSelect={(p) => update(t.name, { assigneeType: p.type || null, assigneeId: p.id || null, assigneeName: p.id ? p.label : '' })}
                              renderSelected={(p) => p.label}
                              renderOption={(p) => (
                                <span className='font-semibold'>{p.label}{p.sub && <span className='opacity-50 text-xs'> · {p.sub}</span>}</span>
                              )}
                              buttonClassName={`${field} text-left`}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </motion.div>
                )}
              </AnimatePresence>

              <button type='button' onClick={save} disabled={saving || !dirty} className='w-full py-3 rounded-xl bg-[#883bbc] text-white font-bold disabled:opacity-50 flex items-center justify-center gap-2'>
                {saving ? <i className='ri-loader-4-line animate-spin'></i> : <><i className='ri-calendar-check-line'></i> {dirty ? 'Save schedule' : 'Saved'}</>}
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default TaskSchedule
