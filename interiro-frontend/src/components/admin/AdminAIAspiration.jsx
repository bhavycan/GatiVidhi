import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import moment from 'moment'
import axios from 'axios'
import PageShell from '../common/PageShell.jsx'
import AnimatedDropdown from '../common/AnimatedDropdown.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { useAdminMe } from '../../lib/adminMe.js'

// AI Aspiration: generate interior ideas (mandir, kitchen, ceilings…) with AI, keep the
// good ones in a categorised library the whole team shares, and edit or delete them.

const STYLES = ['Modern', 'Traditional Indian', 'Contemporary', 'Minimal', 'Luxury', 'Scandinavian', 'Rustic']

// Ideas per category, to get people started (tap to fill the description).
const IDEAS = {
  'Mandir / Pooja room': ['White marble mandir with backlit jaali panels and brass bells', 'Compact wall-mounted wooden mandir with a carved arch and storage drawers', 'Pooja room with a teak door, glass jaali and warm cove lighting'],
  'Living room': ['Living room with a fluted wood TV wall, beige sofa and brass accents', 'Bright living room with a jhoola swing and indoor plants'],
  'Bedroom': ['Master bedroom with an upholstered headboard wall and warm cove lighting', 'Bedroom with a walk-in wardrobe and a reading nook by the window'],
  'Kitchen': ['L-shaped modular kitchen in sage green with a quartz countertop', 'Parallel kitchen with white handleless cabinets and a breakfast counter'],
  'Dining area': ['Six-seater dining area with a pendant light and a crockery unit', 'Dining nook with a bench seat and a mirror wall'],
  'Bathroom': ['Bathroom with a glass shower partition and terrazzo tiles', 'Powder room with a stone vanity and a round backlit mirror'],
  'Kids room': ['Kids room with a bunk bed, study desk and playful wall art', 'Pastel kids room with a reading corner and toy storage'],
  'Study / Home office': ['Home office with built-in bookshelves and a wooden desk by the window'],
  'Wardrobe': ['Floor-to-ceiling sliding wardrobe with a mirror and wood finish', 'Walk-in wardrobe with open shelves and LED profile lights'],
  'TV unit': ['Floating TV unit with a marble back panel and hidden storage'],
  'Foyer / Entrance': ['Entrance foyer with a shoe cabinet, mirror and a console with a brass lamp'],
  'Balcony': ['Balcony garden with a swing, wooden deck tiles and string lights'],
  'False ceiling': ['Living room false ceiling with a wooden rafter and cove lights'],
}

const cardCls = 'rounded-2xl bg-white/75 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10'
const fieldCls = 'w-full rounded-lg border border-[#883bbc]/25 bg-white/90 px-3 py-2 text-sm font-semibold outline-none focus:border-[#883bbc]'

const Toast = ({ toast }) => createPortal(
  <AnimatePresence>
    {toast && (
      <motion.div
        key={toast.id}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 30 }}
        className='fixed bottom-6 inset-x-0 z-[90] flex justify-center px-4 pointer-events-none'
      >
        <p role='status' className={`max-w-md w-full text-center rounded-full px-4 py-3 text-sm font-bold shadow-lg ${toast.ok ? 'bg-[#883bbc] text-white' : 'bg-red-500 text-white'}`}>
          {toast.message}
        </p>
      </motion.div>
    )}
  </AnimatePresence>,
  document.body
)

// Placeholder shown while the AI works (it takes 10–30 seconds).
const Generating = ({ label = 'Creating your design…' }) => (
  <div className='w-full aspect-[4/3] rounded-xl bg-gradient-to-br from-[#F7D6F3] via-white to-[#f3a9de]/60 animate-pulse flex flex-col items-center justify-center gap-2 text-[#883bbc]'>
    <i className='ri-magic-line text-4xl animate-bounce'></i>
    <p className='font-bold'>{label}</p>
    <p className='text-xs font-semibold opacity-70'>This usually takes 10–30 seconds</p>
  </div>
)

