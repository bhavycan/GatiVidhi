import { motion } from "motion/react";
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API_BASE } from '../config.js'
import { useAdminMsg } from '../context/AdminMsgContext.jsx'
import { useAdminMe, clearAdminMe, ROLE_LABELS } from '../lib/adminMe.js'
import { disablePushOnLogout } from '../lib/push.js'
import { onBack } from '../lib/backButton.js'
import { Avatar } from '../components/common/Avatar.jsx'

const AdminNavbar = ({ value }) => {
  const { setOpen } = value;
  const navigate = useNavigate();
  const { count: msgCount } = useAdminMsg()

  // Android back closes the menu first.
  useEffect(() => onBack(() => { setOpen(false); return true; }), [setOpen]);
  const { admin, permissions } = useAdminMe()

  const menuItems = [
    { label: "Dashboard",  icon: "ri-dashboard-line",       path: "/admin/profile" },
    { label: "My Profile", icon: "ri-user-settings-line",   path: "/admin/account" },
  ];

  // `needs` = the permission a role must have to see the screen (see lib/adminMe.js).
  const actionItems = [
    { label: "Updates",  icon: "ri-refresh-line",         path: "/admin/updates" },
    { label: "Task",     icon: "ri-task-line",            path: "/admin/task" },
    { label: "Chat",     icon: "ri-chat-3-line",          path: "/admin/chat" },
    { label: "Tickets",  icon: "ri-ticket-2-line",        path: "/admin/tickets" },
    { label: "Reports",  icon: "ri-file-chart-line",      path: "/admin/report" },
    { label: "Quotations", icon: "ri-file-list-3-line",   path: "/admin/quotations" },
    { label: "Client",   icon: "ri-user-add-line",        path: "/admin/client", needs: "manageClients" },
    { label: "Project",  icon: "ri-folder-add-line",      path: "/admin/project" },
    { label: "Notes",    icon: "ri-sticky-note-line",     path: "/admin/notes" },
    { label: "Templates", icon: "ri-layout-3-line",        path: "/admin/templates" },
    { label: "Material",  icon: "ri-hammer-line",           path: "/admin/material" },
    { label: "Workers",   icon: "ri-user-settings-line",    path: "/admin/worker", needs: "manageWorkers" },
    { label: "Approvals", icon: "ri-checkbox-circle-line",  path: "/admin/approval" },
    { label: "Payments",  icon: "ri-money-rupee-circle-line", path: "/admin/payments", needs: "finance" },
    { label: "Budget",    icon: "ri-scales-3-line",         path: "/admin/budget", needs: "finance" },
    { label: "Purchases", icon: "ri-shopping-cart-2-line",  path: "/admin/purchases", needs: "finance" },
    { label: "AR Designs", icon: "ri-box-3-line", path: "/admin/ar" },
    { label: "AI Aspiration", icon: "ri-magic-line", path: "/admin/ai-aspiration" },
    { label: "Team",      icon: "ri-team-line",             path: "/admin/team", needs: "allProjects" },
  ].filter((item) => !item.needs || permissions[item.needs]);

  const handleNav = (path) => {
    if (!path) return;
    setOpen(false);
    navigate(path);
  };

  const handleLogout = async () => {
    await disablePushOnLogout('admin');
    clearAdminMe();
    try {
      await axios.post(`${API_BASE}/admin/logout`, {}, { withCredentials: true });
    } catch {
      // proceed regardless
    }
    setOpen(false);
    navigate("/admin/login");
  };

  useEffect(() => {
    const handleClick = (event) => {
      if (
        !event.target.closest(".admin-menu") &&
        !event.target.closest(".admin-menuicon")
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, x: 50 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2 }}
      exit={{ opacity: 0, x: 50 }}
      className="w-full right-0 backdrop-blur-sm h-full z-50 absolute"
    >
      <div className="w-full -bottom-[5%] pointer-events-none absolute z-20">
        <img
          className="w-full h-full object-contain"
          src="/GIF/butterflies.gif"
          alt=""
        />
      </div>

      {/* Sidebar */}
      <motion.div className="admin-menu w-[75%] sm:w-[55%] md:w-[35%] lg:w-[25%] h-full relative flex flex-col bg-gradient-to-br from-[#F7D6F3] to-transparent bg-black/30 ml-auto overflow-y-auto">
        <div className="menu-title w-full text-4xl font-semibold text-white pb-2 border-b-2 px-3 pt-4 shrink-0">
          <h1>Admin</h1>
          <h1 className="bg-white/50 w-fit text-black px-1">Panel</h1>
          {admin && (
            <p className="text-sm font-semibold mt-2 flex items-center gap-2 flex-wrap">
              <Avatar url={admin.avatarUrl} name={admin.name} size={28}/>
              <span className="truncate max-w-[55%]">{admin.name}</span>
              <span className="text-[10px] uppercase tracking-wide font-bold bg-white/80 text-[#883bbc] px-2 py-0.5 rounded-full">
                {ROLE_LABELS[admin.teamRole] || 'Team'}
              </span>
            </p>
          )}
        </div>

        {/* Main nav */}
        <div className="part-1 w-full mt-[10%] pb-[10%] border-b-2 border-white px-3">
          <h2 className="w-full font-semibold opacity-80 text-xl">Overview</h2>
          <div className="tags w-full flex flex-col items-center justify-center mt-[2%]">
            {menuItems.map((item, index) => (
              <div
                key={index}
                onClick={() => handleNav(item.path)}
                className={`w-full px-[5%] py-[4%] bg-white/50 mt-[2%] rounded-lg transition-colors flex items-center gap-3
                  ${item.path ? "cursor-pointer hover:bg-white/70" : "cursor-not-allowed opacity-50"}`}
              >
                <i className={`${item.icon} text-lg text-[#883bbc]`}></i>
                <h1 className="text-base font-bold">{item.label}</h1>
              </div>
            ))}
          </div>
        </div>

        {/* Action nav */}
        <div className="part-2 w-full mt-[5%] pb-[10%] border-b-2 border-white px-3">
          <h2 className="w-full font-semibold opacity-80 text-xl">Manage</h2>
          <div className="tags w-full flex flex-col items-center justify-center mt-[2%]">
            {actionItems.map((item, index) => (
              <div
                key={index}
                onClick={() => handleNav(item.path)}
                className={`w-full px-[5%] py-[4%] bg-white/50 mt-[2%] rounded-lg transition-colors flex items-center gap-3
                  ${item.path ? "cursor-pointer hover:bg-white/70" : "cursor-not-allowed opacity-50"}`}
              >
                <i className={`${item.icon} text-lg text-[#883bbc]`}></i>
                <h1 className="text-base font-bold flex-1">{item.label}</h1>
                {item.label === 'Chat' && msgCount > 0 && (
                  <span className="bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-5 text-center leading-4">
                    {msgCount > 99 ? '99+' : msgCount}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Logout */}
        <div className="w-full px-3 mb-4">
          <div
            onClick={handleLogout}
            className="w-full px-[5%] py-[4%] bg-white/50 mt-[5%] rounded-lg cursor-pointer hover:bg-white/70 transition-colors flex items-center gap-3"
          >
            <i className="ri-logout-box-r-line text-lg text-[#883bbc]"></i>
            <h1 className="text-base font-bold">Log out</h1>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default AdminNavbar;
