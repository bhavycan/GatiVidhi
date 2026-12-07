import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import moment from 'moment'
import axios from 'axios'
import PageShell from '../common/PageShell.jsx'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'
import { useAdminMe, ROLE_LABELS } from '../../lib/adminMe.js'
import { usePopcard } from '../../context/PopCardContext.jsx'
import { BRAND } from '../../brand.js'

const ROLE_HELP = {
  designer: 'Only the projects you assign: updates, tasks, approvals, chat, tickets and quotations.',
  manager: 'Every project, plus clients, workers, payments and invoices. Cannot change the team.',
  owner: 'Everything, including the team, finance and every project.',
}
const ROLE_STYLE = {
  owner: 'bg-[#883bbc] text-white',
  manager: 'bg-amber-100 text-amber-800',
  designer: 'bg-sky-100 text-sky-800',
}

const inputCls = 'w-full rounded-xl border border-[#883bbc]/30 bg-white/80 px-3 py-2.5 text-sm font-semibold outline-none focus:border-[#883bbc]'

const RoleBadge = ({ role }) => (
  <span className={`text-[10px] uppercase tracking-wide font-bold px-2 py-0.5 rounded-full ${ROLE_STYLE[role] || ROLE_STYLE.designer}`}>
    {ROLE_LABELS[role] || role}
  </span>
)

const RolePicker = ({ value, onChange, disabled }) => (
  <div className='grid grid-cols-3 gap-2'>
    {['designer', 'manager', 'owner'].map((role) => (
      <button
        type='button'
        key={role}
        disabled={disabled}
        onClick={() => onChange(role)}
        className={`rounded-xl px-2 py-2 text-xs font-bold border transition-colors disabled:opacity-50 ${value === role ? 'bg-[#883bbc] text-white border-[#883bbc]' : 'bg-white/70 border-[#883bbc]/25 text-[#883bbc]'}`}
      >
        {ROLE_LABELS[role]}
      </button>
    ))}
  </div>
)

