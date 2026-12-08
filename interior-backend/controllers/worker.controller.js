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
const { projectScope } = require('../utils/teamAccess');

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
      .find(await projectScope(req.admin, 'assignedProjectId'))
      .select('-password')
      .populate('assignedProjectId', 'projectName status')
      .populate('assignedClientId', 'name');
    res.status(200).send({ workers });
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

    const worker = await workerModel.findByIdAndUpdate(
      workerId,
      { assignedProjectId: projectId, assignedClientId: project.clientId },
      { new: true }
    )
      .select('-password')
      .populate('assignedProjectId', 'projectName status');

    if (!worker) return res.status(404).send('Worker not found');
    await notifyWorker(worker._id, `You have been assigned to the project "${project.projectName}".`);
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
      .populate('assignedProjectId', 'projectName status estimatedEndDate startDate')
      .populate('assignedClientId', 'name');

    if (!worker) return res.status(404).send('Worker not found');

    const projects = worker.assignedProjectId ? [worker.assignedProjectId] : [];
    res.status(200).send({ worker, projects });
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
    if (String(worker.assignedProjectId) !== String(projectId)) {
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

    projectModel.findById(projectId).select('projectName').lean()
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
