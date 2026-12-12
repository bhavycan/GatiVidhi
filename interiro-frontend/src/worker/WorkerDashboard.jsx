import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Dropdown from '../templates/Dropdown';
import Butterfly from '../templates/Butterfly';
import { API_BASE } from '../config.js'
import { disablePushOnLogout, onNotificationsChanged, clearSystemNotifications } from '../lib/push.js'
import ImagePickerSheet from '../components/common/ImagePickerSheet'
import { PushPrompt } from '../components/common/PushControls.jsx'
import { Avatar } from '../components/common/Avatar.jsx'
import { errorMessage } from '../lib/http.js'
import { useWorkerLang } from './i18n.js'
import LanguageToggle from './LanguageToggle.jsx'

// Wrapper that shows a Camera / Gallery picker sheet on click
const PickerButton = ({ onChange, multiple = false, className, children, t, label }) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className={className} onClick={() => setOpen(true)} role='button' aria-label={label}>
        {children}
      </div>
      <ImagePickerSheet open={open} onClose={() => setOpen(false)} onChange={onChange} multiple={multiple} t={t} />
    </>
  )
}

// Today's check-in/out for the chosen project, and days on site this month.
const AttendanceCard = ({ project, records, monthDays, onChange, t, formatTime }) => {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const record = project ? records.find((r) => String(r.projectId) === String(project._id)) : null
  const checkedIn = record && !record.checkOutAt

  const act = async (kind) => {
    setBusy(true)
    setError('')
    try {
      await axios.post(`${API_BASE}/worker/attendance/${kind}`, { projectId: project._id }, { withCredentials: true })
      await onChange()
    } catch (err) {
      setError(t(errorMessage(err, 'Something went wrong')))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className='w-full mt-[6%] px-4 py-4 rounded-2xl bg-white/80 backdrop-blur-sm border border-white'>
      <div className='flex items-center justify-between gap-3'>
        <div className='flex items-center gap-3 min-w-0'>
          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${checkedIn ? 'bg-emerald-500' : record ? 'bg-[#883bbc]' : 'bg-[#883bbc]/15'}`}>
            <i className={`text-xl ${record ? 'ri-map-pin-user-fill text-white' : 'ri-map-pin-line text-[#883bbc]'}`}></i>
          </div>
          <div className='min-w-0 leading-5'>
            <p className='font-bold text-base'>{t('Attendance today')}</p>
            <p className='text-sm font-semibold opacity-70 truncate'>
              {!project
                ? t('Choose a project above to check in.')
                : !record
                  ? t('Not checked in yet')
                  : record.checkOutAt
                    ? t('Checked out at {time}', { time: formatTime(record.checkOutAt) })
                    : t('Checked in at {time}', { time: formatTime(record.checkInAt) })}
            </p>
          </div>
        </div>
      </div>
      {project && (
        <div className='flex gap-2 mt-3'>
          {checkedIn ? (
            <button onClick={() => act('check-out')} disabled={busy} className='flex-1 py-3 rounded-xl border-2 border-[#883bbc] text-[#883bbc] font-bold text-base active:scale-95 transition-transform disabled:opacity-60'>
              {busy ? <i className='ri-loader-4-line animate-spin'></i> : <><i className='ri-logout-circle-r-line mr-1'></i>{t('Check out')}</>}
            </button>
          ) : (
            <button onClick={() => act('check-in')} disabled={busy} className='flex-1 py-3 rounded-xl bg-emerald-600 text-white font-bold text-base active:scale-95 transition-transform disabled:opacity-60'>
              {busy ? <i className='ri-loader-4-line animate-spin'></i> : <><i className='ri-login-circle-line mr-1'></i>{t('Check in')}</>}
            </button>
          )}
        </div>
      )}
      {error && <p className='text-red-500 font-semibold text-sm mt-2'>{error}</p>}
      <p className='text-xs font-semibold opacity-60 mt-2'>
        {monthDays === 1 ? t('This month: 1 day on site') : t('This month: {n} days on site', { n: monthDays })} · {t('Sending site photos also marks you present.')}
      </p>
    </div>
  )
}

const MyTasks = ({ tasks, t, formatDate }) => {
  if (!tasks.length) return null
  return (
    <div className='w-full mt-[6%] px-4 py-4 rounded-2xl bg-white/80 backdrop-blur-sm border border-white'>
      <p className='font-bold text-base mb-2'><i className='ri-task-line text-[#883bbc] mr-1'></i>{t('My tasks')}</p>
      <div className='flex flex-col gap-2'>
        {tasks.map((task) => {
          const overdue = task.daysLeft !== null && task.daysLeft < 0
          const due = task.daysLeft === null
            ? null
            : overdue
              ? (task.daysLeft === -1 ? t('Overdue by 1 day') : t('Overdue by {n} days', { n: -task.daysLeft }))
              : task.daysLeft === 0 ? t('Due today') : t('Due {date}', { date: formatDate(task.dueDate) })
          return (
            <div key={`${task.projectId}:${task.name}`} className={`rounded-xl px-3 py-2 border ${overdue ? 'bg-red-50 border-red-200' : 'bg-white border-[#883bbc]/15'}`}>
              <p className='font-bold text-sm'>{task.name}</p>
              <p className='text-xs font-semibold opacity-70'>
                {task.projectName} · {t(task.status)}{due ? <> · <span className={overdue ? 'text-red-600 font-bold' : ''}>{due}</span></> : null}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const WorkerDashboard = () => {
  const { lang, t, formatDate, formatTime } = useWorkerLang();
  const date = formatDate(new Date(), { day: 'numeric', month: 'long', year: 'numeric' });
  const day = formatDate(new Date(), { weekday: 'long' });
  const navigate = useNavigate();

  const handleLogout = async () => {
    await disablePushOnLogout('worker')
    try {
      await axios.post(`${API_BASE}/worker/logout`, {}, { withCredentials: true });
    } catch {
      // log out locally even if the server call fails
    }
    navigate('/worker/login');
  };
  const parent = useRef(null);

  const [workerInfo, setWorkerInfo] = useState(null);
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [todayUpdate, setTodayUpdate] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [notes, setNotes] = useState('');
  const [images, setImages] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [videos, setVideos] = useState([]);
  const [videoPreviews, setVideoPreviews] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [lightbox, setLightbox] = useState(null);
  const [videoModal, setVideoModal] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [monthDays, setMonthDays] = useState(0);
  const [myTasks, setMyTasks] = useState([]);

  const fetchProfile = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/worker/profile`, { withCredentials: true });
      setWorkerInfo(data?.worker);
      const list = data?.projects || [];
      setProjects(list);
      // One site: open it straight away.
      if (list.length === 1) handleProjectSelect(list[0].projectName, list);
    } catch (err) {
      console.error('Worker fetch failed:', err.message);
    }
  };

  const fetchAttendance = async () => {
    try {
      const [today, month] = await Promise.all([
        axios.get(`${API_BASE}/worker/attendance/today`, { withCredentials: true }),
        axios.get(`${API_BASE}/worker/attendance/mine`, { withCredentials: true }),
      ]);
      setAttendance(today.data?.records || []);
      setMonthDays(month.data?.days || 0);
    } catch {
      // the card shows "not checked in"; the worker can retry
    }
  };

  const fetchTasks = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/worker/tasks`, { withCredentials: true });
      setMyTasks(data?.tasks || []);
    } catch {
      setMyTasks([]);
    }
  };

  const fetchNotifications = async () => {
    try {
      const { data } = await axios.get(`${API_BASE}/worker/notifications`, { withCredentials: true });
      setNotifications((data?.notifications || []).filter(n => !n.read));
    } catch {
      setNotifications([]);
    }
  };

  const dismissNotifications = async () => {
    try {
      await axios.post(`${API_BASE}/worker/notifications/read`, {}, { withCredentials: true });
      setNotifications([]);
      clearSystemNotifications('worker');
    } catch {
      // keep the banner; the worker can dismiss again
    }
  };

  useEffect(() => {
    fetchProfile();
    fetchNotifications();
    fetchAttendance();
    fetchTasks();
    // A push arrived or the app came back to the foreground: refresh the banner and tasks.
    return onNotificationsChanged(() => {
      fetchNotifications();
      fetchTasks();
    });
  }, []);

  const handleProjectSelect = async (projectName, list = projects) => {
    const project = list.find(p => p.projectName === projectName);
    if (!project) return;
    setSelectedProject(project);
    setShowForm(false);
    setTodayUpdate(null);
    setError('');
    try {
      const { data } = await axios.get(
        `${API_BASE}/worker/today-update/${project._id}`,
        { withCredentials: true }
      );
      setTodayUpdate(data?.update || null);
    } catch (_) {
      setTodayUpdate(null);
    }
  };

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    setImages(prev => [...prev, ...files]);
    setPreviews(prev => [...prev, ...files.map(f => URL.createObjectURL(f))]);
    e.target.value = '';
  };

  const deletePhoto = (index) => {
    URL.revokeObjectURL(previews[index]);
    setImages(prev => prev.filter((_, i) => i !== index));
    setPreviews(prev => prev.filter((_, i) => i !== index));
  };

  const replacePhoto = (index, file) => {
    URL.revokeObjectURL(previews[index]);
    const newPreviews = [...previews];
    const newImages = [...images];
    newPreviews[index] = URL.createObjectURL(file);
    newImages[index] = file;
    setPreviews(newPreviews);
    setImages(newImages);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedProject) return;
    if (images.length < 3) {
      setError(t('Please upload at least 3 site photos.'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('projectId', selectedProject._id);
      formData.append('notes', notes);
      images.forEach(img => formData.append('updateImages', img));
      videos.forEach(vid => formData.append('updateImages', vid));

      const { data } = await axios.post(
        `${API_BASE}/worker/update`,
        formData,
        { withCredentials: true, headers: { 'Content-Type': 'multipart/form-data' } }
      );
      setTodayUpdate(data?.update);
      setShowForm(false);
      setNotes('');
      setImages([]);
      setPreviews([]);
      videoPreviews.forEach(url => URL.revokeObjectURL(url));
      setVideos([]);
      setVideoPreviews([]);
      fetchAttendance();
    } catch (err) {
      setError(t(errorMessage(err, 'Failed to submit update')));
    } finally {
      setSubmitting(false);
    }
  };

  const projectNames = projects.map(p => p.projectName);

  return (
    <div className='w-screen h-screen relative overflow-hidden'>

      {/* Lightbox */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightbox(null)}
            className='fixed inset-0 z-50 bg-black/90 flex items-center justify-center px-4'
          >
            <motion.img
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              src={lightbox}
              alt='preview'
              onClick={e => e.stopPropagation()}
              className='max-w-full max-h-[85vh] rounded-xl object-contain shadow-2xl'
            />
            <button
              onClick={() => setLightbox(null)}
              aria-label={t('Close')}
              className='absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white flex items-center justify-center text-xl'
            >
              <i className='ri-close-line'></i>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Video modal */}
      <AnimatePresence>
        {videoModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setVideoModal(null)}
            className='fixed inset-0 z-50 bg-black/90 flex items-center justify-center px-4'
          >
            <motion.video
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              src={videoModal}
              controls
              autoPlay
              onClick={e => e.stopPropagation()}
              className='max-w-full max-h-[85vh] rounded-xl shadow-2xl'
            />
            <button
              onClick={() => setVideoModal(null)}
              aria-label={t('Close')}
              className='absolute top-4 right-4 w-10 h-10 rounded-full bg-white/20 text-white flex items-center justify-center text-xl'
            >
              <i className='ri-close-line'></i>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Background */}
      <section className='overflow-hidden -z-10'>
        <figure className='w-screen h-full absolute'>
          <img className='w-full h-full object-cover' src='/images/background.png' alt='' />
        </figure>
        <Butterfly parent={parent} y={16} x={5} />
        <figure className='w-24 h-28 md:w-32 md:h-40 absolute bottom-[2%] left-[10%]'>
          <img className='w-full h-full object-cover' src='/images/butterfly2.png' alt='' />
        </figure>
      </section>

      <main className='w-full h-full px-[8%] pt-[4%] pb-0 relative overflow-hidden flex flex-col'>
        <div className='max-w-3xl w-full mx-auto flex flex-col flex-1 overflow-hidden'>

          {/* Header */}
          <header className='shrink-0'>
            <div className="title w-full text-4xl md:text-5xl font-semibold tracking-tight mt-[6%] flex items-center gap-[3%]">
              <button onClick={() => navigate('/worker/account')} aria-label={t('My profile')} className='shrink-0 rounded-full active:scale-95 transition-transform'>
                <Avatar url={workerInfo?.avatarUrl} name={workerInfo?.name} size={44} />
              </button>
              <h1>{t('Hi')}</h1>
              <h1 className='text-white'>{workerInfo?.name || 'Worker'} <span className='inline-block text-black'>!</span></h1>
            </div>
            <div className='subtitle w-full md:w-[65%] font-semibold mt-[1%] text-md opacity-70 leading-5 pl-[1%]'>
              <h4>{t("Ready to post today's site update?")}</h4>
            </div>

            <div className='flex items-center flex-wrap mt-[2%] gap-2'>
                <button onClick={() => navigate('/worker/account')} className='flex items-center gap-2 px-3 py-2 bg-white/20 rounded-lg text-white font-semibold text-sm hover:bg-white/30 transition-colors'>
                  <i className='ri-user-line text-lg'></i>
                  <span>{t('Profile')}</span>
                </button>
                <button onClick={handleLogout} className='flex items-center gap-2 px-3 py-2 bg-white/20 rounded-lg text-white font-semibold text-sm hover:bg-white/30 transition-colors'>
                  <i className='ri-logout-box-r-line text-lg'></i>
                  <span>{t('Logout')}</span>
                </button>
                <LanguageToggle className='ml-auto' />
              </div>
            <div className='date-create w-full flex items-center mt-[3%] justify-between'>
              <div className='date flex pb-4 border-b-2 border-white items-center w-[50%] gap-4'>
                <div className='backdrop-blur-3xl px-2 py-2 bg-white/20 rounded-md leading-5 w-full font-bold'>
                  <h4>{date}</h4>
                  <h4>{day}</h4>
                </div>
              </div>
              
            </div>
            
          </header>

          {/* Scrollable content */}
          <section ref={parent} className='w-full flex-1 relative z-10 overflow-y-auto overflow-x-hidden pb-6'>
            <div className='mt-[6%]'>
              <PushPrompt role='worker' t={t} message={t('Get told right away when you are assigned to a project or a retake is needed.')} />
            </div>

            {/* Retake notifications */}
            <AnimatePresence>
              {notifications.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className='w-full mt-[6%] px-4 py-4 rounded-2xl bg-red-50 border border-red-300'
                >
                  <div className='flex items-start justify-between gap-3'>
                    <div className='flex items-start gap-3'>
                      <div className='w-9 h-9 rounded-full bg-red-100 flex items-center justify-center shrink-0'>
                        <i className='ri-refresh-line text-red-500 text-lg'></i>
                      </div>
                      <div>
                        <p className='font-bold text-sm text-red-600'>{t('New for you')}</p>
                        {notifications.map((n, i) => (
                          <p key={i} className='text-sm opacity-80 leading-5 mt-0.5'>{t(n.message)}</p>
                        ))}
                      </div>
                    </div>
                    <button onClick={dismissNotifications} aria-label={t('Dismiss')} className='shrink-0 text-red-400 active:scale-90 transition-transform'>
                      <i className='ri-close-line text-xl'></i>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Worker info card */}
            {workerInfo && (
              <div className='w-full mt-[10%] px-4 py-4 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/30 flex items-center gap-4'>
                <div className='w-12 h-12 rounded-full bg-[#883bbc] flex items-center justify-center shrink-0'>
                  <i className='ri-user-3-fill text-2xl text-white'></i>
                </div>
                <div className='font-semibold leading-5'>
                  <h3 className='text-lg'>{workerInfo.name}</h3>
                  <h4 className='text-sm opacity-60'>{t('Site Worker')}</h4>
                </div>
              </div>
            )}

            {/* Project selection */}
            <div className='w-full mt-[8%]'>
              <div className='flex items-center gap-3 mb-2'>
                <figure className='w-8 h-8 shrink-0'>
                  <img className='w-full h-full object-cover' src='/images/hearts.png' alt='' />
                </figure>
                <h2 className='text-lg font-bold'>{t('Select Project')}</h2>
              </div>

              {projectNames.length > 0 ? (
                <Dropdown
                  key={`${lang}-${projectNames.length}`}
                  option={projectNames}
                  placeholder={selectedProject?.projectName || t('Choose a project')}
                  onSelect={(name) => handleProjectSelect(name)}
                />
              ) : (
                <div className='w-full py-4 px-4 rounded-xl bg-white/20 backdrop-blur-sm border border-white/30 text-center'>
                  <p className='font-semibold opacity-70'>{t('No projects assigned yet')}</p>
                </div>
              )}
            </div>

            {projectNames.length > 0 && (
              <AttendanceCard project={selectedProject} records={attendance} monthDays={monthDays} onChange={fetchAttendance} t={t} formatTime={formatTime} />
            )}

            <MyTasks tasks={myTasks} t={t} formatDate={formatDate} />

            {/* After project selected */}
            <AnimatePresence mode='wait'>
              {selectedProject && (
                <motion.div
                  key={selectedProject._id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 20 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                  className='w-full mt-[8%]'
                >
                  {/* Project name */}
                  <h1 className='text-3xl font-bold uppercase'>{selectedProject.projectName}</h1>

                  {/* If update already posted today */}
                  {todayUpdate && !showForm ? (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className='w-full mt-6 px-4 py-5 rounded-2xl bg-white/20 backdrop-blur-sm border border-[#883bbc]/40'
                    >
                      <div className='flex items-center gap-3 mb-3'>
                        <div className='w-10 h-10 rounded-full bg-[#883bbc] flex items-center justify-center shrink-0'>
                          <i className='ri-check-line text-xl text-white'></i>
                        </div>
                        <div className='font-semibold leading-5'>
                          <h3 className='text-base'>{t('Update already posted')}</h3>
                          <h4 className='text-sm opacity-60'>
                            {formatTime(todayUpdate.date)} · {formatDate(todayUpdate.date, { day: 'numeric', month: 'short', year: 'numeric' })}
                          </h4>
                        </div>
                      </div>

                      {todayUpdate.notes && (
                        <p className='text-sm opacity-80 mb-3 px-1 leading-5'>{todayUpdate.notes}</p>
                      )}

                      {todayUpdate.updateImages?.length > 0 && (
                        <div className='flex gap-2 overflow-x-auto pb-2 mb-2'>
                          {todayUpdate.updateImages.map((src, i) => (
                            <div key={i} className='relative shrink-0 w-20 h-20'>
                              <img
                                src={src}
                                alt='update'
                                onClick={() => setLightbox(src)}
                                className='w-full h-full rounded-lg object-cover border border-white/30 cursor-pointer'
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {todayUpdate.updateVideos?.length > 0 && (
                        <div className='mb-3'>
                          <p className='text-xs font-bold opacity-60 mb-1'>{t('Videos ({n})', { n: todayUpdate.updateVideos.length })}</p>
                          <div className='flex gap-2 overflow-x-auto pb-2'>
                            {todayUpdate.updateVideos.map((src, i) => (
                              <div
                                key={i}
                                className='relative shrink-0 w-24 h-20 rounded-lg overflow-hidden bg-black cursor-pointer'
                                onClick={() => setVideoModal(src)}
                              >
                                <video
                                  src={src}
                                  className='w-full h-full object-cover opacity-80'
                                  muted
                                  preload='metadata'
                                />
                                <div className='absolute inset-0 flex items-center justify-center pointer-events-none'>
                                  <i className='ri-play-circle-fill text-white text-2xl opacity-80'></i>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <button
                        onClick={() => setShowForm(true)}
                        className='w-full py-3 mt-2 rounded-xl bg-[#883bbc] text-white font-bold text-base active:scale-95 transition-transform'
                      >
                        <i className='ri-add-line mr-2'></i>{t('Create Another Update')}
                      </button>
                    </motion.div>
                  ) : (

                    /* Update form */
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className='w-full mt-6'
                    >
                      <div className='flex items-center gap-3 mb-4'>
                        <figure className='w-8 h-8 shrink-0'>
                          <img className='w-full h-full object-cover' src='/images/hearts.png' alt='' />
                        </figure>
                        <h2 className='text-lg font-bold'>{t('Post Update')}</h2>
                      </div>

                      <form onSubmit={handleSubmit} className='flex flex-col gap-4'>

                        {/* Notes */}
                        <div className='w-full relative'>
                          <div className='w-full h-full bg-[#f3a9de] rounded-xl top-[6px] -z-10 left-[4px] absolute'></div>
                          <textarea
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                            placeholder={t('Site notes for today...')}
                            rows={4}
                            className='w-full border border-black rounded-xl bg-white px-4 py-3 text-base font-semibold outline-none resize-none'
                          />
                        </div>

                        {/* Image upload — editable grid */}
                        <div className='w-full'>
                          <p className='text-sm font-semibold opacity-70 mb-2'>
                            {t('Photos (min. 3) · {n} selected', { n: images.length })}
                            {images.length > 0 && images.length < 3 && (
                              <span className='text-red-400 ml-1'>{t('— need {n} more', { n: 3 - images.length })}</span>
                            )}
                          </p>
                          <div className='flex gap-2 overflow-x-auto pb-2'>
                            {previews.map((src, i) => (
                              <div key={i} className='relative shrink-0 w-20 h-20'>
                                <img
                                  src={src}
                                  alt='preview'
                                  onClick={() => setLightbox(src)}
                                  className='w-full h-full rounded-lg object-cover border border-white/30 cursor-pointer'
                                />
                                {/* Delete */}
                                <button
                                  type='button'
                                  aria-label={t('Remove photo')}
                                  onClick={() => deletePhoto(i)}
                                  className='absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center text-xs'
                                >
                                  <i className='ri-close-line'></i>
                                </button>
                                {/* Replace */}
                                <PickerButton
                                  t={t}
                                  label={t('Replace photo')}
                                  className='absolute bottom-0.5 right-0.5 w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center text-xs cursor-pointer'
                                  onChange={e => { if (e.target.files[0]) replacePhoto(i, e.target.files[0]) }}
                                >
                                  <i className='ri-arrow-left-right-line'></i>
                                </PickerButton>
                              </div>
                            ))}
                            {/* Add slot */}
                            <PickerButton
                              multiple
                              t={t}
                              label={t('Add Photo')}
                              className='shrink-0 w-20 h-20 rounded-xl border-2 border-dashed border-[#883bbc]/40 flex flex-col items-center justify-center cursor-pointer hover:border-[#883bbc] transition-colors'
                              onChange={handleImageChange}
                            >
                              <i className='ri-image-add-line text-2xl text-[#883bbc] opacity-60'></i>
                              <span className='text-[10px] font-semibold opacity-50 mt-0.5'>{t('Add')}</span>
                            </PickerButton>
                          </div>
                        </div>

                        {/* Video upload */}
                        <div className='w-full'>
                          <p className='text-sm font-semibold opacity-70 mb-2'>
                            {t('Videos (optional) · {n} selected', { n: videos.length })}
                          </p>
                          <div className='flex gap-2 overflow-x-auto pb-2'>
                            {videoPreviews.map((src, i) => (
                              <div key={i} className='relative shrink-0 w-24 h-20 rounded-xl overflow-hidden border border-[#883bbc]/40 bg-black'>
                                <video
                                  src={src}
                                  className='w-full h-full object-cover'
                                  muted
                                  preload='metadata'
                                />
                                <div className='absolute inset-0 flex items-center justify-center pointer-events-none'>
                                  <i className='ri-play-circle-fill text-white text-2xl opacity-70'></i>
                                </div>
                                <button
                                  type='button'
                                  aria-label={t('Remove video')}
                                  onClick={() => {
                                    URL.revokeObjectURL(src)
                                    setVideos(prev => prev.filter((_, j) => j !== i))
                                    setVideoPreviews(prev => prev.filter((_, j) => j !== i))
                                  }}
                                  className='absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-red-500 text-white flex items-center justify-center text-xs'
                                >
                                  <i className='ri-close-line'></i>
                                </button>
                              </div>
                            ))}
                            <label className='shrink-0 w-24 h-20 rounded-xl border-2 border-dashed border-[#883bbc]/40 flex flex-col items-center justify-center cursor-pointer hover:border-[#883bbc] transition-colors bg-white/20'>
                              <i className='ri-video-add-line text-2xl text-[#883bbc] opacity-60'></i>
                              <span className='text-[10px] font-semibold opacity-50 mt-0.5'>{t('Add Video')}</span>
                              <input
                                type='file'
                                accept='video/mp4,video/quicktime,video/webm,video/avi'
                                multiple
                                className='hidden'
                                onChange={e => {
                                  const files = Array.from(e.target.files)
                                  if (!files.length) return
                                  setVideos(prev => [...prev, ...files])
                                  setVideoPreviews(prev => [...prev, ...files.map(f => URL.createObjectURL(f))])
                                  e.target.value = ''
                                }}
                              />
                            </label>
                          </div>
                        </div>

                        {error && <p className='text-red-500 font-semibold text-sm'>{error}</p>}

                        <button
                          type='submit'
                          disabled={submitting}
                          className='w-full py-3 rounded-xl bg-[#883bbc] text-white font-bold text-base active:scale-95 transition-transform disabled:opacity-60'
                        >
                          {submitting ? t('Posting...') : t('Submit Update')}
                        </button>

                        {showForm && (
                          <button
                            type='button'
                            onClick={() => setShowForm(false)}
                            className='w-full py-3 rounded-xl border border-[#883bbc] text-[#883bbc] font-bold text-base active:scale-95 transition-transform'
                          >
                            {t('Cancel')}
                          </button>
                        )}
                      </form>
                    </motion.div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Footer */}
            <article className='w-full leading-loose mt-[12%] mb-4'>
              <div className='flex items-center mt-[2%] w-full gap-4'>
                <div className='w-10 h-10 rounded-full bg-[#883bbc] items-center justify-center flex shrink-0'>
                  <i className='ri-arrow-up-fill text-2xl text-white opacity-90'></i>
                </div>
                <div className='text-md opacity-80 leading-5 font-bold'>
                  <h4>{t('Scroll Up')}</h4>
                </div>
              </div>
              <h4 className='w-fit mt-[2%] px-2 backdrop-blur-md rounded-md text-4xl md:text-5xl font-bold'>{t('Keep Up')}</h4>
              <h2 className='w-full text-5xl md:text-7xl font-bold text-black/50'>{t('The Work')}<span className='inline-block text-black'>!</span></h2>
            </article>

          </section>
        </div>
      </main>
    </div>
  );
};

export default WorkerDashboard;
