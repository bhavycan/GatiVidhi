import moment from "moment";
import { AnimatePresence, motion } from "motion/react";
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API_BASE } from '../config.js'
import { clearSystemNotifications, onNotificationsChanged } from '../lib/push.js'

const TYPE_STYLES = {
  update:   { icon: 'ri-refresh-line',           color: 'bg-[#883bbc] text-white',  label: 'Update',   path: '/user/update' },
  task:     { icon: 'ri-task-line',               color: 'bg-blue-500 text-white',   label: 'Task',     path: '/user/projectview' },
  ticket:   { icon: 'ri-ticket-line',             color: 'bg-green-500 text-white',  label: 'Ticket',   path: '/user/ticket' },
  report:   { icon: 'ri-file-text-line',          color: 'bg-orange-400 text-white', label: 'Report',   path: '/user/report' },
  approval: { icon: 'ri-checkbox-circle-line',    color: 'bg-amber-500 text-white',  label: 'Approval', path: '/user/approval' },
  payment:  { icon: 'ri-money-rupee-circle-line', color: 'bg-emerald-500 text-white', label: 'Payment', path: '/user/payments' },
  quotation:{ icon: 'ri-file-list-3-line',        color: 'bg-pink-500 text-white',   label: 'Quotation', path: '/user/quotations' },
}

const Notification = ({ state, onClear }) => {
  const { isNotification, setNotification } = state;
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);

  const date = moment().format('LL');
  const day = moment().format('dddd');

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await axios.get(`${API_BASE}/project/notifications`, { withCredentials: true });
        setNotifications(data?.notifications || []);
      } catch {
        // panel simply shows "No updates" when the request fails
      } finally { setLoading(false); }
    };
    load();
    // A push arrived while the panel is open: show it here too.
    return onNotificationsChanged(load);
  }, []);

  // Notifications are removed server-side by id (the list is shown newest-first,
  // so positions do not match the stored order).
  const deleteNotification = (id) => {
    if (!id) return;
    axios.delete(`${API_BASE}/project/notifications/${id}`, { withCredentials: true }).catch(() => {});
  };

  useEffect(() => {
    if (!loading && notifications.length === 0) {
      const timer = setTimeout(() => setNotification(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [notifications, loading, setNotification]);

  const closePanel = (remaining) => {
    if (onClear) onClear(remaining ?? notifications.length);
    setNotification(false);
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await axios.post(`${API_BASE}/project/notifications/clear`, {}, { withCredentials: true });
      setNotifications([]);
      clearSystemNotifications('user');
      closePanel(0);
    } catch {
      setClearing(false);
    }
  };

  // Also takes the matching notification off the phone once no in-app entry with its tag is left.
  const handleRemove = (item) => {
    const rest = notifications.filter(n => n !== item);
    setNotifications(rest);
    deleteNotification(item._id);
    if (item.tag && !rest.some(n => n.tag === item.tag)) clearSystemNotifications('user', item.tag);
  };

  // Tapping a notification opens the related screen and dismisses it.
  const handleNotifClick = (item) => {
    const path = item.url || TYPE_STYLES[item.type]?.path;
    handleRemove(item);
    if (onClear) onClear(Math.max(notifications.length - 1, 0));
    setNotification(false);
    if (path) navigate(path);
  };

  const handleMainDrag = (e, info) => {
    if (info.offset.y < -10 && Math.abs(info.offset.x) < Math.abs(info.offset.y)) {
      closePanel();
    }
  };

  const handleDragEnd = (item, info) => {
    if (info.offset.x > 60 && info.offset.x > Math.abs(info.offset.y)) {
      handleRemove(item);
    }
  };

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={() => closePanel()}
      transition={{ duration: 0.2 }}
      style={{ pointerEvents: isNotification ? 'auto' : 'none' }}
      className="fixed inset-0 z-50 w-screen h-screen bg-gradient-to-tr from-[#F7D6F3] to-transparent flex justify-center items-start bg-opacity-90"
    >
      <motion.div
        drag="y"
        dragConstraints={{ top: -100, bottom: 0 }}
        dragDirectionLock
        dragElastic={0.1}
        onDragEnd={(e, info) => handleMainDrag(e, info)}
        initial={{ opacity: 0, y: -100 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -100 }}
        transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-h-fit pt-[10%] rounded-lg px-3 py-3 backdrop-blur-lg"
      >
        {/* Header */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.1, ease: "easeIn" }}
          className="title w-full pb-[5%] border-b-2 border-white font-semibold"
        >
          <h1 className="text-4xl">
            Your <span className="inline-block text-white">Notifications</span>.
          </h1>
          <h3 className="opacity-80 font-bold">Tap one to open it, swipe right to dismiss.</h3>
          <div className="date flex mt-[2%] items-center w-[50%] gap-[5%]">
            <div className="icon w-[12vw] h-[12vw] rounded-full bg-[#883bbc] items-center justify-center flex">
              <i className="ri-calendar-2-line text-3xl text-white opacity-90"></i>
            </div>
            <div className="date leading-5 w-[70%] font-bold">
              <h4>{date}</h4>
              <h4>{day}</h4>
            </div>
          </div>
        </motion.div>

        {/* Content */}
        {!clearing && (
          <motion.div layout className="noti-container w-full mt-[2%]">
            <motion.div className="noti-area w-full overflow-y-scroll max-h-[40vh]">

              {loading && (
                <div className="flex items-center justify-center py-6">
                  <i className="ri-loader-4-line animate-spin text-2xl text-[#883bbc]"></i>
                </div>
              )}

              <AnimatePresence mode="popLayout">
                {!loading && notifications.map((item, index) => {
                  const style = TYPE_STYLES[item.type] || TYPE_STYLES.update;
                  return (
                    <motion.div
                      key={item._id || index}
                      layout
                      initial={{ scale: 0.8, y: 50, opacity: 0.8 }}
                      whileInView={{ scale: 1, y: 0, opacity: 1 }}
                      exit={{ opacity: 0, x: 100, transition: { duration: 0.2 } }}
                      drag
                      dragDirectionLock
                      dragConstraints={{ top: 0, left: 0, right: 100, bottom: 0 }}
                      onDragEnd={(e, info) => handleDragEnd(item, info)}
                      onClick={() => handleNotifClick(item)}
                      transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
                      className="w-full mb-[2%] px-3 py-3 rounded-lg bg-white/50 flex items-center gap-3 cursor-pointer"
                    >
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${style.color}`}>
                        <i className={`${style.icon} text-lg`}></i>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-mono opacity-50 capitalize">{style.label}</p>
                        <p className="font-semibold text-sm leading-snug">{item.message}</p>
                        <p className="text-xs opacity-50 mt-[2px]">{moment(item.createdAt).fromNow()}</p>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

            </motion.div>

            {!loading && (
              notifications.length > 0 ? (
                <div className="w-full h-[6vh] mt-[5%] flex items-center justify-end">
                  <motion.div
                    onClick={handleClear}
                    whileTap={{ scale: 0.9, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="w-[50%] flex items-center justify-center rounded-md h-full bg-[#883bbc] text-white cursor-pointer"
                  >
                    <h2 className="text-lg font-semibold">Clear all</h2>
                  </motion.div>
                </div>
              ) : (
                <div className="w-full h-[7%] mt-[5%] font-semibold text-2xl opacity-80 text-white flex items-center justify-center">
                  <h2>You're all caught up</h2>
                </div>
              )
            )}
          </motion.div>
        )}
      </motion.div>
    </motion.div>,
    document.body
  );
};

export default Notification;
