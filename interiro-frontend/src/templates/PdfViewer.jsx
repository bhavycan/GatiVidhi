import { useEffect, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

// pdf.js parses PDFs in a web worker; Vite bundles the worker file and gives us its URL.
pdfjs.GlobalWorkerOptions.workerSrc = workerSrc

const Spinner = ({ label }) => (
  <div className='w-full min-h-[30vh] flex flex-col items-center justify-center gap-2 opacity-70'>
    <i className='ri-loader-4-line animate-spin text-3xl text-[#883bbc]'></i>
    <p className='text-sm font-semibold'>{label}</p>
  </div>
)

// Renders every page of a PDF at the width of its container.
const PdfViewer = ({ pdfUrl }) => {
  const containerRef = useRef(null)
  const [width, setWidth] = useState(0)
  const [numPages, setNumPages] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  if (!pdfUrl) return null

  if (failed) {
    return (
      <div className='w-full min-h-[20vh] rounded-lg bg-gradient-to-br from-[#F7D6F3] to-transparent flex flex-col items-center justify-center gap-2 px-4 text-center'>
        <i className='ri-file-pdf-2-line text-3xl text-[#883bbc]'></i>
        <p className='text-sm font-semibold opacity-70'>The design preview could not be loaded here.</p>
        <a href={pdfUrl} target='_blank' rel='noopener noreferrer' className='text-sm font-bold text-[#883bbc] underline'>
          Open the PDF instead
        </a>
      </div>
    )
  }

  return (
    <div ref={containerRef} className='w-full'>
      <Document
        file={pdfUrl}
        onLoadSuccess={({ numPages: pages }) => setNumPages(pages)}
        onLoadError={() => setFailed(true)}
        loading={<Spinner label='Loading design…' />}
      >
        {width > 0 &&
          Array.from({ length: numPages }, (_, index) => (
            <div key={index} className='mb-3 rounded-lg overflow-hidden shadow-lg border border-[#883bbc]/20 bg-white'>
              <Page
                pageNumber={index + 1}
                width={width}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                loading={<Spinner label={`Loading page ${index + 1}…`} />}
              />
            </div>
          ))}
      </Document>
      {numPages > 1 && (
        <p className='text-xs font-semibold opacity-50 text-center'>{numPages} pages</p>
      )}
    </div>
  )
}

export default PdfViewer
