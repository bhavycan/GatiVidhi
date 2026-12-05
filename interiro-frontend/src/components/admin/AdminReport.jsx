import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import moment from 'moment'
import axios from 'axios'
import Butterfly from '../../templates/Butterfly'
import AdminNavbar from '../../templates/AdminNavbar'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'

// Same bottom toast used across the admin screens
const Toast = ({ message, onClose }) => {
  useEffect(() => {
    const t = setTimeout(onClose, 2800)
    return () => clearTimeout(t)
  }, [message, onClose])

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className='fixed inset-0 z-50 px-2 bg-gradient-to-t from-[#F7D6F3] to-transparent flex justify-center items-end pb-[10%]'
    >
      <motion.div
        initial={{ opacity: 0, scale: 0, y: 50 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0, y: 50 }}
        transition={{ duration: 0.5, ease: [0.25, 1, 0.5, 1] }}
        onClick={(e) => e.stopPropagation()}
        className='w-[90%] max-w-md rounded-full px-5 py-4 flex items-center justify-center shadow-lg backdrop-blur-sm bg-gradient-to-bl from-white to-transparent'
      >
        <h2 className='text-sm font-semibold opacity-80 text-center'>{message}</h2>
      </motion.div>
    </motion.div>,
    document.body
  )
}

const ProjectPicker = ({ projects, selected, onSelect }) => {
  const [open, setOpen] = useState(false)
  return (
    <motion.div layout className='w-full'>
      <motion.div
        layout
        onClick={() => setOpen(!open)}
        className='w-full text-base font-semibold bg-gradient-to-tl from-[#F7D6F3] to-transparent border border-[#883bbc] rounded-full px-4 py-2 flex items-center justify-between cursor-pointer'
      >
        <div className='flex items-center gap-2 min-w-0'>
          <i className='ri-folder-line text-[#883bbc]'></i>
          <span className={`truncate ${selected ? '' : 'opacity-50'}`}>{selected ? selected.projectName : 'All projects'}</span>
        </div>
        <motion.i animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.2 }} className='ri-arrow-down-s-line shrink-0' />
      </motion.div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className='w-full backdrop-blur-sm overflow-hidden rounded-b-2xl border border-t-0 border-[#883bbc] bg-white/60'
          >
            <div className='max-h-56 overflow-y-auto'>
              {[null, ...projects].map((project) => (
                <div
                  key={project?._id || 'all'}
                  onClick={() => { onSelect(project); setOpen(false) }}
                  className={`w-full px-4 py-2 cursor-pointer border-b border-[#883bbc]/30 last:border-0 flex items-center justify-between gap-2
                    ${selected?._id === project?._id ? 'bg-[#883bbc]/10' : 'hover:bg-white/40'}`}
                >
                  <span className='font-semibold text-sm truncate'>{project ? project.projectName : 'All projects'}</span>
                  {project && (
                    <span className={`text-[10px] font-bold uppercase ${project.status === 'ongoing' ? 'text-yellow-700' : 'opacity-50'}`}>
                      {project.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

const ReportCard = ({ report, onDelete, deleting }) => {
  const [expanded, setExpanded] = useState(false)
  const paragraphs = (report.summary || '').split(/\n+/).filter((p) => p.trim())
  const preview = paragraphs[0] || 'Empty report'

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 60 }}
      className='rounded-xl bg-white/50 backdrop-blur-md border border-[#883bbc]/20 shadow-sm overflow-hidden'
    >
      <div className='px-4 py-3 cursor-pointer' onClick={() => setExpanded((v) => !v)}>
        <div className='flex items-start justify-between gap-3'>
          <div className='flex items-center gap-3 min-w-0'>
            <div className='w-9 h-9 rounded-full bg-[#883bbc] flex items-center justify-center shrink-0'>
              <i className='ri-file-chart-line text-white'></i>
            </div>
            <div className='min-w-0'>
              <p className='font-bold text-sm truncate'>{report.projectId?.projectName || 'Deleted project'}</p>
              <p className='text-xs opacity-60 font-semibold'>
                {moment(report.PublishedDate).format('DD MMM YYYY, h:mm a')} · {moment(report.PublishedDate).fromNow()}
              </p>
            </div>
          </div>
          <motion.i
            animate={{ rotate: expanded ? 180 : 0 }}
            transition={{ duration: 0.2 }}
            className='ri-arrow-down-s-line text-lg opacity-60 shrink-0'
          />
        </div>
        {!expanded && <p className='text-xs opacity-60 font-semibold mt-2 line-clamp-2'>{preview}</p>}
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeInOut' }}
            className='overflow-hidden border-t border-[#883bbc]/20'
          >
            <div className='px-4 py-3 space-y-3 text-sm font-semibold leading-relaxed opacity-80'>
              {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
            </div>
            <div className='px-4 pb-3 flex justify-end'>
              <button
                onClick={() => onDelete(report)}
                disabled={deleting}
                className='flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-red-300 bg-red-50 text-red-500 text-xs font-bold disabled:opacity-50'
              >
                {deleting ? <i className='ri-loader-4-line animate-spin'></i> : <i className='ri-delete-bin-line'></i>}
                Delete
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

const AdminReport = () => {
  const parent = useRef(null)
  const [isopen, setOpen] = useState(false)
  const [projects, setProjects] = useState([])
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [generating, setGenerating] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [toast, setToast] = useState(null)
  const hideToast = useCallback(() => setToast(null), [])

  useEffect(() => {
    const load = async () => {
      try {
        const [{ data: projectData }, { data: reportData }] = await Promise.all([
          axios.get(`${API_BASE}/project/all`),
          axios.get(`${API_BASE}/report/admin-all`),
        ])
        setProjects(projectData?.projects || [])
        setReports(reportData?.reports || [])
      } catch (error) {
        setToast(errorMessage(error, 'Failed to load reports'))
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const visibleReports = useMemo(
    () => (selected ? reports.filter((r) => r.projectId?._id === selected._id) : reports),
    [reports, selected]
  )

  const handleGenerate = async () => {
    if (!selected) return setToast('Choose a project to generate a report for')
    setGenerating(true)
    try {
      const { data } = await axios.post(`${API_BASE}/report/create/${selected._id}`)
      setReports((prev) => [data.report, ...prev])
      setToast('Report generated and shared with the client!')
    } catch (error) {
      setToast(errorMessage(error, 'Failed to generate the report'))
    } finally {
      setGenerating(false)
    }
  }

  const handleDelete = async (report) => {
    if (!window.confirm('Delete this report? The client will no longer see it.')) return
    setDeletingId(report._id)
    try {
      await axios.delete(`${API_BASE}/report/${report._id}`)
      setReports((prev) => prev.filter((r) => r._id !== report._id))
      setToast('Report deleted')
    } catch (error) {
      setToast(errorMessage(error, 'Failed to delete the report'))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className='w-screen h-screen relative overflow-hidden'>
      <nav className='z-10 fixed mt-[10%] right-4 md:top-6 md:right-8'>
        <motion.div
          onClick={() => setOpen(!isopen)}
          role='button'
          aria-label='Open menu'
          className='admin-menuicon w-10 h-10 md:w-12 md:h-12 items-center justify-center flex cursor-pointer'
        >
          <i className='ri-menu-fill text-3xl text-white opacity-90'></i>
        </motion.div>
      </nav>

      <AnimatePresence mode='wait'>
        {isopen && <AdminNavbar value={{ isopen, setOpen }} />}
      </AnimatePresence>

      <section className='overflow-hidden -z-10'>
        <figure className='w-screen h-full absolute'>
          <img className='w-full h-full object-cover' src='/images/background.png' alt='' />
        </figure>
        <Butterfly parent={parent} x={5} y={10} />
        <figure className='w-24 h-28 md:w-32 md:h-40 absolute bottom-[2%] left-[10%]'>
          <img className='w-full h-full object-cover' src='/images/butterfly2.png' alt='' />
        </figure>
      </section>

      <AnimatePresence>
        {toast && <Toast key={toast} message={toast} onClose={hideToast} />}
      </AnimatePresence>

      <main ref={parent} className='w-full h-full px-[8%] pt-[6%] pb-0 relative overflow-y-auto overflow-x-hidden'>
        <div className='max-w-3xl w-full mx-auto pb-16'>
          <header>
            <div className='title w-full text-4xl md:text-5xl font-semibold tracking-tight mt-[6%] flex'>
              <h1>Re</h1>
              <h1 className='text-white'>ports</h1>
            </div>
            <div className='subtitle w-full mt-[2%] font-semibold text-md opacity-70 leading-5 pl-[1%]'>
              <h4 className='w-[70%] border-b-2 pb-[6%] border-white'>
                AI-written weekly summaries shared with your clients
              </h4>
            </div>
          </header>

          <section className='w-full relative z-10 mt-[5%]'>
            <h1 className='text-xl font-bold mb-2'>Generate Report :</h1>
            <div className='px-3 py-3 rounded-lg bg-gradient-to-br from-[#F7D6F3] to-transparent space-y-3'>
              <p className='text-sm font-semibold opacity-80'>
                Reports are created automatically every Monday. Pick a project to publish one right now from its latest updates.
              </p>
              <ProjectPicker projects={projects} selected={selected} onSelect={setSelected} />
              <motion.button
                whileTap={{ scale: 0.97 }}
                onClick={handleGenerate}
                disabled={generating || !selected}
                className='w-full py-3 rounded-lg bg-[#883bbc] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50'
              >
                {generating
                  ? <><i className='ri-loader-4-line animate-spin text-lg'></i> Writing report…</>
                  : <><i className='ri-sparkling-2-line text-lg'></i> Generate report</>}
              </motion.button>
            </div>
          </section>

          <section className='w-full relative z-10 mt-[8%]'>
            <div className='flex items-center justify-between mb-3'>
              <h1 className='text-xl font-bold'>Published :</h1>
              <span className='text-xs font-bold px-2 py-0.5 rounded-full bg-[#883bbc] text-white'>{visibleReports.length}</span>
            </div>

            {loading ? (
              <div className='flex items-center justify-center h-20'>
                <i className='ri-loader-4-line animate-spin text-2xl text-[#883bbc]'></i>
              </div>
            ) : visibleReports.length === 0 ? (
              <div className='px-4 py-4 rounded-lg bg-gradient-to-br from-[#F7D6F3] to-transparent'>
                <p className='text-sm font-semibold opacity-70'>No reports yet{selected ? ` for ${selected.projectName}` : ''}.</p>
              </div>
            ) : (
              <motion.div layout className='space-y-3'>
                <AnimatePresence>
                  {visibleReports.map((report) => (
                    <ReportCard
                      key={report._id}
                      report={report}
                      onDelete={handleDelete}
                      deleting={deletingId === report._id}
                    />
                  ))}
                </AnimatePresence>
              </motion.div>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

export default AdminReport