// Shown when the login email could not be sent: the owner shares the details by hand.
const CredentialsCard = ({ creds, onClose }) => {
  const text = `${BRAND.appName} login\nLink: ${window.location.origin}/#/admin/login\nEmail: ${creds.email}\nTemporary password: ${creds.password}`
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className='mt-4 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3'>
      <div className='flex items-start gap-2'>
        <i className='ri-mail-close-line text-xl text-amber-600'></i>
        <div className='flex-1 min-w-0'>
          <p className='font-bold text-sm text-amber-900'>Email could not be sent — share these login details with {creds.name}</p>
          <p className='text-xs font-semibold text-amber-900/70 mt-1 break-all'>Email: {creds.email}</p>
          <p className='text-xs font-semibold text-amber-900/70 break-all'>Temporary password: <span className='font-mono'>{creds.password}</span></p>
          <div className='flex gap-2 mt-2'>
            <button onClick={copy} className='px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold flex items-center gap-1'>
              <i className={copied ? 'ri-check-line' : 'ri-file-copy-line'}></i>{copied ? 'Copied' : 'Copy'}
            </button>
            <button onClick={onClose} className='px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-amber-800'>Done</button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

const ProjectsSheet = ({ member, projects, onClose, onSave }) => {
  const [selected, setSelected] = useState(() => new Set(member.projects.map((p) => String(p._id))))
  const [saving, setSaving] = useState(false)
  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const save = async () => {
    setSaving(true)
    await onSave([...selected])
    setSaving(false)
  }
  return createPortal(
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className='fixed inset-0 z-[70] bg-black/40 flex items-end md:items-center justify-center'>
      <motion.div
        initial={{ y: 60 }}
        animate={{ y: 0 }}
        exit={{ y: 60 }}
        onClick={(e) => e.stopPropagation()}
        className='w-full md:max-w-lg max-h-[80vh] bg-white rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden'
      >
        <div className='px-5 pt-5 pb-3 border-b border-black/5'>
          <p className='text-lg font-bold'>Projects for {member.name}</p>
          <p className='text-xs font-semibold opacity-60'>
            {member.teamRole === 'designer' ? 'They will only see the projects ticked here.' : 'Managers and owners already see every project; ticking adds them to the project team.'}
          </p>
        </div>
        <div className='flex-1 overflow-y-auto px-3 py-2'>
          {projects.length === 0 && <p className='text-sm font-semibold opacity-60 text-center py-8'>No projects yet.</p>}
          {projects.map((p) => {
            const on = selected.has(String(p._id))
            return (
              <button key={p._id} onClick={() => toggle(String(p._id))} className='w-full flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-[#883bbc]/5 text-left'>
                <span className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${on ? 'bg-[#883bbc] border-[#883bbc]' : 'border-[#883bbc]/40'}`}>
                  {on && <i className='ri-check-line text-white text-sm'></i>}
                </span>
                <span className='flex-1 min-w-0'>
                  <span className='block font-bold text-sm truncate'>{p.projectName}</span>
                  <span className='block text-xs font-semibold opacity-50 truncate'>{p.clientId?.name || 'Client'} · {p.status}</span>
                </span>
              </button>
            )
          })}
        </div>
        <div className='px-5 py-4 border-t border-black/5 flex gap-2'>
          <button onClick={onClose} className='flex-1 py-2.5 rounded-xl border border-[#883bbc]/30 font-bold text-[#883bbc]'>Cancel</button>
          <button onClick={save} disabled={saving} className='flex-1 py-2.5 rounded-xl bg-[#883bbc] text-white font-bold disabled:opacity-60'>
            {saving ? 'Saving…' : `Save (${selected.size})`}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body
  )
}

const MemberCard = ({ member, isSelf, canManage, onRole, onProjects, onReset, onRemove }) => {
  const [confirmRemove, setConfirmRemove] = useState(false)
  const locked = member.isPrimaryOwner || isSelf
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className='rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-sm px-4 py-3'>
      <div className='flex items-start gap-3'>
        <div className='w-11 h-11 rounded-full bg-gradient-to-br from-[#883bbc] to-[#c084fc] text-white font-bold flex items-center justify-center shrink-0'>
          {(member.name || '?').trim().charAt(0).toUpperCase()}
        </div>
        <div className='flex-1 min-w-0'>
          <div className='flex items-center gap-2 flex-wrap'>
            <p className='font-bold truncate'>{member.name}{isSelf && <span className='opacity-50 font-semibold'> (you)</span>}</p>
            <RoleBadge role={member.teamRole} />
            {member.isPrimaryOwner && <span className='text-[10px] font-bold text-[#883bbc]'>MAIN ACCOUNT</span>}
          </div>
          <p className='text-xs font-semibold opacity-60 truncate'>{member.email}</p>
          <p className='text-[11px] font-semibold opacity-50 mt-0.5'>
            {member.lastLoginAt ? `Last signed in ${moment(member.lastLoginAt).fromNow()}` : 'Has not signed in yet'}
          </p>
        </div>
      </div>

      <div className='mt-3 flex flex-wrap gap-1.5'>
        {member.teamRole !== 'designer' && member.projects.length === 0 && (
          <span className='text-[11px] font-semibold px-2 py-1 rounded-full bg-[#883bbc]/10 text-[#883bbc]'>All projects</span>
        )}
        {member.teamRole === 'designer' && member.projects.length === 0 && (
          <span className='text-[11px] font-semibold px-2 py-1 rounded-full bg-red-50 text-red-600'>No projects assigned yet</span>
        )}
        {member.projects.map((p) => (
          <span key={p._id} className='text-[11px] font-semibold px-2 py-1 rounded-full bg-white border border-[#883bbc]/20'>{p.projectName}</span>
        ))}
      </div>

      {canManage && (
        <div className='mt-3 pt-3 border-t border-black/5 flex flex-col gap-2'>
          {!locked && <RolePicker value={member.teamRole} onChange={(role) => onRole(member, role)} />}
          <div className='flex flex-wrap gap-2'>
            <button onClick={() => onProjects(member)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'>
              <i className='ri-folder-line'></i> Projects
            </button>
            {!isSelf && (
              <button onClick={() => onReset(member)} className='px-3 py-1.5 rounded-lg bg-[#883bbc]/10 text-[#883bbc] text-xs font-bold flex items-center gap-1'>
                <i className='ri-key-2-line'></i> Send new login
              </button>
            )}
            {!locked && !confirmRemove && (
              <button onClick={() => setConfirmRemove(true)} className='px-3 py-1.5 rounded-lg bg-red-50 text-red-600 text-xs font-bold flex items-center gap-1 ml-auto'>
                <i className='ri-user-unfollow-line'></i> Remove
              </button>
            )}
            {confirmRemove && (
              <span className='flex items-center gap-2 ml-auto'>
                <span className='text-xs font-bold text-red-600'>Remove {member.name.split(' ')[0]}?</span>
                <button onClick={() => onRemove(member)} className='px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold'>Yes</button>
                <button onClick={() => setConfirmRemove(false)} className='px-3 py-1.5 rounded-lg bg-white border text-xs font-bold'>No</button>
              </span>
            )}
          </div>
        </div>
      )}
    </motion.div>
  )
}

const AdminTeam = () => {
  const { showPopcard } = usePopcard()
  const { admin, permissions, ready } = useAdminMe({ refresh: true })
  const canManage = permissions.manageTeam
  const [members, setMembers] = useState([])
  const [projects, setProjects] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ name: '', email: '', phone: '', teamRole: 'designer' })
  const [inviting, setInviting] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [creds, setCreds] = useState(null)
  const [sheetFor, setSheetFor] = useState(null)

  const load = async () => {
    try {
      const [{ data: team }, { data: proj }] = await Promise.all([
        axios.get(`${API_BASE}/admin/team`),
        axios.get(`${API_BASE}/project/all`),
      ])
      setMembers(team.members || [])
      setProjects(proj.projects || [])
    } catch (e) {
      showPopcard(errorMessage(e, 'Could not load the team'), false, 3000)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const replaceMember = (member) => setMembers((list) => list.map((m) => (m._id === member._id ? member : m)))

  const invite = async (e) => {
    e.preventDefault()
    if (!form.name.trim() || !form.email.trim()) return showPopcard('Name and email are required', false, 2500)
    setInviting(true)
    try {
      const { data } = await axios.post(`${API_BASE}/admin/team`, form)
      setMembers((list) => [...list, data.member])
      if (data.temporaryPassword) setCreds({ name: data.member.name, email: data.member.email, password: data.temporaryPassword })
      else showPopcard(`Invitation emailed to ${data.member.email}`, true, 2500)
      setForm({ name: '', email: '', phone: '', teamRole: 'designer' })
      setShowInvite(false)
    } catch (err) {
      showPopcard(errorMessage(err, 'Could not invite'), false, 3000)
    } finally {
      setInviting(false)
    }
  }

  const changeRole = async (member, teamRole) => {
    if (teamRole === member.teamRole) return
    try {
      const { data } = await axios.patch(`${API_BASE}/admin/team/${member._id}`, { teamRole })
      replaceMember(data.member)
      showPopcard(`${member.name} is now ${ROLE_LABELS[teamRole].toLowerCase()}`, true, 2000)
    } catch (err) {
      showPopcard(errorMessage(err), false, 3000)
    }
  }

  const saveProjects = async (projectIds) => {
    try {
      const { data } = await axios.patch(`${API_BASE}/admin/team/${sheetFor._id}`, { projectIds })
      replaceMember(data.member)
      setSheetFor(null)
      showPopcard('Projects updated', true, 1800)
    } catch (err) {
      showPopcard(errorMessage(err), false, 3000)
    }
  }

  const resetLogin = async (member) => {
    try {
      const { data } = await axios.post(`${API_BASE}/admin/team/${member._id}/reset-password`, {})
      if (data.temporaryPassword) setCreds({ name: member.name, email: member.email, password: data.temporaryPassword })
      else showPopcard(`New login details emailed to ${member.email}`, true, 2500)
    } catch (err) {
      showPopcard(errorMessage(err), false, 3000)
    }
  }

  const remove = async (member) => {
    try {
      await axios.delete(`${API_BASE}/admin/team/${member._id}`)
      setMembers((list) => list.filter((m) => m._id !== member._id))
      showPopcard(`${member.name} was removed`, true, 2000)
    } catch (err) {
      showPopcard(errorMessage(err), false, 3000)
    }
  }

  const counts = members.reduce((acc, m) => ({ ...acc, [m.teamRole]: (acc[m.teamRole] || 0) + 1 }), {})

  return (
    <PageShell
      title='Te'
      titleWhite='am'
      subtitle={canManage ? 'Invite your designers and managers, and choose who works on which project' : 'Who works at the studio'}
      actions={canManage && (
        <button onClick={() => setShowInvite((v) => !v)} className='shrink-0 mb-[4%] px-3 py-2 rounded-xl bg-[#883bbc] text-white text-sm font-bold flex items-center gap-1 shadow-lg shadow-[#883bbc]/30'>
          <i className={showInvite ? 'ri-close-line' : 'ri-user-add-line'}></i>{showInvite ? 'Close' : 'Invite'}
        </button>
      )}
    >
      <AnimatePresence>{creds && <CredentialsCard creds={creds} onClose={() => setCreds(null)} />}</AnimatePresence>

      <AnimatePresence>
        {showInvite && canManage && (
          <motion.form
            onSubmit={invite}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className='overflow-hidden'
          >
            <div className='mt-5 rounded-2xl bg-white/70 backdrop-blur-md border border-white shadow-xl shadow-[#883bbc]/10 px-4 py-4 flex flex-col gap-3'>
              <p className='font-bold'>Invite a team member</p>
              <input className={inputCls} placeholder='Full name' value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <input className={inputCls} placeholder='Work email' type='email' value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input className={inputCls} placeholder='Phone (optional)' value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              <RolePicker value={form.teamRole} onChange={(teamRole) => setForm({ ...form, teamRole })} />
              <p className='text-xs font-semibold opacity-60 leading-4'>{ROLE_HELP[form.teamRole]}</p>
              <button type='submit' disabled={inviting} className='py-2.5 rounded-xl bg-[#883bbc] text-white font-bold disabled:opacity-60 flex items-center justify-center gap-2'>
                {inviting ? <i className='ri-loader-4-line animate-spin'></i> : <i className='ri-send-plane-line'></i>}
                Send invitation
              </button>
              <p className='text-[11px] font-semibold opacity-50 text-center'>They get an email with a temporary password and a link to sign in.</p>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {!loading && members.length > 0 && (
        <div className='mt-5 grid grid-cols-3 gap-2'>
          {['owner', 'manager', 'designer'].map((role) => (
            <div key={role} className='rounded-xl bg-white/60 border border-white px-3 py-2'>
              <p className='text-xl font-bold'>{counts[role] || 0}</p>
              <p className='text-[11px] font-bold uppercase opacity-60'>{ROLE_LABELS[role]}{(counts[role] || 0) === 1 ? '' : 's'}</p>
            </div>
          ))}
        </div>
      )}

      {(loading || !ready) && (
        <div className='flex items-center justify-center py-20'>
          <i className='ri-loader-4-line animate-spin text-4xl text-[#883bbc]'></i>
        </div>
      )}

      {!loading && ready && (
        <div className='mt-5 flex flex-col gap-3'>
          {members.map((m) => (
            <MemberCard
              key={m._id}
              member={m}
              isSelf={String(m._id) === String(admin?._id)}
              canManage={canManage}
              onRole={changeRole}
              onProjects={setSheetFor}
              onReset={resetLogin}
              onRemove={remove}
            />
          ))}
          {members.length === 1 && canManage && (
            <div className='rounded-2xl border-2 border-dashed border-white px-4 py-6 text-center'>
              <i className='ri-team-line text-3xl text-white'></i>
              <p className='font-bold mt-1'>It&apos;s just you so far</p>
              <p className='text-sm font-semibold opacity-60'>Invite your designers so they can post updates and talk to their clients.</p>
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {sheetFor && <ProjectsSheet member={sheetFor} projects={projects} onClose={() => setSheetFor(null)} onSave={saveProjects} />}
      </AnimatePresence>
    </PageShell>
  )
}

export default AdminTeam
