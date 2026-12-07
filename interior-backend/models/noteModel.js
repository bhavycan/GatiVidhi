const mongoose = require('mongoose');

// Personal to-do notes. Each team member has their own list; notes created before team
// accounts existed have no adminId and belong to the owners.
const noteSchema = new mongoose.Schema({
  title: { type: String, required: true },
  body:  { type: String, default: '' },
  done:  { type: Boolean, default: false },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'admin', default: null },
}, { timestamps: true });

noteSchema.index({ adminId: 1, createdAt: -1 });

const noteModel = mongoose.model('note', noteSchema);
module.exports = { noteModel };
