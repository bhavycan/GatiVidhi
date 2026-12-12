const mongoose = require('mongoose');
const { SPENDING_CATEGORIES } = require('./spendingModel');

// A supplier or contractor the firm buys from. Purchase orders keep a copy of the
// vendor's details, so editing or deleting a vendor never changes an issued order.
const vendorSchema = new mongoose.Schema({
  name:          { type: String, required: true, trim: true, maxlength: 120 },
  contactPerson: { type: String, default: '', trim: true, maxlength: 120 },
  phone:         { type: String, default: '', trim: true, maxlength: 30 },
  email:         { type: String, default: '', trim: true, lowercase: true, maxlength: 120 },
  gstin:         { type: String, default: '', trim: true, uppercase: true, maxlength: 20 },
  address:       { type: String, default: '', trim: true, maxlength: 400 },
  category:      { type: String, enum: SPENDING_CATEGORIES, default: 'material' },
  notes:         { type: String, default: '', trim: true, maxlength: 500 },
}, { timestamps: true });

vendorSchema.index({ name: 1 });

const vendorModel = mongoose.model('vendor', vendorSchema);
module.exports = { vendorModel };
