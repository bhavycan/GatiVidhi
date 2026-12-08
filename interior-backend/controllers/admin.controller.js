const bcrypt = require("bcrypt");
const path = require("path");
const { adminModel } = require("../models/adminModel");
const { taskListModel } = require("../models/taskListModel");
const { projectModel } = require("../models/projectModel");
const { updateModel } = require("../models/updateModel");
const { commentModel } = require("../models/commentModel");
const { approvalModel } = require("../models/approvalModel");
const { workerUpdateModel } = require("../models/workerUpdateModel");
const { reportModel } = require("../models/reportModel");
const { paymentModel } = require("../models/paymentModel");
const { adminNotificationModel } = require("../models/adminNotificationModel");
const mongoose = require("mongoose");
const sendEmail = require("../utils/emailNotification");
const brand = require('../config/brand');
const { createOtpStore } = require("../utils/otpStore");
const { signToken, setAuthCookie, clearAuthCookie, revokeToken } = require("../utils/authTokens");
const { capabilitiesOf, projectScope, can } = require("../utils/teamAccess");

const adminOtpStore = createOtpStore();
const STALE_UPDATE_MS = 2 * 24 * 60 * 60 * 1000;

const hashPassword = async (plain) => bcrypt.hash(plain, await bcrypt.genSalt(10));
const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

// ── Auth ────────────────────────────────────────────────────────────────────