// A phone photo of the empty space → JPEG data URL, longest side 1536 px (well under the 8 MB limit).
const photoToDataUrl = async (file) => {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', 0.85)
}

const Generator = ({ categories, aiEnabled, notify, onSaved }) => {
  const [category, setCategory] = useState('Mandir / Pooja room')
  const [style, setStyle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [spacePhoto, setSpacePhoto] = useState(null) // optional data URL of the empty space
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null) // { image, prompt, style, category, spacePhoto }
  const photoInput = useRef(null)

  const pickSpacePhoto = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) return notify('Choose a photo (JPEG, PNG or WebP)', false)
    try {
      setSpacePhoto(await photoToDataUrl(file))
    } catch {
      notify('Could not read that photo. Try another one.', false)
    }
  }
  const [saveCategory, setSaveCategory] = useState('')
  const [title, setTitle] = useState('')

  const generate = async () => {
    if (prompt.trim().length < 3) return notify('Describe the design you want', false)
    setBusy('generate')
    try {
      const { data } = await axios.post(`${API_BASE}/ai-image/generate`, { prompt, category, style, ...(spacePhoto ? { spaceImage: spacePhoto } : {}) })
      setResult({ image: data.image, prompt: prompt.trim(), style, category, spacePhoto })
      setSaveCategory(category)
      setTitle((t) => t || prompt.trim().slice(0, 60))
    } catch (e) {
      notify(errorMessage(e, 'Could not generate the image'), false)
    } finally {
      setBusy('')
    }
  }

  const save = async () => {
    if (!saveCategory) return notify('Choose a category', false)
    setBusy('save')
    try {
      const { data } = await axios.post(`${API_BASE}/ai-image`, {
        image: result.image, category: saveCategory, title: title.trim() || saveCategory, prompt: result.prompt, style: result.style,
      })
      notify('Saved to the library', true)
      onSaved(data.image)
      setResult(null)
      setTitle('')
      setPrompt('')
      setSpacePhoto(null)
    } catch (e) {
      notify(errorMessage(e, 'Could not save the image'), false)
    } finally {
      setBusy('')
    }
  }

  return (
    <section className={`${cardCls} mt-5 px-4 py-4 flex flex-col gap-3`}>
      <div className='flex items-center gap-2'>
        <span className='w-9 h-9 rounded-full bg-[#883bbc] text-white flex items-center justify-center shrink-0'><i className='ri-magic-line text-lg'></i></span>
        <div>
          <p className='font-bold leading-5'>Create a new design idea</p>
          <p className='text-xs font-semibold opacity-60'>Pick a space, describe it, and let AI picture it</p>
        </div>
      </div>

      {!aiEnabled && (
        <p className='text-sm font-semibold rounded-lg bg-amber-50 text-amber-700 px-3 py-2'>
          AI image generation isn't set up on the server yet (AI_API_KEY). You can still browse and manage the library.
        </p>
      )}

      <div>
        <p className='text-xs font-bold opacity-60 mb-1'>Space</p>
        <AnimatedDropdown label='Choose a space' options={categories} selected={category} onSelect={setCategory} scrollable />
      </div>

      <div>
        <p className='text-xs font-bold opacity-60 mb-1'>Photo of the space (optional)</p>
        <input ref={photoInput} type='file' accept='image/*' className='hidden' onChange={pickSpacePhoto} />
        {spacePhoto ? (
          <div className='flex items-center gap-3 rounded-xl bg-white/70 border border-[#883bbc]/20 p-2'>
            <img src={spacePhoto} alt='The space to design' className='w-20 h-16 rounded-lg object-cover border border-white shrink-0' />
            <p className='flex-1 text-xs font-semibold leading-4 opacity-70'>AI will design this exact space, keeping its walls, windows and angle.</p>
            <div className='flex flex-col gap-1 shrink-0'>
              <button type='button' onClick={() => photoInput.current?.click()} disabled={Boolean(busy)} className='text-xs font-bold text-[#883bbc] px-2 py-1'>Change</button>
              <button type='button' onClick={() => setSpacePhoto(null)} disabled={Boolean(busy)} className='text-xs font-bold text-red-500 px-2 py-1'>Remove</button>
            </div>
          </div>
        ) : (
          <button type='button' onClick={() => photoInput.current?.click()} disabled={Boolean(busy)}
            className='w-full rounded-xl border-2 border-dashed border-[#883bbc]/35 bg-white/50 px-3 py-3 flex items-center gap-3 text-left active:scale-[0.99] transition-transform'>
            <span className='w-9 h-9 rounded-full bg-[#F7D6F3] text-[#883bbc] flex items-center justify-center shrink-0'><i className='ri-camera-line text-lg'></i></span>
            <span className='leading-4'>
              <span className='block text-sm font-bold text-[#883bbc]'>Add a photo of the empty space</span>
              <span className='block text-xs font-semibold opacity-60 mt-0.5'>Design the client's real room. Skip it to imagine one from scratch.</span>
            </span>
          </button>
        )}
      </div>

      <div>
        <p className='text-xs font-bold opacity-60 mb-1'>Style (optional)</p>
        <div className='flex flex-wrap gap-1.5'>
          {STYLES.map((s) => (
            <button key={s} type='button' onClick={() => setStyle(style === s ? '' : s)}
              className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${style === s ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/70 border-[#883bbc]/30 text-[#883bbc]'}`}>
              {s}
            </button>
          ))}
        </div>
      </div>

      <label className='text-xs font-bold opacity-60'>Describe it
        <textarea rows={3} maxLength={1000} value={prompt} onChange={(e) => setPrompt(e.target.value)}
          placeholder={IDEAS[category]?.[0] ? `e.g. ${IDEAS[category][0]}` : 'Materials, colours, lighting, size…'}
          className={`${fieldCls} mt-1 resize-none font-medium`} />
      </label>
      {IDEAS[category] && (
        <div className='flex gap-1.5 overflow-x-auto pb-1 -mt-1'>
          {IDEAS[category].map((idea) => (
            <button key={idea} type='button' onClick={() => setPrompt(idea)}
              className='shrink-0 max-w-[16rem] truncate px-3 py-1 rounded-full bg-[#F7D6F3]/70 text-xs font-semibold border border-[#f3a9de]'>
              <i className='ri-lightbulb-flash-line mr-1 text-[#883bbc]'></i>{idea}
            </button>
          ))}
        </div>
      )}

      <button onClick={generate} disabled={!aiEnabled || Boolean(busy)}
        className='w-full py-3 rounded-xl bg-[#883bbc] text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50'>
        <i className={busy === 'generate' ? 'ri-loader-4-line animate-spin' : 'ri-sparkling-2-line'}></i>
        {busy === 'generate' ? 'Generating…' : result ? 'Generate again' : 'Generate image'}
      </button>

      {busy === 'generate' && <Generating />}

      {result && busy !== 'generate' && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className='flex flex-col gap-3'>
          <div className='relative'>
            <img src={result.image} alt={result.prompt} className='w-full rounded-xl border border-white shadow-lg' />
            {result.spacePhoto && (
              <figure className='absolute left-2 bottom-2 w-24 rounded-lg overflow-hidden border-2 border-white shadow-md bg-white'>
                <img src={result.spacePhoto} alt='The space before' className='w-full h-16 object-cover' />
                <figcaption className='text-[10px] font-bold text-center py-0.5'>Before</figcaption>
              </figure>
            )}
          </div>
          <div className='rounded-xl bg-white/70 border border-[#883bbc]/15 px-3 py-3 flex flex-col gap-2'>
            <p className='font-bold text-sm'>Save to the library</p>
            <div>
              <p className='text-xs font-bold opacity-60 mb-1'>Category</p>
              <AnimatedDropdown label='Choose a category' options={categories} selected={saveCategory} onSelect={setSaveCategory} scrollable />
            </div>
            <label className='text-xs font-bold opacity-60'>Title
              <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder='e.g. Marble mandir with jaali' className={`${fieldCls} mt-1`} />
            </label>
            <div className='flex gap-2'>
              <button onClick={() => setResult(null)} disabled={Boolean(busy)} className='flex-1 py-2.5 rounded-lg border border-zinc-300 font-bold text-zinc-600'>Discard</button>
              <button onClick={save} disabled={Boolean(busy)} className='flex-[2] py-2.5 rounded-lg bg-[#883bbc] text-white font-bold flex items-center justify-center gap-1 disabled:opacity-60'>
                <i className={busy === 'save' ? 'ri-loader-4-line animate-spin' : 'ri-save-3-line'}></i> {busy === 'save' ? 'Saving…' : 'Save image'}
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </section>
  )
}

// Full view of one library image: details, edit, change with AI, download, delete.
const ImageSheet = ({ image, categories, canManage, aiEnabled, notify, onClose, onChanged, onAdded, onDeleted }) => {
  const [mode, setMode] = useState('view') // view | edit | ai | delete
  const [title, setTitle] = useState(image.title)
  const [category, setCategory] = useState(image.category)
  const [instruction, setInstruction] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')

  const run = async (key, fn, failMsg) => {
    setBusy(key)
    try { await fn() } catch (e) { notify(errorMessage(e, failMsg), false) } finally { setBusy('') }
  }

  const saveDetails = () => run('edit', async () => {
    const { data } = await axios.patch(`${API_BASE}/ai-image/${image._id}`, { title, category })
    onChanged(data.image)
    setMode('view')
    notify('Changes saved', true)
  }, 'Could not save the changes')

  const aiEdit = () => {
    if (instruction.trim().length < 3) return notify('Say what to change', false)
    return run('ai', async () => {
      const { data } = await axios.post(`${API_BASE}/ai-image/generate`, { prompt: instruction, baseImageId: image._id, category: image.category })
      setPreview(data.image)
    }, 'Could not change the image')
  }

  const replaceImage = () => run('replace', async () => {
    const { data } = await axios.patch(`${API_BASE}/ai-image/${image._id}`, { image: preview, prompt: `${image.prompt}\nChanged: ${instruction.trim()}`.trim() })
    onChanged(data.image)
    setPreview(null); setInstruction(''); setMode('view')
    notify('Image replaced', true)
  }, 'Could not replace the image')

  const saveAsNew = () => run('new', async () => {
    const { data } = await axios.post(`${API_BASE}/ai-image`, {
      image: preview, category: image.category, title: `${image.title} (variation)`.slice(0, 120), prompt: `${image.prompt}\nChanged: ${instruction.trim()}`.trim(), style: image.style,
    })
    onAdded(data.image)
    setPreview(null); setInstruction(''); setMode('view')
    notify('Saved as a new image', true)
  }, 'Could not save the image')

  const remove = () => run('delete', async () => {
    await axios.delete(`${API_BASE}/ai-image/${image._id}`)
    onDeleted(image._id)
    notify('Image deleted', true)
  }, 'Could not delete the image')

  const shown = preview || image.imageUrl

  return createPortal(
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className='fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center' onClick={onClose}>
      <motion.div initial={{ y: 60 }} animate={{ y: 0 }} exit={{ y: 60 }} transition={{ duration: 0.25 }}
        onClick={(e) => e.stopPropagation()}
        role='dialog' aria-label={image.title}
        className='w-full md:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl bg-gradient-to-b from-[#F7D6F3] to-white px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]'>
        <div className='w-12 h-1.5 rounded-full bg-[#883bbc]/30 mx-auto mb-3 md:hidden'></div>
        <div className='flex items-start justify-between gap-2'>
          <div className='min-w-0'>
            <h2 className='text-xl font-bold leading-6 break-words'>{image.title}</h2>
            <span className='inline-block mt-1 px-2 py-0.5 rounded-full bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold'>{image.category}</span>
          </div>
          <button onClick={onClose} aria-label='Close' className='w-9 h-9 rounded-full bg-white/80 flex items-center justify-center shrink-0'><i className='ri-close-line text-xl'></i></button>
        </div>

        <div className='relative mt-3'>
          <a href={shown} target='_blank' rel='noreferrer'><img src={shown} alt={image.title} className='w-full rounded-xl shadow-lg' /></a>
          {preview && <span className='absolute top-2 left-2 px-2 py-1 rounded-full bg-[#883bbc] text-white text-xs font-bold'>New version — not saved yet</span>}
        </div>

        {mode === 'view' && (
          <>
            {image.prompt && <p className='text-sm mt-3 leading-5 whitespace-pre-line'><span className='font-bold'>Prompt: </span>{image.prompt}</p>}
            {image.style && <p className='text-sm mt-1'><span className='font-bold'>Style: </span>{image.style}</p>}
            <p className='text-xs font-semibold opacity-60 mt-2'>
              {image.createdByName ? `Created by ${image.createdByName} · ` : ''}{moment(image.createdAt).format('D MMM YYYY, h:mm a')}
            </p>
            <div className='grid grid-cols-2 gap-2 mt-4'>
              <a href={image.imageUrl} target='_blank' rel='noreferrer' className='py-2.5 rounded-lg border border-[#883bbc] text-[#883bbc] font-bold flex items-center justify-center gap-1'>
                <i className='ri-download-2-line'></i> Open / download
              </a>
              {canManage && (
                <>
                  <button onClick={() => setMode('edit')} className='py-2.5 rounded-lg border border-[#883bbc] text-[#883bbc] font-bold flex items-center justify-center gap-1'>
                    <i className='ri-edit-line'></i> Edit details
                  </button>
                  <button onClick={() => setMode('ai')} disabled={!aiEnabled} className='py-2.5 rounded-lg bg-[#883bbc] text-white font-bold flex items-center justify-center gap-1 disabled:opacity-50'>
                    <i className='ri-magic-line'></i> Change with AI
                  </button>
                  <button onClick={() => setMode('delete')} className='py-2.5 rounded-lg border border-red-300 text-red-500 font-bold flex items-center justify-center gap-1'>
                    <i className='ri-delete-bin-line'></i> Delete
                  </button>
                </>
              )}
            </div>
            {!canManage && <p className='text-xs font-semibold opacity-60 mt-3'>Only the person who created this image, an owner or a manager can change it.</p>}
          </>
        )}

        {mode === 'edit' && (
          <div className='flex flex-col gap-3 mt-4'>
            <label className='text-xs font-bold opacity-60'>Title
              <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} className={`${fieldCls} mt-1`} />
            </label>
            <div>
              <p className='text-xs font-bold opacity-60 mb-1'>Category</p>
              <AnimatedDropdown label='Choose a category' options={categories} selected={category} onSelect={setCategory} scrollable />
            </div>
            <div className='flex gap-2'>
              <button onClick={() => { setMode('view'); setTitle(image.title); setCategory(image.category) }} className='flex-1 py-2.5 rounded-lg border border-zinc-300 font-bold text-zinc-600'>Cancel</button>
              <button onClick={saveDetails} disabled={Boolean(busy) || !title.trim()} className='flex-[2] py-2.5 rounded-lg bg-[#883bbc] text-white font-bold disabled:opacity-60'>
                {busy === 'edit' ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        )}

        {mode === 'ai' && (
          <div className='flex flex-col gap-3 mt-4'>
            {busy === 'ai' && <Generating label='Changing your design…' />}
            <label className='text-xs font-bold opacity-60'>What should change?
              <textarea rows={2} maxLength={1000} value={instruction} onChange={(e) => setInstruction(e.target.value)}
                placeholder='e.g. Make the marble white with gold veins and add a diya on each side'
                className={`${fieldCls} mt-1 resize-none font-medium`} />
            </label>
            {!preview ? (
              <div className='flex gap-2'>
                <button onClick={() => { setMode('view'); setInstruction('') }} disabled={busy === 'ai'} className='flex-1 py-2.5 rounded-lg border border-zinc-300 font-bold text-zinc-600'>Cancel</button>
                <button onClick={aiEdit} disabled={Boolean(busy)} className='flex-[2] py-2.5 rounded-lg bg-[#883bbc] text-white font-bold flex items-center justify-center gap-1 disabled:opacity-60'>
                  <i className={busy === 'ai' ? 'ri-loader-4-line animate-spin' : 'ri-sparkling-2-line'}></i> {busy === 'ai' ? 'Working…' : 'Apply change'}
                </button>
              </div>
            ) : (
              <div className='grid grid-cols-2 gap-2'>
                <button onClick={replaceImage} disabled={Boolean(busy)} className='py-2.5 rounded-lg bg-[#883bbc] text-white font-bold disabled:opacity-60'>{busy === 'replace' ? 'Saving…' : 'Replace original'}</button>
                <button onClick={saveAsNew} disabled={Boolean(busy)} className='py-2.5 rounded-lg border border-[#883bbc] text-[#883bbc] font-bold disabled:opacity-60'>{busy === 'new' ? 'Saving…' : 'Save as new'}</button>
                <button onClick={aiEdit} disabled={Boolean(busy)} className='py-2.5 rounded-lg border border-[#883bbc]/40 text-[#883bbc] font-bold disabled:opacity-60'>Try again</button>
                <button onClick={() => setPreview(null)} disabled={Boolean(busy)} className='py-2.5 rounded-lg border border-zinc-300 font-bold text-zinc-600'>Discard</button>
              </div>
            )}
          </div>
        )}

        {mode === 'delete' && (
          <div className='mt-4 rounded-xl bg-red-50 border border-red-200 px-3 py-3'>
            <p className='font-bold text-red-600'>Delete this image?</p>
            <p className='text-sm text-red-600/80'>It is removed from the library for the whole team. This can't be undone.</p>
            <div className='flex gap-2 mt-3'>
              <button onClick={() => setMode('view')} className='flex-1 py-2.5 rounded-lg border border-zinc-300 bg-white font-bold text-zinc-600'>Keep it</button>
              <button onClick={remove} disabled={Boolean(busy)} className='flex-1 py-2.5 rounded-lg bg-red-500 text-white font-bold disabled:opacity-60'>{busy === 'delete' ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>,
    document.body
  )
}

const AdminAIAspiration = () => {
  const { admin, permissions } = useAdminMe()
  const [images, setImages] = useState([])
  const [categories, setCategories] = useState([])
  const [aiEnabled, setAiEnabled] = useState(true)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('All')
  const [openId, setOpenId] = useState(null)
  const [toast, setToast] = useState(null)
  const toastTimer = useRef(null)

  const notify = (message, ok) => {
    clearTimeout(toastTimer.current)
    setToast({ message, ok, id: Date.now() })
    toastTimer.current = setTimeout(() => setToast(null), 3000)
  }

  useEffect(() => {
    axios.get(`${API_BASE}/ai-image`)
      .then(({ data }) => {
        setImages(data.images || [])
        setCategories(data.categories || [])
        setAiEnabled(Boolean(data.aiEnabled))
      })
      .catch((e) => notify(errorMessage(e, 'Could not load the library'), false))
      .finally(() => setLoading(false))
    return () => clearTimeout(toastTimer.current)
  }, [])

  const counts = useMemo(() => images.reduce((m, i) => ({ ...m, [i.category]: (m[i.category] || 0) + 1 }), {}), [images])
  const filters = ['All', ...categories.filter((c) => counts[c])]
  const shown = filter === 'All' ? images : images.filter((i) => i.category === filter)
  const open = images.find((i) => i._id === openId)
  const canManage = (img) => Boolean(permissions.allProjects || (admin && String(img.createdBy) === String(admin._id)))

  const replace = (img) => setImages((list) => list.map((i) => (i._id === img._id ? img : i)))
  const add = (img) => setImages((list) => [img, ...list])

  // Keep the filter valid when the last image of a category moves or goes away.
  useEffect(() => {
    if (filter !== 'All' && !counts[filter]) setFilter('All')
  }, [counts, filter])

  return (
    <PageShell section='admin' title='AI ' titleWhite='Aspiration' subtitle='Picture design ideas with AI and keep the best ones for your clients.'>
      <Toast toast={toast} />

      <Generator categories={categories} aiEnabled={aiEnabled} notify={notify} onSaved={add} />

      <section className='mt-8'>
        <div className='flex items-end justify-between gap-2'>
          <h2 className='text-xl font-bold'>Library</h2>
          <p className='text-sm font-semibold opacity-60'>{images.length} image{images.length === 1 ? '' : 's'}</p>
        </div>

        {filters.length > 1 && (
          <div className='flex gap-1.5 overflow-x-auto mt-2 pb-1'>
            {filters.map((c) => (
              <button key={c} onClick={() => setFilter(c)}
                className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${filter === c ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/70 text-[#883bbc] border-[#883bbc]/30'}`}>
                {c} <span className='opacity-70'>{c === 'All' ? images.length : counts[c]}</span>
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className='grid grid-cols-2 md:grid-cols-3 gap-3 mt-3'>
            {[0, 1, 2, 3].map((i) => <div key={i} className='aspect-[4/3] rounded-xl bg-white/50 animate-pulse'></div>)}
          </div>
        ) : images.length === 0 ? (
          <div className={`${cardCls} mt-3 px-4 py-8 text-center`}>
            <i className='ri-image-ai-line text-4xl text-[#883bbc]'></i>
            <p className='font-bold mt-2'>No images yet</p>
            <p className='text-sm opacity-70'>Generate your first design idea above and save it here.</p>
          </div>
        ) : (
          <div className='grid grid-cols-2 md:grid-cols-3 gap-3 mt-3'>
            {shown.map((img) => (
              <motion.button layout key={img._id} onClick={() => setOpenId(img._id)}
                className='text-left rounded-xl overflow-hidden bg-white/80 border border-white shadow-md shadow-[#883bbc]/10'>
                <img src={img.imageUrl} alt={img.title} loading='lazy' className='w-full aspect-[4/3] object-cover bg-[#F7D6F3]' />
                <div className='px-2.5 py-2'>
                  <p className='font-bold text-sm leading-4 line-clamp-2'>{img.title}</p>
                  <p className='text-[11px] font-semibold text-[#883bbc] mt-1 truncate'>{img.category}</p>
                </div>
              </motion.button>
            ))}
          </div>
        )}
      </section>

      <AnimatePresence>
        {open && (
          <ImageSheet
            key={open._id}
            image={open}
            categories={categories}
            canManage={canManage(open)}
            aiEnabled={aiEnabled}
            notify={notify}
            onClose={() => setOpenId(null)}
            onChanged={replace}
            onAdded={(img) => { add(img); setOpenId(img._id) }}
            onDeleted={(id) => { setImages((list) => list.filter((i) => i._id !== id)); setOpenId(null) }}
          />
        )}
      </AnimatePresence>
    </PageShell>
  )
}

export default AdminAIAspiration
