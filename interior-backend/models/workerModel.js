const Joi = require('joi');
const mongoose = require('mongoose');
const { Schema } = mongoose;

const workerSchema = new Schema({
  name: { type: String, required: true },
  avatarUrl: { type: String, default: null }, // profile photo (utils/avatar.js)
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true },
  adminId: { type: String, default: null },
  // A worker can be on several sites at once (older databases had a single assignedProjectId;
  // utils/migrations.js moves it into this list on boot).
  assignedProjectIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'project' }], default: [] },
  updateImages: { type: [String], default: [] },
  date: { type: Date, default: Date.now },
  notes: { type: String },
  notifications: [{
    message: { type: String, required: true },
    tag: { type: String }, // same tag as the push sent with it (utils/notify.js)
    createdAt: { type: Date, default: Date.now },
    read: { type: Boolean, default: false },
  }],
});

const validateWorker = (worker) => {
  const schema = Joi.object({
    name: Joi.string().required(),
    email: Joi.string().email().required(),
    password: Joi.string().required(),
    adminId: Joi.string().optional().allow(null),
    assignedProjectIds: Joi.array().items(Joi.string().custom((value, helpers) => {
      if (!mongoose.Types.ObjectId.isValid(value)) return helpers.error('any.invalid');
      return value;
    }, 'ObjectId Validation')).optional(),
    updateImages: Joi.array().items(Joi.string()).optional(),
    date: Joi.date().optional(),
    notes: Joi.string().optional(),
  });

  return schema.validate(worker);
};


// Indexes for the queries the app runs most (lookups by project / client).
workerSchema.index({ assignedProjectIds: 1 });

const Worker = mongoose.model('worker', workerSchema);
module.exports = { workerModel: Worker, validateWorker };
