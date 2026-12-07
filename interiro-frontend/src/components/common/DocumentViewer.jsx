import { lazy, Suspense, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import axios from 'axios'
import { Capacitor } from '@capacitor/core'
import { errorMessage } from '../../lib/http.js'

const PdfViewer = lazy(() => import('../../templates/PdfViewer'))

// Full-screen viewer for a PDF served by the API (quotation, invoice, receipt).
// The API authenticates with cookies, so the PDF is fetched with credentials.
// On the web a Download button saves the file; in the native app the viewer is enough.
const DocumentViewer = ({ url, title, filename, onClose }) => {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')

  const download = async () => {
    setDownloading(true)
    setError('')
    try {
      const { data } = await axios.get(url, { responseType: 'blob' })
      const href = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = href
      a.download = filename || 'document.pdf'
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(href), 5000)
    } catch (e) {
      setError(errorMessage(e, 'Download failed'))
    } finally {
      setDownloading(false)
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
        {!Capacitor.isNativePlatform() && (
          <button
            onClick={download}
            disabled={downloading}
            className='px-3 py-2 rounded-lg bg-[#883bbc] text-white text-sm font-bold flex items-center gap-1 disabled:opacity-60'
          >
            <i className={downloading ? 'ri-loader-4-line animate-spin' : 'ri-download-2-line'}></i> Download
          </button>
        )}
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
