import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'

// The app's own dropdown (used instead of the phone's native <select> picker).
// Default: full-width pill whose list opens below and pushes the content down.
// `compact`: small field (pass its look in `buttonClassName`) whose list floats over the content,
// for tight rows such as a quotation line's Unit. Its list is portalled to <body> (fixed position),
// so cards with their own stacking context (backdrop-blur) can't paint over it.
const AnimatedDropdown = ({
  label, options, selected, onSelect, renderOption, renderSelected, scrollable, disabled, icon, compact, buttonClassName, ariaLabel,
}) => {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState(null)
  const triggerRef = useRef(null)
  const listRef = useRef(null)

  // Compact list: place it under the field (or above when there is no room), close on scroll/resize.
  useEffect(() => {
    if (!compact || !open) return
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) {
      const below = window.innerHeight - rect.bottom
      const up = below < 220 && rect.top > below
      setPlace({ left: rect.left, minWidth: rect.width, ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }) })
    }
    const close = (e) => {
      if (e?.type === 'scroll' && listRef.current?.contains(e.target)) return
      setOpen(false)
    }
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [compact, open])

  const handleSelect = (item) => {
    onSelect(item)
    setOpen(false)
  }

  const trigger = compact
    ? `${buttonClassName || ''} w-full flex items-center justify-between gap-1`
    : 'w-full text-base font-semibold bg-gradient-to-tl from-[#F7D6F3] to-transparent border border-[#883bbc] rounded-full px-4 py-2 flex items-center justify-between gap-2'

  const list = (
    <div className={scrollable || compact ? 'max-h-48 overflow-y-auto' : ''}>
      {options.length === 0 && (
        <p className='px-4 py-2 text-sm opacity-60 font-semibold'>No options found</p>
      )}
      {options.map((item, i) => (
        <motion.div
          key={i}
          role='option'
          aria-selected={item === selected}
          onClick={() => handleSelect(item)}
          className={`w-full cursor-pointer border-b border-[#883bbc]/30 last:border-0 ${compact ? `px-3 py-2 hover:bg-[#F7D6F3]/50 ${item === selected ? 'bg-[#F7D6F3]/60 text-[#883bbc]' : ''}` : 'px-4 py-2 hover:bg-white/40'}`}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * (compact ? 0.03 : 0.06), duration: 0.2 }}
        >
          {renderOption ? renderOption(item) : <p className={`font-semibold ${compact ? 'text-sm' : 'text-base'}`}>{item}</p>}
        </motion.div>
      ))}
    </div>
  )

  return (
    <motion.div layout={!compact} className={`w-full ${compact ? 'relative min-w-0' : ''}`}>
      <motion.div
        ref={triggerRef}
        layout={!compact}
        role='button'
        aria-label={ariaLabel}
        aria-haspopup='listbox'
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && setOpen(!open)}
        className={`${trigger} ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span className='flex items-center gap-2 min-w-0'>
          {icon && <i className={`${icon} text-[#883bbc] shrink-0`}></i>}
          <span className={`min-w-0 truncate ${selected ? '' : 'opacity-60'}`}>{selected ? (renderSelected ? renderSelected(selected) : selected) : label}</span>
        </span>
        <motion.i
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className={`${disabled ? 'ri-lock-line' : 'ri-arrow-down-s-line'} shrink-0`}
        />
      </motion.div>

      <AnimatePresence>
        {open && !disabled && !compact && (
          <motion.div
            role='listbox'
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className='w-full backdrop-blur-sm overflow-hidden rounded-b-lg border border-t-0 border-[#883bbc] bg-white/60'
          >
            {list}
          </motion.div>
        )}
      </AnimatePresence>
      {compact && createPortal(
        <AnimatePresence>
          {open && !disabled && place && (
            <>
              <div className='fixed inset-0 z-[90]' onClick={() => setOpen(false)} />
              <motion.div
                ref={listRef}
                role='listbox'
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                style={place}
                className='fixed z-[91] w-max max-w-[12rem] rounded-xl overflow-hidden border border-[#883bbc]/30 bg-white shadow-xl shadow-[#883bbc]/15'
              >
                {list}
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}
    </motion.div>
  )
}

export default AnimatedDropdown
