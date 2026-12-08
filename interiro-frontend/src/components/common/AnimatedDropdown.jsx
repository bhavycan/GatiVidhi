import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'

// The app's own dropdown (used instead of the phone's native <select> picker).
const AnimatedDropdown = ({ label, options, selected, onSelect, renderOption, renderSelected, scrollable, disabled }) => {
  const [open, setOpen] = useState(false)

  const handleSelect = (item) => {
    onSelect(item)
    setOpen(false)
  }

  return (
    <motion.div layout className='w-full'>
      <motion.div
        layout
        role='button'
        aria-expanded={open}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && setOpen(!open)}
        className={`w-full text-base font-semibold bg-gradient-to-tl from-[#F7D6F3] to-transparent border border-[#883bbc] rounded-full px-4 py-2 flex items-center justify-between gap-2 ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span className={`min-w-0 truncate ${selected ? '' : 'opacity-60'}`}>{selected ? (renderSelected ? renderSelected(selected) : selected) : label}</span>
        <motion.i
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2 }}
          className={`${disabled ? 'ri-lock-line' : 'ri-arrow-down-s-line'} shrink-0`}
        />
      </motion.div>

      <AnimatePresence>
        {open && !disabled && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className='w-full backdrop-blur-sm overflow-hidden rounded-b-lg border border-t-0 border-[#883bbc] bg-white/60'
          >
            <div className={scrollable ? 'max-h-48 overflow-y-auto' : ''}>
              {options.length === 0 && (
                <p className='px-4 py-2 text-sm opacity-60 font-semibold'>No options found</p>
              )}
              {options.map((item, i) => (
                <motion.div
                  key={i}
                  onClick={() => handleSelect(item)}
                  className='w-full px-4 py-2 cursor-pointer hover:bg-white/40 border-b border-[#883bbc]/30 last:border-0'
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.06, duration: 0.2 }}
                >
                  {renderOption ? renderOption(item) : <p className='font-semibold text-base'>{item}</p>}
                </motion.div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

export default AnimatedDropdown
