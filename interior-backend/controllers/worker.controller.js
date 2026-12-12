const bcrypt = require('bcrypt');
const path = require('path');
const { workerModel } = require('../models/workerModel');
const { workerUpdateModel } = require('../models/workerUpdateModel');
const { projectModel } = require('../models/projectModel');
const generatePassword = require('../utils/passwordGenerator');
const sendEmail = require('../utils/emailNotification');
const brand = require('../config/brand');
const { createOtpStore } = require('../utils/otpStore');
const { splitMedia, uploadMediaFiles, deleteCloudinaryUrls } = require('../utils/cloudinary');
const { signToken, setAuthCookie, clearAuthCookie, revokeToken } = require('../utils/authTokens');
const { notifyTeam, notifyWorker } = require('../utils/notify');
const { removeSubscriptionsOf } = require('../utils/push');
const { projectScope, canAccessProject } = require('../utils/teamAccess');
const { attendanceModel } = require('../models/attendanceModel');
const { istDayKey, isDayKey, isMonthKey, dateOnlyKey, daysBetween } = require('../utils/dates');
const { taskListModel } = require('../models/taskListModel');
const mongoose = require('mongoose');

const workerOtpStore = createOtpStore();

const hashPassword = async (plain) => bcrypt.hash(plain, await bcrypt.genSalt(10));
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

// ── Admin: worker management ────────────────────────────────────────────────

