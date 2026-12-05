const mongoose = require('mongoose');

const workerUpdateSchema = new mongoose.Schema({
  workerId:  { type: mongoose.Schema.Types.ObjectId, ref: 'worker', required: true },
  projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'project', required: true },
  notes:        { type: String, default: '' },
  updateImages: { type: [String], default: [] },
  updateVideos: { type: [String], default: [] },
  date:   { type: Date, default: Date.now },
  status: { type: String, enum: ['pending', 'used', 'retake'], default: 'pending' },
});


// Indexes for the queries the app runs most (lookups by project / client).
workerUpdateSchema.index({ projectId: 1, date: -1 });
workerUpdateSchema.index({ workerId: 1, date: -1 });

const WorkerUpdate = mongoose.model('workerupdate', workerUpdateSchema);
module.exports = { workerUpdateModel: WorkerUpdate };
