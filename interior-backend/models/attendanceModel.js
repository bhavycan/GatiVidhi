const mongoose = require('mongoose');

// One row per worker, project and day (`day` = YYYY-MM-DD in India time, utils/dates.js).
// Created when the worker taps "Check in" or sends site photos, or by a team member.
const attendanceSchema = new mongoose.Schema({
  workerId:    { type: mongoose.Schema.Types.ObjectId, ref: 'worker', required: true },
  workerName:  { type: String, default: '' },
  projectId:   { type: mongoose.Schema.Types.ObjectId, ref: 'project', required: true },
  projectName: { type: String, default: '' },
  day:         { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  checkInAt:   { type: Date, default: Date.now },
  checkOutAt:  { type: Date, default: null },
  source:      { type: String, enum: ['check-in', 'photos', 'team'], default: 'check-in' },
  photoUploads: { type: Number, default: 0 },
  markedBy:    { type: String, default: '' }, // team member's name when source = team
}, { timestamps: true });

attendanceSchema.index({ workerId: 1, projectId: 1, day: 1 }, { unique: true });
attendanceSchema.index({ day: 1 });
attendanceSchema.index({ projectId: 1, day: 1 });

const attendanceModel = mongoose.model('attendance', attendanceSchema);
module.exports = { attendanceModel };
