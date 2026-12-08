import { lazy, Suspense, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import axios from 'axios'
import { Capacitor } from '@capacitor/core'
import { errorMessage } from '../../lib/http.js'

const PdfViewer = lazy(() => import('../../templates/PdfViewer'))

// The API renders every document as PDF, Excel or Word (`?format=`), from the same data.
const FORMATS = [
  { key: 'pdf', label: 'PDF', icon: 'ri-file-pdf-2-line', color: 'text-red-600' },
  { key: 'xlsx', label: 'Excel', icon: 'ri-file-excel-2-line', color: 'text-green-700' },
  { key: 'docx', label: 'Word', icon: 'ri-file-word-2-line', color: 'text-blue-700' },
]

const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result).split(',')[1])
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

// Full-screen viewer for a PDF served by the API (quotation, invoice, receipt).
// The API authenticates with cookies, so the file is fetched with credentials.
// Export saves it as PDF, Excel or Word: a download on the web, the share sheet in the native app
// (save to Files/Drive, open in Excel/Word, send on WhatsApp…).
const DocumentViewer = ({ url, title, filename, onClose }) => {
  const [busy, setBusy] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')
  const native = Capacitor.isNativePlatform()

  const exportAs = async (format) => {
    setMenuOpen(false)
    setBusy(format)
    setError('')
    const base = String(filename || title || 'document').replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
    const name = `${base}.${format}`
    try {
      const { data } = await axios.get(`${url}${url.includes('?') ? '&' : '?'}format=${format}`, { responseType: 'blob' })
      if (native) {
        const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
        const { uri } = await Filesystem.writeFile({ path: name, data: await blobToBase64(data), directory: Directory.Cache })
        try {
          await Share.share({ title: name, files: [uri], dialogTitle: `Save or send ${name}` })
        } catch (e) {
          if (!/cancel/i.test(e?.message || '')) throw e
        }
        return
      }
      const href = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = href
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(href), 5000)
    } catch (e) {
      setError(errorMessage(e, 'Export failed'))
    } finally {
      setBusy('')
    }
  }

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className='fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex flex-col'
    >
      <div className='flex items-center gap-2 px-4 py-3 bg-white/95 shadow'>
        <button onClick={onClose} aria-label='Close' className='w-9 h-9 rounded-full hover:bg-black/5 flex items-center justify-center'>
          <i className='ri-arrow-left-line text-xl'></i>
        </button>
        <p className='flex-1 font-bold truncate'>{title}</p>
        <div className='relative shrink-0'>
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            disabled={Boolean(busy)}
            aria-haspopup='menu'
            aria-expanded={menuOpen}
            className='px-3 py-2 rounded-lg bg-[#883bbc] text-white text-sm font-bold flex items-center gap-1 disabled:opacity-60'
          >
            <i className={busy ? 'ri-loader-4-line animate-spin' : native ? 'ri-share-forward-line' : 'ri-download-2-line'}></i>
            {native ? 'Export' : 'Download'}
            <i className={`ri-arrow-down-s-line transition-transform ${menuOpen ? 'rotate-180' : ''}`}></i>
          </button>
          <AnimatePresence>
            {menuOpen && (
              <>
                <div className='fixed inset-0 z-10' onClick={() => setMenuOpen(false)} />
                <motion.div
                  role='menu'
                  initial={{ opacity: 0, y: -6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.15 }}
                  className='absolute right-0 top-full mt-2 z-20 w-48 rounded-2xl bg-white shadow-xl shadow-[#883bbc]/20 border border-[#883bbc]/15 overflow-hidden'
                >
                  <p className='px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide opacity-50'>{native ? 'Save or share as' : 'Download as'}</p>
                  {FORMATS.map((f) => (
                    <button
                      key={f.key}
                      role='menuitem'
                      onClick={() => exportAs(f.key)}
                      className='w-full px-4 py-2.5 flex items-center gap-3 text-sm font-semibold hover:bg-[#F7D6F3]/50 border-t border-[#883bbc]/10 first-of-type:border-0'
                    >
                      <i className={`${f.icon} ${f.color} text-lg`}></i>
                      <span className='flex-1 text-left'>{f.label}</span>
                      <span className='text-[11px] font-mono opacity-40'>.{f.key}</span>
                    </button>
                  ))}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>
      {error && <p className='bg-red-50 text-red-600 text-sm font-semibold px-4 py-2'>{error}</p>}
      <div className='flex-1 overflow-y-auto px-3 py-4'>
        <div className='max-w-3xl mx-auto'>
          <Suspense fallback={<div className='text-center text-white py-20'><i className='ri-loader-4-line animate-spin text-3xl'></i></div>}>
            <PdfViewer pdfUrl={url} withCredentials loadingLabel='Preparing document…' />
          </Suspense>
        </div>
      </div>
    </motion.div>,
    document.body
  )
}

export default DocumentViewer
