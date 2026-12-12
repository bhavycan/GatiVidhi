import { motion } from 'motion/react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import moment from 'moment'

const buildChartData = (tasks, startDate, endDate) => {
  if (!startDate || !endDate || !tasks?.length) return []

  const start = new Date(startDate)
  const end = new Date(endDate)
  const today = new Date()
  const totalDays = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)))
  const total = tasks.length

  const completionDates = tasks
    .filter(t => t.status === 'completed' && t.date)
    .map(t => new Date(t.date))

  const data = []
  for (let i = 0; i <= totalDays; i++) {
    const dayDate = new Date(start.getTime() + i * 24 * 60 * 60 * 1000)
    const expected = parseFloat(((i / totalDays) * 100).toFixed(1))
    const entry = { name: moment(dayDate).format('D MMM'), expected }

    if (dayDate <= today) {
      const doneByDay = completionDates.filter(d => d <= dayDate).length
      entry.actual = parseFloat(((doneByDay / total) * 100).toFixed(1))
    }

    data.push(entry)
  }
  return data
}

// On track / behind, from the server's schedule (utils/schedule.js). Assignee names are never sent to clients.
const ScheduleSummary = ({ schedule }) => {
  if (!schedule || schedule.state === 'unplanned') return null
  const delayed = schedule.state === 'delayed'
  const done = schedule.state === 'completed'
  const next = (schedule.upcoming || []).slice(0, 3)
  return (
    <div className='px-2 pb-2'>
      <div className={`flex items-center gap-2 rounded-lg px-3 py-2 ${delayed ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>
        <i className={`text-lg ${done ? 'ri-trophy-line' : delayed ? 'ri-time-line' : 'ri-checkbox-circle-line'}`}></i>
        <div className='leading-tight'>
          <p className='text-sm font-bold'>
            {done ? 'All work completed' : delayed ? `Running ${schedule.delayDays} day${schedule.delayDays === 1 ? '' : 's'} behind plan` : 'On schedule'}
          </p>
          {schedule.estimatedEndDate && !done && (
            <p className='text-[11px] font-semibold opacity-80'>Planned handover {moment(schedule.estimatedEndDate).format('D MMM YYYY')}</p>
          )}
        </div>
      </div>
      {next.length > 0 && (
        <div className='mt-2'>
          <p className='text-[11px] font-bold uppercase opacity-50 mb-1'>Coming up</p>
          {next.map((t) => (
            <div key={t.name} className='flex justify-between text-xs font-semibold py-0.5'>
              <span className='truncate pr-2'>{t.name}</span>
              <span className='shrink-0 opacity-60'>{t.daysLeft === 0 ? 'today' : moment(t.dueDate).format('D MMM')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const TaskTree = ({ settaskOpen, taskData, startDate, endDate }) => {
  const tasks = taskData?.tasks || []
  const chartData = buildChartData(tasks, startDate, endDate)
  const hasSchedule = taskData?.schedule && taskData.schedule.state !== 'unplanned'

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => settaskOpen(false)}
      transition={{ duration: 0.5 }}
      className="fixed inset-0 z-10 px-4 py-3 bg-gradient-to-t from-[#F7D6F3] to-transparent flex justify-center items-end bg-opacity-90 pb-[10%]"
    >
      <motion.div
        initial={{ opacity: 0, rotateX: 180, scale: 0, y: 50 }}
        animate={{ opacity: 1, rotateX: 0, scale: 1, y: 0 }}
        exit={{ opacity: 0, rotateX: -180, scale: 0, y: 50 }}
        transition={{ duration: 0.5, ease: [0.25, 1, 0.5, 1] }}
        style={{ transformOrigin: 'bottom' }}
        onClick={e => e.stopPropagation()}
        className={`w-[90%] ${hasSchedule ? 'max-h-[75%] overflow-y-auto' : 'h-[40%]'} px-2 py-3 rounded-lg text-black bg-white shadow-lg flex flex-col`}
      >
        <ScheduleSummary schedule={taskData?.schedule} />
        <div className={hasSchedule ? 'h-[220px] shrink-0' : 'flex-1 min-h-0'}>
        {chartData.length === 0 ? (
          <div className='w-full h-full flex items-center justify-center'>
            <p className='text-sm opacity-40 font-semibold'>No data available.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 15, right: 10, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" fontSize="3vw" />
              <YAxis domain={[0, 100]} unit="%" fontSize="3vw" />
              <Tooltip formatter={(val) => `${val}%`} />
              <Legend wrapperStyle={{ fontSize: '3vw' }} />
              <Line
                type="monotone"
                dataKey="expected"
                stroke="#c084fc"
                strokeDasharray="5 4"
                dot={false}
                strokeWidth={2}
                name="Expected"
              />
              <Line
                type="stepAfter"
                dataKey="actual"
                stroke="#883bbc"
                activeDot={{ r: 8 }}
                strokeWidth={2}
                connectNulls={false}
                name="Actual"
              />
            </LineChart>
          </ResponsiveContainer>
        )}
        </div>
      </motion.div>
    </motion.div>
  )
}

export default TaskTree