module.exports.createWorkerController = async (req, res) => {
  const { name } = req.body;
  const email = normalizeEmail(req.body.email);
  if (!name || !email) return res.status(400).send('Name and email are required');

  try {
    if (await workerModel.exists({ email })) return res.status(400).send('Worker with this email already exists');

    const password = generatePassword();
    const worker = await workerModel.create({
      name,
      email,
      password: await hashPassword(password),
      adminId: req.admin.email,
    });

    sendEmail(
      {
        name: worker.name,
        email: worker.email,
        password,
        role: 'worker',
        loginUrl: brand.appLink('/worker/login'),
        subject: `Your ${brand.appName} worker login — ${brand.companyName}`,
      },
      'credentials'
    ).catch(() => {});

    const { password: _omit, ...safeWorker } = worker.toObject();
    res.status(201).send(safeWorker);
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.getAllWorkersController = async (req, res) => {
  try {
    // Designers see the workers on their own projects.
    const workers = await workerModel
      .find(await projectScope(req.admin, 'assignedProjectIds'))
      .select('-password -notifications')
      .populate('assignedProjectIds', 'projectName status')
      .lean();
    // Who is on site today (any project), for the list.
    const today = istDayKey();
    const present = await attendanceModel.find({ day: today, workerId: { $in: workers.map((w) => w._id) } }).select('workerId projectName checkInAt checkOutAt').lean();
    const byWorker = new Map();
    present.forEach((a) => {
      const key = String(a.workerId);
      if (!byWorker.has(key)) byWorker.set(key, []);
      byWorker.get(key).push(a);
    });
    res.status(200).send({
      workers: workers.map((w) => ({
        ...w,
        assignedProjectIds: (w.assignedProjectIds || []).filter(Boolean),
        today: byWorker.get(String(w._id)) || [],
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.assignProjectController = async (req, res) => {
  const { workerId, projectId } = req.body;
  if (!workerId || !projectId) return res.status(400).send('workerId and projectId are required');

  try {
    const project = await projectModel.findById(projectId);
    if (!project) return res.status(404).send('Project not found');

    const before = await workerModel.findById(workerId).select('assignedProjectIds').lean();
    if (!before) return res.status(404).send('Worker not found');
    const already = (before.assignedProjectIds || []).some((id) => String(id) === String(projectId));

    const worker = await workerModel.findByIdAndUpdate(
      workerId,
      { $addToSet: { assignedProjectIds: project._id } },
      { new: true }
    )
      .select('-password -notifications')
      .populate('assignedProjectIds', 'projectName status');

    if (!already) await notifyWorker(worker._id, `You have been assigned to the project "${project.projectName}".`);
    res.status(200).send({ worker });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// Takes a worker off one project (their other projects stay).
module.exports.unassignProjectController = async (req, res) => {
  const { workerId, projectId } = req.body;
  if (!mongoose.isValidObjectId(String(workerId || '')) || !mongoose.isValidObjectId(String(projectId || ''))) {
    return res.status(400).send('workerId and projectId are required');
  }
  try {
    const worker = await workerModel
      .findByIdAndUpdate(workerId, { $pull: { assignedProjectIds: projectId } }, { new: true })
      .select('-password -notifications')
      .populate('assignedProjectIds', 'projectName status');
    if (!worker) return res.status(404).send('Worker not found');
    res.status(200).send({ worker });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.deleteWorkerController = async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).send('Worker id is required');

  try {
    const removed = await workerModel.findByIdAndDelete(id).select('avatarUrl').lean();
    await removeSubscriptionsOf('worker', id);
    if (removed?.avatarUrl) deleteCloudinaryUrls([removed.avatarUrl]).catch(() => {});
    res.status(200).send('Worker deleted');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// ── Worker auth ─────────────────────────────────────────────────────────────

module.exports.workerLoginController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;
  if (!email || !password) return res.status(400).send('Email and password are required');

  try {
    const worker = await workerModel.findOne({ email });
    if (!worker) return res.status(400).send('No worker account found with this email');
    if (!(await bcrypt.compare(password, worker.password))) return res.status(400).send('Incorrect password');

    setAuthCookie(res, 'worker', signToken('worker', { email: worker.email, id: worker._id }));
    return res.status(200).send('Logged in successfully');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.workerLogoutController = async (req, res) => {
  try {
    await revokeToken(req.cookies.workertoken);
    clearAuthCookie(res, 'worker');
    res.status(200).send('Logged out successfully');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.workerForgotPasswordSendOtpController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!email) return res.status(400).send('Email is required');
  try {
    const worker = await workerModel.findOne({ email });
    if (!worker) return res.status(404).send('No worker account found with this email');
    const otp = workerOtpStore.issue(worker.email);
    await sendEmail({ name: worker.name, email: worker.email, otp, subject: `${brand.appName} password reset code`, purpose: 'reset' }, 'otp');
    res.status(200).send('OTP sent to your email');
  } catch (err) {
    console.error(err);
    res.status(500).send('Failed to send OTP email. Please try again.');
  }
};

module.exports.workerForgotPasswordResetController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { otp, newPassword } = req.body;
  if (!email || !otp || !newPassword) return res.status(400).send('All fields are required');
  if (String(newPassword).length < 6) return res.status(400).send('Password must be at least 6 characters');
  try {
    const worker = await workerModel.findOne({ email });
    if (!worker) return res.status(404).send('No worker account found with this email');
    const otpError = workerOtpStore.verify(worker.email, otp);
    if (otpError) return res.status(400).send(otpError);
    worker.password = await hashPassword(newPassword);
    await worker.save();
    res.status(200).send('Password reset successfully');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// ── Logged-in worker ────────────────────────────────────────────────────────

module.exports.workerProfileController = async (req, res) => {
  try {
    const worker = await workerModel
      .findOne({ email: req.worker.email })
      .select('-password')
      .populate({ path: 'assignedProjectIds', select: 'projectName status estimatedEndDate startDate clientId', populate: { path: 'clientId', select: 'name' } })
      .lean();

    if (!worker) return res.status(404).send('Worker not found');

    // Sites the worker can post to: their assigned projects that are still running.
    const projects = (worker.assignedProjectIds || [])
      .filter((p) => p && !['completed', 'cancelled'].includes(p.status))
      .map(({ clientId, ...p }) => ({ ...p, clientName: clientId?.name || '' }));
    res.status(200).send({ worker: { ...worker, assignedProjectIds: undefined }, projects });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// Worker submits site photos/videos + notes for their assigned project.
module.exports.workerSubmitUpdateController = async (req, res) => {
  const { projectId, notes } = req.body;
  if (!projectId) return res.status(400).send('projectId is required');

  try {
    const worker = await workerModel.findOne({ email: req.worker.email });
    if (!worker) return res.status(404).send('Worker not found');
    if (!(worker.assignedProjectIds || []).some((id) => String(id) === String(projectId))) {
      return res.status(403).send('You are not assigned to this project');
    }

    const { images, videos } = splitMedia(req.files);
    if (images.length === 0) return res.status(400).send('At least one photo is required');

    const [imageUrls, videoUrls] = await Promise.all([
      uploadMediaFiles(images, 'worker-updates'),
      uploadMediaFiles(videos, 'worker-updates'),
    ]);

    const update = await workerUpdateModel.create({
      workerId: worker._id,
      projectId,
      notes: notes || '',
      updateImages: imageUrls,
      updateVideos: videoUrls,
    });

    // Sending site photos counts as being on site today.
    projectModel.findById(projectId).select('projectName').lean()
      .then(async (project) => {
        await attendanceModel.updateOne(
          { workerId: worker._id, projectId, day: istDayKey() },
          {
            $setOnInsert: { workerName: worker.name, projectName: project?.projectName || '', checkInAt: new Date(), source: 'photos' },
            $inc: { photoUploads: 1 },
          },
          { upsert: true }
        ).catch(() => {});
        return project;
      })
      .then((project) => notifyTeam(projectId, {
        title: `Site photos · ${project?.projectName || 'Project'}`,
        body: `${worker.name} sent ${imageUrls.length} photo${imageUrls.length === 1 ? '' : 's'}${videoUrls.length ? ` and ${videoUrls.length} video${videoUrls.length === 1 ? '' : 's'}` : ''}${notes ? `: ${String(notes).slice(0, 100)}` : ''}`,
        url: '/admin/updates',
        tag: `worker-update-${projectId}`,
        kind: 'site-photos',
      }))
      .catch(() => {});

    res.status(201).json({ update });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// Worker fetches today's update for a project
module.exports.workerTodayUpdateController = async (req, res) => {
  const { projectId } = req.params;
  try {
    const worker = await workerModel.findOne({ email: req.worker.email });
    if (!worker) return res.status(404).send('Worker not found');

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);

    const update = await workerUpdateModel
      .findOne({ workerId: worker._id, projectId, date: { $gte: start, $lte: end } })
      .sort({ date: -1 });

    res.status(200).json({ update: update || null });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.workerNotificationsController = async (req, res) => {
  try {
    const worker = await workerModel.findOne({ email: req.worker.email }).select('notifications');
    if (!worker) return res.status(404).send('Worker not found');
    res.status(200).json({ notifications: worker.notifications });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.markWorkerNotificationsReadController = async (req, res) => {
  try {
    await workerModel.updateOne({ email: req.worker.email }, { $set: { 'notifications.$[].read': true } });
    res.status(200).send('Marked as read');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.updateWorkerSelfController = async (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).send('Name is required');
  try {
    const worker = await workerModel.findOne({ email: req.worker.email });
    if (!worker) return res.status(404).send('Worker not found');
    worker.name = name;
    await worker.save();
    res.status(200).json({ message: 'Profile updated', worker: { name: worker.name, email: worker.email } });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.sendWorkerOtpController = async (req, res) => {
  try {
    const worker = await workerModel.findOne({ email: req.worker.email });
    if (!worker) return res.status(404).send('Worker not found');
    const otp = workerOtpStore.issue(worker.email);
    await sendEmail({ name: worker.name, email: worker.email, otp, subject: `${brand.appName} password change code`, purpose: 'change' }, 'otp');
    res.status(200).send('OTP sent to your email');
  } catch (err) {
    console.error(err);
    res.status(500).send('Failed to send OTP email. Please try again.');
  }
};

module.exports.verifyWorkerOtpChangePasswordController = async (req, res) => {
  const { otp, newPassword } = req.body;
  if (!otp || !newPassword) return res.status(400).send('OTP and new password are required');
  if (String(newPassword).length < 6) return res.status(400).send('Password must be at least 6 characters');
  try {
    const worker = await workerModel.findOne({ email: req.worker.email });
    if (!worker) return res.status(404).send('Worker not found');
    const otpError = workerOtpStore.verify(worker.email, otp);
    if (otpError) return res.status(400).send(otpError);
    worker.password = await hashPassword(newPassword);
    await worker.save();
    res.status(200).send('Password changed successfully');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// ── Admin: review worker submissions ────────────────────────────────────────

// All worker updates for a project from the last 24 hours
module.exports.getWorkerUpdatesForProjectController = async (req, res) => {
  const { projectId } = req.params;
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const updates = await workerUpdateModel
      .find({ projectId, date: { $gte: since } })
      .populate('workerId', 'name email')
      .sort({ date: -1 });

    res.status(200).json({ updates });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// Recent worker updates with images across all projects (last 7 days, max 30)
module.exports.getRecentWorkerImagesController = async (req, res) => {
  try {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const updates = await workerUpdateModel
      .find({ updateImages: { $exists: true, $not: { $size: 0 } }, date: { $gte: since }, ...(await projectScope(req.admin)) })
      .populate('workerId', 'name')
      .populate('projectId', 'projectName')
      .sort({ date: -1 })
      .limit(30);
    res.status(200).json({ updates });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.useWorkerUpdateController = async (req, res) => {
  const { updateId } = req.params;
  try {
    const update = await workerUpdateModel.findByIdAndUpdate(updateId, { status: 'used' }, { new: true });
    if (!update) return res.status(404).send('Update not found');
    res.status(200).json({ update });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// Admin requests a retake — marks the update and notifies the worker
module.exports.retakeWorkerUpdateController = async (req, res) => {
  const { updateId } = req.params;
  try {
    const update = await workerUpdateModel
      .findByIdAndUpdate(updateId, { status: 'retake' }, { new: true })
      .populate('workerId', 'name email');
    if (!update) return res.status(404).send('Update not found');

    if (update.workerId) {
      await notifyWorker(update.workerId._id, 'A retake was requested for your latest update. Please upload the photos again.');
    }

    res.status(200).json({ update });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};


// GET /worker/tasks — open tasks the team has given this worker, across their projects.
module.exports.workerTasksController = async (req, res) => {
  try {
    const worker = await workerModel.findOne({ email: req.worker.email }).select('assignedProjectIds').lean();
    if (!worker) return res.status(404).send('Worker not found');
    const lists = await taskListModel
      .find({ projectId: { $in: worker.assignedProjectIds || [] }, 'tasks.assigneeId': worker._id })
      .populate('projectId', 'projectName status')
      .lean();
    const today = istDayKey();
    const tasks = lists
      .filter((l) => l.projectId && !['completed', 'cancelled'].includes(l.projectId.status))
      .flatMap((l) => l.tasks
        .filter((t) => t.assigneeType === 'worker' && String(t.assigneeId) === String(worker._id) && t.status !== 'completed')
        .map((t) => {
          const dueDate = dateOnlyKey(t.dueDate);
          return {
            projectId: l.projectId._id,
            projectName: l.projectId.projectName,
            name: t.name,
            status: t.status,
            dueDate,
            daysLeft: dueDate ? daysBetween(today, dueDate) : null,
          };
        }))
      .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    res.status(200).json({ tasks });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// ── Attendance ──────────────────────────────────────────────────────────────
// One row per worker, project and day (India time). Workers check in/out themselves (sending
// site photos also checks them in); the team can mark or remove a day by hand.

const assignedTo = (worker, projectId) => (worker.assignedProjectIds || []).some((id) => String(id) === String(projectId));

// GET /worker/attendance/today — the logged-in worker's rows for today
module.exports.workerAttendanceTodayController = async (req, res) => {
  try {
    const records = await attendanceModel.find({ workerId: req.worker.id, day: istDayKey() }).lean();
    res.status(200).json({ day: istDayKey(), records });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// POST /worker/attendance/check-in { projectId }
module.exports.workerCheckInController = async (req, res) => {
  const { projectId } = req.body || {};
  if (!mongoose.isValidObjectId(String(projectId || ''))) return res.status(400).send('Choose a project');
  try {
    const worker = await workerModel.findOne({ email: req.worker.email }).select('name assignedProjectIds').lean();
    if (!worker) return res.status(404).send('Worker not found');
    if (!assignedTo(worker, projectId)) return res.status(403).send('You are not assigned to this project');
    const project = await projectModel.findById(projectId).select('projectName').lean();
    const record = await attendanceModel.findOneAndUpdate(
      { workerId: worker._id, projectId, day: istDayKey() },
      { $setOnInsert: { workerName: worker.name, projectName: project?.projectName || '', checkInAt: new Date(), source: 'check-in' } },
      { upsert: true, new: true }
    );
    // Checking in again after checking out re-opens the day.
    if (record.checkOutAt) {
      record.checkOutAt = null;
      await record.save();
    }
    res.status(200).json({ record });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// POST /worker/attendance/check-out { projectId }
module.exports.workerCheckOutController = async (req, res) => {
  const { projectId } = req.body || {};
  if (!mongoose.isValidObjectId(String(projectId || ''))) return res.status(400).send('Choose a project');
  try {
    const record = await attendanceModel.findOneAndUpdate(
      { workerId: req.worker.id, projectId, day: istDayKey() },
      { $set: { checkOutAt: new Date() } },
      { new: true }
    );
    if (!record) return res.status(400).send('Check in first');
    res.status(200).json({ record });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// GET /worker/attendance/mine?month=YYYY-MM — the logged-in worker's month
module.exports.workerAttendanceMonthController = async (req, res) => {
  const month = req.query.month || istDayKey().slice(0, 7);
  if (!isMonthKey(month)) return res.status(400).send('month must be YYYY-MM');
  try {
    const records = await attendanceModel
      .find({ workerId: req.worker.id, day: { $regex: `^${month}-` } })
      .sort({ day: -1 })
      .lean();
    res.status(200).json({ month, days: new Set(records.map((r) => r.day)).size, records });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// GET /worker/attendance/team?month=YYYY-MM[&workerId=] or ?day=YYYY-MM-DD — team view.
// Designers see attendance on their own projects only.
module.exports.teamAttendanceController = async (req, res) => {
  const { month, day, workerId } = req.query;
  const filter = {};
  if (day) {
    if (!isDayKey(day)) return res.status(400).send('day must be YYYY-MM-DD');
    filter.day = day;
  } else {
    const m = month || istDayKey().slice(0, 7);
    if (!isMonthKey(m)) return res.status(400).send('month must be YYYY-MM');
    filter.day = { $regex: `^${m}-` };
  }
  if (workerId) {
    if (!mongoose.isValidObjectId(String(workerId))) return res.status(400).send('Invalid worker');
    filter.workerId = workerId;
  }
  try {
    const records = await attendanceModel
      .find({ ...filter, ...(await projectScope(req.admin)) })
      .sort({ day: -1, checkInAt: -1 })
      .limit(5000)
      .lean();
    res.status(200).json({ today: istDayKey(), records });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// POST /worker/attendance/team { workerId, projectId, day } — mark a worker present by hand.
module.exports.markAttendanceController = async (req, res) => {
  const { workerId, projectId, day } = req.body || {};
  if (!mongoose.isValidObjectId(String(workerId || '')) || !mongoose.isValidObjectId(String(projectId || ''))) {
    return res.status(400).send('Choose a worker and a project');
  }
  if (!isDayKey(day)) return res.status(400).send('Choose a day');
  if (day > istDayKey()) return res.status(400).send("You can't mark a future day");
  try {
    if (!(await canAccessProject(req.admin, projectId))) return res.status(403).send('You are not on the team for this project');
    const [worker, project] = await Promise.all([
      workerModel.findById(workerId).select('name').lean(),
      projectModel.findById(projectId).select('projectName').lean(),
    ]);
    if (!worker) return res.status(404).send('Worker not found');
    if (!project) return res.status(404).send('Project not found');
    const record = await attendanceModel.findOneAndUpdate(
      { workerId, projectId, day },
      {
        $setOnInsert: {
          workerName: worker.name,
          projectName: project.projectName,
          checkInAt: new Date(`${day}T09:00:00+05:30`),
          source: 'team',
          markedBy: req.admin.name || '',
        },
      },
      { upsert: true, new: true }
    );
    res.status(200).json({ record });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// DELETE /worker/attendance/team/:id — remove a day (e.g. marked by mistake).
module.exports.deleteAttendanceController = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).send('Not found');
  try {
    const record = await attendanceModel.findById(req.params.id).select('projectId').lean();
    if (!record) return res.status(404).send('Not found');
    if (!(await canAccessProject(req.admin, record.projectId))) return res.status(403).send('You are not on the team for this project');
    await attendanceModel.deleteOne({ _id: req.params.id });
    res.status(200).send('Removed');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};
