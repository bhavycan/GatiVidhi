const mongoose = require('mongoose');

// AI Aspiration library: interior images the team generated with AI, shared by the whole firm.
const AI_IMAGE_CATEGORIES = [
  'Mandir / Pooja room',
  'Living room',
  'Bedroom',
  'Kitchen',
  'Dining area',
  'Bathroom',
  'Kids room',
  'Study / Home office',
  'Wardrobe',
  'TV unit',
  'Foyer / Entrance',
  'Balcony',
  'False ceiling',
  'Other',
];

const aiImageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, required: true, enum: AI_IMAGE_CATEGORIES },
    prompt: { type: String, trim: true, maxlength: 1000, default: '' },
    style: { type: String, trim: true, maxlength: 60, default: '' },
    imageUrl: { type: String, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'admin' },
    createdByName: { type: String, default: '' },
  },
  { timestamps: true }
);

aiImageSchema.index({ category: 1, createdAt: -1 });

const aiImageModel = mongoose.model('aiimage', aiImageSchema);
module.exports = { aiImageModel, AI_IMAGE_CATEGORIES };
