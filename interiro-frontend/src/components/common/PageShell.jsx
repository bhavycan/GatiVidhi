import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import Butterfly from '../../templates/Butterfly'
import AdminNavbar from '../../templates/AdminNavbar'
import Navbar from '../../templates/Navbar'

// The standard page frame shared by admin and client screens: menu button + slide-in
// menu, background with butterflies, split-colour title, subtitle and a scrolling column.
const PageShell = ({ section = 'admin', title, titleWhite, subtitle, actions, children }) => {
  const parent = useRef(null)
  const [isopen, setOpen] = useState(false)
  const isAdmin = section === 'admin'

  return (
    <div className='w-screen h-screen relative overflow-hidden'>
      <nav className='z-10 fixed mt-[10%] right-4 md:top-6 md:right-8'>
        <motion.div
          onClick={() => setOpen(!isopen)}
          role='button'
          aria-label='Open menu'
          className={`${isAdmin ? 'admin-menuicon' : 'menuicon'} w-10 h-10 md:w-12 md:h-12 items-center justify-center flex cursor-pointer`}
        >
          <i className='ri-menu-fill text-3xl text-white opacity-90'></i>
        </motion.div>
      </nav>

      <AnimatePresence mode='wait'>
        {isopen && (isAdmin ? <AdminNavbar value={{ isopen, setOpen }} /> : <Navbar value={{ isopen, setOpen }} />)}
      </AnimatePresence>

      <section className='overflow-hidden -z-10'>
        <figure className='w-screen h-full absolute'>
          <img className='w-full h-full object-cover' src='/images/background.png' alt='' />
        </figure>
        <Butterfly parent={parent} x={6} y={9} />
      </section>

      <main ref={parent} className='w-full h-full px-[8%] pt-[4%] relative overflow-y-auto overflow-x-hidden'>
        <div className='max-w-3xl w-full mx-auto pb-16'>
          <header>
            <div className='title w-full text-4xl md:text-5xl font-semibold tracking-tight mt-[6%] flex'>
              <h1>{title}</h1>
              <h1 className='text-white'>{titleWhite}</h1>
            </div>
            <div className='subtitle w-full mt-[2%] font-semibold text-md opacity-70 leading-5 pl-[1%] flex items-end justify-between gap-3'>
              <h4 className='w-[70%] border-b-2 pb-[6%] border-white'>{subtitle}</h4>
              {actions}
            </div>
          </header>
          {children}
        </div>
      </main>
    </div>
  )
}

export default PageShell
