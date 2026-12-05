const mongoose = require('mongoose');
const { Schema } = mongoose;

const commentSchema = new Schema({
  note: {
    type: String,
    required: true,
    minlength: 3,
  },
  priorityLevel: {
    type: String,
    enum: ['low', 'normal', 'medium', 'high'],
    default: 'normal',
  },
  receivedDate: {
    type: Date,
    default: Date.now,
  },
  projectId: {
    type: mongoose.Types.ObjectId,
    ref: 'project',
    required: true,
  },
  resolved: {
    type: Boolean,
    default: false,
  },
});


// Indexes for the queries the app runs most (lookups by project / client).
commentSchema.index({ projectId: 1, receivedDate: -1 });
commentSchema.index({ resolved: 1 });

const commentModel = mongoose.model('comment', commentSchema);
module.exports = { commentModel };
