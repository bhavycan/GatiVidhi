import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom';
import CustomButton from './CustomButton';

const PRIORITY_STYLES = {
  high:   { badge: 'bg-red-100 text-red-600 border border-red-300',    label: 'High Priority' },
  medium: { badge: 'bg-yellow-100 text-yellow-600 border border-yellow-300', label: 'Medium Priority' },
  low:    { badge: 'bg-green-100 text-green-600 border border-green-300',   label: 'Low Priority' },
}

const formatDate = (date) => {
  if (!date) return '—'
  return new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}

const TicketInfo = ({ setTicketDetail, openTicketDetail, ticketData }) => {

    const navigate = useNavigate()
    const [isTicketOpen, setTicketOpen] = useState(true);
    const [popMessage, setPopMessage] = useState('')
    const [popVisible, setPopVisible] = useState(false)

    const priorityStyle = PRIORITY_STYLES[ticketData.priorityLevel] || PRIORITY_STYLES.medium

    // Tickets older than 2 days without a resolution can be "reminded" from the support chat.
    const isOverdue = (Date.now() - new Date(ticketData.receivedDate)) / (1000 * 60 * 60 * 24) > 2

    const openChatAboutTicket = () => {
        setTicketDetail(false)
        navigate('/user/support', {
            state: {
                ticket: { ticketId: ticketData._id, note: ticketData.note },
                draft: isOverdue ? 'Hi, could you please share an update on this ticket?' : '',
            },
        })
    }

    useEffect(() => {
        if (isTicketOpen && openTicketDetail) {
            setPopMessage("Ticket")
            setPopVisible(true)
        } else {
            setPopVisible(false)
        }
        return () => setPopVisible(false)
    }, [isTicketOpen, openTicketDetail])

    const handleDrag = (_e, info) => {
        if (Math.abs(info.offset.y) > Math.abs(info.offset.x)) {
            if (info.offset.y > 5) {
                setTicketOpen(false);
                setTicketDetail(false)
            }
        }
    }

  return (
    <div className='w-screen h-screen fixed inset-0 z-10 overflow-hidden'>

      {/* CustomButton popcard */}
      <AnimatePresence>
        {popVisible && (
          <motion.div
            initial={{ opacity: 0, scaleY: 0 }}
            key={popMessage}
            animate={{ opacity: 1, scaleY: 1, transformOrigin: "top" }}
            transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
            exit={{ opacity: 0, scaleY: 0 }}
            className='w-[80%] h-14 rounded-lg to-transparent absolute z-20 top-0 left-0'
          >
            <CustomButton message={popMessage} />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isTicketOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => { setTicketOpen(false); setTicketDetail(false) }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className='absolute inset-0 px-4 bg-gradient-to-tr from-[#F7D6F3] to-transparent flex justify-center items-end bg-opacity-90 backdrop-blur-xs'
          >

            <motion.div
              initial={{ y: 100 }}
              animate={{ y: 0 }}
              drag="y"
              dragConstraints={{ top: 0, left: 0, right: 0, bottom: 250 }}
              dragElastic={0}
              onDragEnd={(_e, info) => handleDrag(_e, info)}
              exit={{ y: 100 }}
              onClick={(e) => e.stopPropagation()}
              transition={{ duration: 0.2, ease: "easeInOut" }}
              className="Ticket-box w-[100%] px-4 py-5 min-h-[45%] border-t-2 border-l-2 border-r-2 border-[#883bbc] backdrop-blur-sm rounded-t-4xl overflow-y-auto"
            >
              {/* Header */}
              <div className="title w-full pb-[5%] border-b-2 border-white font-semibold">
                <h1 className='text-5xl'>Your <span className='inline-block text-white'>Ticket</span>.</h1>
                <h3 className='opacity-80 mt-[2%] font-bold text-base'>Received on {formatDate(ticketData.receivedDate)}</h3>
              </div>

              {/* Priority badge */}
              <div className='mt-[4%]'>
                <span className={`text-sm font-semibold px-3 py-1 rounded-full capitalize ${priorityStyle.badge}`}>
                  {priorityStyle.label}
                </span>
              </div>

              {/* Note */}
              <div className="w-full border border-white/60 mt-[4%] rounded-md min-h-[18vh] px-3 py-3 bg-white/20">
                <p className='font-semibold text-lg leading-relaxed'>{ticketData.note}</p>
              </div>

              {/* Action button */}
              <div className='mt-[4%] pb-2'>
                {ticketData.resolved ? (
                  <motion.div className='rounded-md bg-green-100 text-green-600 border border-green-300 px-2 py-3 w-full flex text-lg font-semibold justify-center items-center gap-2'>
                    <i className='ri-checkbox-circle-fill'></i> Resolved
                  </motion.div>
                ) : (
                  <div className='flex flex-col gap-2'>
                    <div className='rounded-md text-[#883bbc] bg-white/60 border border-[#883bbc]/40 px-2 py-2 w-full flex text-base font-semibold justify-center items-center gap-2'>
                      <i className='ri-time-line'></i> {isOverdue ? 'Waiting for more than 2 days' : 'Active — our team is on it'}
                    </div>
                    <motion.div
                      whileTap={{ scale: 0.95 }}
                      transition={{ duration: 0.2 }}
                      onClick={openChatAboutTicket}
                      className='rounded-md text-white bg-[#883bbc] px-2 py-3 w-full flex text-lg font-semibold justify-center items-center gap-2 cursor-pointer'
                    >
                      <i className={isOverdue ? 'ri-notification-3-line' : 'ri-chat-3-line'}></i>
                      {isOverdue ? 'Remind the team' : 'Chat about this ticket'}
                    </motion.div>
                  </div>
                )}
              </div>
            </motion.div>

          </motion.div>
        )}
      </AnimatePresence>

    </div>
  )
}

export default TicketInfo
