const bcrypt = require("bcrypt");
const path = require("path");
const { userModel, validateUser } = require("../models/userModel");
const { projectModel } = require("../models/projectModel");
const { reportModel } = require("../models/reportModel");
const { updateModel } = require("../models/updateModel");
const sendEmail = require("../utils/emailNotification");
const brand = require('../config/brand');
const generatePassword = require("../utils/passwordGenerator");
const { createOtpStore } = require("../utils/otpStore");
const { signToken, setAuthCookie, clearAuthCookie, revokeToken } = require("../utils/authTokens");
const { deleteProjectCascade } = require("../utils/projectCleanup");
const { projectScope } = require('../utils/teamAccess');
const { removeSubscriptionsOf } = require('../utils/push');
const { deleteCloudinaryUrls } = require('../utils/cloudinary');

const otpStore = createOtpStore();

const hashPassword = async (plain) => bcrypt.hash(plain, await bcrypt.genSalt(10));
const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

// ── Admin: client management ────────────────────────────────────────────────

module.exports.userCreateController = async (req, res) => {
  const { name, phone } = req.body;
  const email = normalizeEmail(req.body.email);
  const password = generatePassword();
  const { error } = validateUser({ name, email, password, phone });
  if (error) return res.status(400).send(error.details?.[0]?.message || "Invalid entry");

  try {
    if (await userModel.exists({ email })) return res.status(400).send("A client with this email already exists");
    if (await userModel.exists({ phone })) return res.status(400).send("A client with this phone number already exists");

    const user = await userModel.create({ name, email, phone, password: await hashPassword(password) });

    // Credentials are emailed in the background; account creation does not wait for SMTP.
    sendEmail(
      {
        name: user.name,
        email: user.email,
        password,
        role: "client",
        loginUrl: brand.appLink("/user/login"),
        subject: `Your ${brand.appName} login details — ${brand.companyName}`,
      },
      "credentials"
    ).catch(() => {});

    const { password: _omit, ...safeUser } = user.toObject();
    res.status(201).send(safeUser);
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).send(Object.values(error.errors)[0]?.message || "Invalid entry");
    }
    if (error.code === 11000) return res.status(400).send("A client with this email or phone already exists");
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.userUpdateController = async (req, res) => {
  const { id, name, phone } = req.body;
  if (!id || !name || !phone) return res.status(400).send("Name and phone are required");
  try {
    const user = await userModel.findById(id);
    if (!user) return res.status(404).send("Client not found");
    user.name = name;
    user.phone = phone;
    await user.save();
    res.status(200).json({ message: "Client updated successfully" });
  } catch (error) {
    if (error.code === 11000) return res.status(400).send("Another client already uses this phone number");
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.userDeleteController = async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).send("Client ID is required");
  try {
    const user = await userModel.findById(id);
    if (!user) return res.status(404).send("Client not found");

    const project = await projectModel.findOne({ clientId: id });
    if (project) await deleteProjectCascade(project);

    await userModel.deleteOne({ _id: id });
    await removeSubscriptionsOf('user', id);
    if (user.avatarUrl) deleteCloudinaryUrls([user.avatarUrl]).catch(() => {});
    console.log(`[CLIENT DELETE] Client ${user.name} (${id}) and all related data deleted`);
    res.status(200).send("Client and all related data deleted successfully");
  } catch (error) {
    console.error("[CLIENT DELETE ERROR]", error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.userGetAllController = async (req, res) => {
  try {
    // Designers only see the clients of the projects they work on.
    const scope = await projectScope(req.admin, '_id');
    const filter = scope._id ? { _id: { $in: await projectModel.find(scope).distinct('clientId') } } : {};
    const users = await userModel.find(filter).select("-password").sort({ _id: -1 }).lean();
    res.status(200).json({ users });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Something went wrong" });
  }
};

// ── Client auth ─────────────────────────────────────────────────────────────

module.exports.userLogInController = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const { password } = req.body;
    if (!email || !password) return res.status(400).send("Email and password are required");

    const user = await userModel.findOne({ email });
    if (!user) return res.status(400).send("No account found with this email");
    if (!(await bcrypt.compare(password, user.password))) return res.status(400).send("Incorrect password");

    setAuthCookie(res, "user", signToken("user", { email: user.email }));
    return res.status(200).send("Logged in successfully");
  } catch (error) {
    console.error("[LOGIN] Error:", error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.userLogOutController = async (req, res) => {
  try {
    await revokeToken(req.cookies.token);
    clearAuthCookie(res, "user");
    res.status(200).send("Logged out successfully");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

// ── Password reset (logged out) ─────────────────────────────────────────────

module.exports.forgotPasswordSendOtpController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  if (!email) return res.status(400).send("Email is required");
  try {
    const user = await userModel.findOne({ email });
    if (!user) return res.status(404).send("No account found with this email");
    const otp = otpStore.issue(user.email);
    await sendEmail({ name: user.name, email: user.email, otp, subject: `${brand.appName} password reset code`, purpose: 'reset' }, 'otp');
    res.status(200).send("OTP sent to your email");
  } catch (error) {
    console.error(error);
    res.status(500).send("Failed to send OTP email. Please try again.");
  }
};

module.exports.forgotPasswordResetController = async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const { otp, newPassword } = req.body;
  if (!email || !otp || !newPassword) return res.status(400).send("All fields are required");
  if (String(newPassword).length < 6) return res.status(400).send("Password must be at least 6 characters");
  try {
    const user = await userModel.findOne({ email });
    if (!user) return res.status(404).send("No account found with this email");
    const otpError = otpStore.verify(user.email, otp);
    if (otpError) return res.status(400).send(otpError);
    user.password = await hashPassword(newPassword);
    await user.save();
    res.status(200).send("Password reset successfully");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

// ── Logged-in client: own profile ───────────────────────────────────────────

module.exports.sendOtpController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email });
    if (!user) return res.status(404).send("User not found");
    const otp = otpStore.issue(user.email);
    await sendEmail({ name: user.name, email: user.email, otp, subject: `${brand.appName} password change code`, purpose: 'change' }, 'otp');
    res.status(200).send("OTP sent to your email");
  } catch (error) {
    console.error(error);
    res.status(500).send("Failed to send OTP email. Please try again.");
  }
};

module.exports.verifyOtpChangePasswordController = async (req, res) => {
  const { otp, newPassword } = req.body;
  if (!otp || !newPassword) return res.status(400).send("OTP and new password are required");
  if (String(newPassword).length < 6) return res.status(400).send("Password must be at least 6 characters");
  try {
    const user = await userModel.findOne({ email: req.user.email });
    if (!user) return res.status(404).send("User not found");
    const otpError = otpStore.verify(user.email, otp);
    if (otpError) return res.status(400).send(otpError);
    user.password = await hashPassword(newPassword);
    await user.save();
    res.status(200).send("Password changed successfully");
  } catch (error) {
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

module.exports.updateSelfController = async (req, res) => {
  const { name, phone } = req.body;
  if (!name || !phone) return res.status(400).send("Name and phone are required");
  try {
    const user = await userModel.findOne({ email: req.user.email });
    if (!user) return res.status(404).send("User not found");
    user.name = name;
    user.phone = phone;
    await user.save();
    res.status(200).json({ message: "Profile updated successfully", user: { name: user.name, email: user.email, phone: user.phone } });
  } catch (error) {
    if (error.code === 11000) return res.status(400).send("This phone number is already in use");
    console.error(error);
    res.status(500).send("Something went wrong");
  }
};

// The client started or dismissed the demo tour: stop offering it on the dashboard.
module.exports.userTourSeenController = async (req, res) => {
  try {
    const user = await userModel.findOneAndUpdate(
      { email: req.user.email, tourSeenAt: null },
      { $set: { tourSeenAt: new Date() } },
      { new: true }
    ).select("tourSeenAt").lean();
    const current = user || await userModel.findOne({ email: req.user.email }).select("tourSeenAt").lean();
    if (!current) return res.status(404).json({ message: "User not found" });
    res.status(200).json({ tourSeenAt: current.tourSeenAt });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Something went wrong" });
  }
};

module.exports.userProfileController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email }).select("-password").lean();
    if (!user) return res.status(404).json({ message: "User not found" });

    const project = await projectModel.findOne({ clientId: user._id }).lean();

    const report = project
      ? await reportModel.findOne({ projectId: project._id }).sort({ PublishedDate: -1 }).lean()
      : null;

    const lastUpdate = project
      ? await updateModel.findOne({ projectId: project._id }).sort({ createdAt: -1 }).lean()
      : null;

    res.status(200).json({ user, project, lastUpdate, report });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to load profile from backend" });
  }
};
