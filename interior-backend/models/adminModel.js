const mongoose = require("mongoose");
const { Schema } = mongoose;

// Team roles (see utils/teamAccess.js for what each one may do):
//   owner    — everything, including managing the team (the ADMIN_EMAIL account is always an owner)
//   manager  — every project, clients, workers and finance; cannot manage the team
//   designer — only the projects they are assigned to (project.team); no finance or client management
const TEAM_ROLES = ["owner", "manager", "designer"];

const adminSchema = new Schema({
  name: { type: String, required: true, trim: true },
  avatarUrl: { type: String, default: null }, // profile photo (utils/avatar.js)
  email: {
    type: String,
    required: true,
    unique: true,
    // Any address with a dot in the domain: allows "+" tags and long endings (.design, .studio)
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Please enter a valid email address"],
    lowercase: true,
    trim: true,
  },
  password: { type: String, required: true },
  phone: { type: String, default: "" },
  teamRole: { type: String, enum: TEAM_ROLES, default: "designer" },
  lastLoginAt: { type: Date, default: null },
}, { timestamps: true });

const admin = mongoose.model('admin', adminSchema);
module.exports = { adminModel: admin, TEAM_ROLES };
