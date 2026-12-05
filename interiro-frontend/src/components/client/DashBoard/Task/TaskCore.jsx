const TaskCore = ({ completedCount, totalCount }) => {
  const display = totalCount === null ? '—' : `${completedCount}/${totalCount}`
  return (
  <>
  <div className="background w-full h-full   absolute bg-gradient-to-bl from-[#F7D6F3] to-transparent -z-10  top-0 left-0"></div>
                  <h3 className='font-bold text-2xl'>{display}</h3>
                  <h2 className='font-bold text-sm text-[#883bbc] flex items-center gap-1'><i className='ri-task-line'></i>Tasks done</h2>
  </>

  )
}

export default TaskCore