module.exports.adminLogInController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { password } = req.body;
  if (!email || !password) return res.status(400).send("Email and password are required");

  try {
    const admin = await adminModel.findOne({ email });
    if (!admin) return res.status(400).send("No admin account found with this email");
    if (!(await bcrypt.compare(password, admin.password))) return res.status(400).send("Incorrect password");

    setAuthCookie(res, "admin", signToken("admin", { email: admin.email, id: String(admin._id) }));
    adminModel.updateOne({ _id: admin._id }, { $set: { lastLoginAt: new Date() } }).catch(() => {});
    res.status(200).send("Logged in successfully");
  } catch (error) {
    console.error("[ADMIN LOGIN] Error:", error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.adminLogOutController = async (req, res) => {
  try {
    await revokeToken(req.cookies.admintoken);
    clearAuthCookie(res, "admin");
    res.status(200).send("Logged out successfully");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.adminForgotPasswordSendOtpController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!email) return res.status(400).send("Email is required");
  try {
    const admin = await adminModel.findOne({ email });
    if (!admin) return res.status(404).send("No admin account found with this email");
    const otp = adminOtpStore.issue(admin.email);
    await sendEmail({ name: admin.name, email: admin.email, otp, subject: `${brand.appName} password reset code`, purpose: 'reset' }, 'otp');
    res.status(200).send("OTP sent to your email");
  } catch (error) {
    console.error(error);
    res.status(500).send("Failed to send OTP email. Please try again.");
  }
};

module.exports.adminForgotPasswordResetController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { otp, newPassword } = req.body;
  if (!email || !otp || !newPassword) return res.status(400).send("All fields are required");
  if (String(newPassword).length < 6) return res.status(400).send("Password must be at least 6 characters");
  try {
    const admin = await adminModel.findOne({ email });
    if (!admin) return res.status(404).send("No admin account found with this email");
    const otpError = adminOtpStore.verify(admin.email, otp);
    if (otpError) return res.status(400).send(otpError);
    admin.password = await hashPassword(newPassword);
    await admin.save();
    res.status(200).send("Password reset successfully");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

// ── Own profile ─────────────────────────────────────────────────────────────

module.exports.adminProfileInfoController = async (req, res) => {
  try {
    const admin = await adminModel.findOne({ email: req.admin.email }).select("-password").lean();
    if (!admin) return res.status(404).send("Admin not found");
    // The frontend hides screens the role cannot use; the API enforces the same rules.
    const teamRole = req.admin.teamRole;
    res.status(200).json({
      admin: { ...admin, teamRole, isPrimaryOwner: req.admin.isPrimaryOwner },
      permissions: capabilitiesOf(req.admin),
    });
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.updateAdminSelfController = async (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).send("Name is required");
  try {
    const admin = await adminModel.findOne({ email: req.admin.email });
    if (!admin) return res.status(404).send("Admin not found");
    admin.name = name;
    await admin.save();
    res.status(200).json({ message: "Profile updated", admin: { name: admin.name, email: admin.email } });
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.sendAdminOtpController = async (req, res) => {
  try {
    const admin = await adminModel.findOne({ email: req.admin.email });
    if (!admin) return res.status(404).send("Admin not found");
    const otp = adminOtpStore.issue(admin.email);
    await sendEmail({ name: admin.name, email: admin.email, otp, subject: `${brand.appName} password change code`, purpose: 'change' }, 'otp');
    res.status(200).send("OTP sent to your email");
  } catch (error) {
    console.error(error);
    res.status(500).send("Failed to send OTP email. Please try again.");
  }
};

module.exports.verifyAdminOtpChangePasswordController = async (req, res) => {
  const { otp, newPassword } = req.body;
  if (!otp || !newPassword) return res.status(400).send("OTP and new password are required");
  if (String(newPassword).length < 6) return res.status(400).send("Password must be at least 6 characters");
  try {
    const admin = await adminModel.findOne({ email: req.admin.email });
    if (!admin) return res.status(404).send("Admin not found");
    const otpError = adminOtpStore.verify(admin.email, otp);
    if (otpError) return res.status(400).send(otpError);
    admin.password = await hashPassword(newPassword);
    await admin.save();
    res.status(200).send("Password changed successfully");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

// ── Dashboard data ──────────────────────────────────────────────────────────

// Ongoing projects (that this team member works on) with no daily update in the last 2 days.
const findProjectsMissingUpdates = async (admin) => {
  const ongoing = await projectModel.find({ status: "ongoing", ...(await projectScope(admin, "_id")) }).select("_id projectName").lean();
  if (!ongoing.length) return [];
  const recentlyUpdated = await updateModel.distinct("projectId", {
    projectId: { $in: ongoing.map((p) => p._id) },
    createdAt: { $gte: new Date(Date.now() - STALE_UPDATE_MS) },
  });
  const updatedSet = new Set(recentlyUpdated.map(String));
  return ongoing.filter((p) => !updatedSet.has(String(p._id)));
};

// Tasks on ongoing projects that were started (date set) and are not completed yet.
const findOpenTasks = async (admin) => {
  const now = new Date();
  const taskLists = await taskListModel.find(await projectScope(admin)).populate("projectId", "projectName status").lean();
  const open = [];
  taskLists.forEach((list) => {
    if (!list.projectId || list.projectId.status !== "ongoing") return;
    list.tasks.forEach((task) => {
      if (task.date && new Date(task.date) <= now && task.status !== "completed") {
        open.push({ task, project: list.projectId });
      }
    });
  });
  return open;
};

module.exports.adminNotificationsController = async (req, res) => {
  try {
    const now = new Date();
    const notifications = [];
    const scope = await projectScope(req.admin);

    (await findOpenTasks(req.admin)).forEach(({ task, project }) => {
      notifications.push({
        type: "task",
        message: `"${task.name}" is overdue`,
        projectName: project.projectName,
        projectId: project._id,
        date: task.date,
      });
    });

    (await findProjectsMissingUpdates(req.admin)).forEach((project) => {
      notifications.push({
        type: "update",
        message: "No update posted in the last 2 days",
        projectName: project.projectName,
        projectId: project._id,
      });
    });

    const openTickets = await commentModel
      .find({ resolved: false, ...scope })
      .populate("projectId", "projectName")
      .sort({ receivedDate: -1 })
      .lean();
    openTickets.forEach((t) => {
      notifications.push({
        type: "ticket",
        message: t.note.length > 60 ? t.note.slice(0, 60) + "…" : t.note,
        projectName: t.projectId?.projectName || "Unknown",
        projectId: t.projectId?._id,
        ticketId: t._id,
        priority: t.priorityLevel,
        date: t.receivedDate,
      });
    });

    const unseenResponses = await approvalModel
      .find({ status: { $in: ["approved", "rejected"] }, adminSeen: false, ...scope })
      .sort({ respondedAt: -1 })
      .lean();
    unseenResponses.forEach((a) => {
      notifications.push({
        type: "approval",
        message: `"${a.title}" was ${a.status} by client`,
        projectName: a.projectName,
        projectId: a.projectId,
        approvalId: a._id,
        date: a.respondedAt,
      });
    });

    // Overdue installments are finance information: owners and managers only.
    const paymentPlans = can(req.admin, "finance")
      ? await paymentModel.find({}).populate("projectId", "projectName").lean()
      : [];
    paymentPlans.forEach((plan) => {
      plan.installments.forEach((ins) => {
        if (ins.status === "pending" && new Date(ins.dueDate) < now) {
          notifications.push({
            type: "payment",
            message: `₹${ins.amount.toLocaleString("en-IN")} installment is overdue`,
            projectName: plan.projectId?.projectName || "Unknown",
            projectId: plan.projectId?._id,
            planId: plan._id,
            installmentId: ins._id,
            amount: ins.amount,
            dueDate: ins.dueDate,
          });
        }
      });
    });

    // Recent activity: the in-app copies of pushes this admin received (utils/notify.js#notifyTeam).
    const activity = await adminNotificationModel
      .find({ adminId: req.admin._id, read: false })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({
      notifications,
      activity: activity.map((a) => ({
        _id: a._id, kind: a.kind, title: a.title, message: a.message, url: a.url, tag: a.tag, date: a.createdAt,
      })),
      count: notifications.length + activity.length,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Something went wrong");
  }
};

// DELETE /admin/notifications/activity/:id — dismiss one activity entry.
module.exports.dismissActivityController = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) return res.status(400).send("Invalid notification id");
  try {
    await adminNotificationModel.updateOne({ _id: id, adminId: req.admin._id }, { $set: { read: true } });
    res.status(200).json({ message: "Dismissed" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Something went wrong");
  }
};

// POST /admin/notifications/activity/clear — dismiss every activity entry of this admin.
module.exports.clearActivityController = async (req, res) => {
  try {
    await adminNotificationModel.updateMany({ adminId: req.admin._id, read: false }, { $set: { read: true } });
    res.status(200).json({ message: "Cleared" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Something went wrong");
  }
};

module.exports.markNotificationsSeenController = async (req, res) => {
  try {
    await approvalModel.updateMany(
      { status: { $in: ["approved", "rejected"] }, adminSeen: false, ...(await projectScope(req.admin)) },
      { $set: { adminSeen: true } }
    );
    res.status(200).json({ message: "Marked as seen" });
  } catch (err) {
    console.error(err);
    res.status(500).send("Something went wrong");
  }
};

module.exports.dashboardStatsController = async (req, res) => {
  try {
    const scope = await projectScope(req.admin);
    const [
      workerUpdatesReceived,
      missingUpdates,
      openTasks,
      createdUpdates,
      createdReports,
      pendingApprovals,
      approvedApprovals,
      rejectedApprovals,
    ] = await Promise.all([
      workerUpdateModel.countDocuments(scope),
      findProjectsMissingUpdates(req.admin),
      findOpenTasks(req.admin),
      updateModel.countDocuments(scope),
      reportModel.countDocuments(scope),
      approvalModel.countDocuments({ status: "pending", ...scope }),
      approvalModel.countDocuments({ status: "approved", ...scope }),
      approvalModel.countDocuments({ status: "rejected", ...scope }),
    ]);

    return res.status(200).json({
      workerUpdatesReceived,
      dueUpdates: missingUpdates.length,
      dueTaskUpdates: openTasks.length,
      createdUpdates,
      createdReports,
      pendingApprovals,
      approvedApprovals,
      rejectedApprovals,
    });
  } catch (err) {
    console.error("[DASHBOARD STATS ERROR]", err);
    res.status(500).send("Something went wrong");
  }
};
