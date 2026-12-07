const mongoose = require('mongoose');
const { Schema } = mongoose;

// A priced quotation for a project, built from line items grouped by room.
// Life cycle: draft → sent → accepted | rejected. A sent or rejected quotation is changed
// by creating a *revision* (same number, revision + 1); sending the revision marks the
// older ones "superseded". Accepted quotations are locked.
const QUOTATION_STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'superseded'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const itemSchema = new Schema({
  room: { type: String, default: '', trim: true, maxlength: 80 },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, default: 'nos', trim: true, maxlength: 20 },
  rate: { type: Number, required: true, min: 0 },
  amount: { type: Number, default: 0 },
});

const quotationSchema = new Schema({
  projectId: { type: Schema.Types.ObjectId, ref: 'project', required: true },
  number: { type: String, required: true },
  revision: { type: Number, default: 1 },
  title: { type: String, required: true, trim: true, maxlength: 150 },
  items: {
    type: [itemSchema],
    validate: { validator: (items) => items.length > 0 && items.length <= 300, message: 'Add between 1 and 300 items' },
  },
  discount: { type: Number, default: 0, min: 0 },
  taxPercent: { type: Number, default: 0, min: 0, max: 100 },
  subtotal: { type: Number, default: 0 },
  taxAmount: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  notes: { type: String, default: '', maxlength: 2000 },
  terms: { type: [String], default: [] },
  validUntil: { type: Date, required: true },
  status: { type: String, enum: QUOTATION_STATUSES, default: 'draft' },
  sentAt: { type: Date, default: null },
  respondedAt: { type: Date, default: null },
  clientNote: { type: String, default: '', maxlength: 1000 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'admin', default: null },
  createdByName: { type: String, default: '' },
}, { timestamps: true });

// Totals are always computed on the server from the items.
quotationSchema.pre('validate', function computeTotals(next) {
  let subtotal = 0;
  this.items.forEach((item) => {
    item.amount = round2(item.quantity * item.rate);
    subtotal += item.amount;
  });
  this.subtotal = round2(subtotal);
  this.discount = round2(Math.min(this.discount || 0, this.subtotal));
  this.taxAmount = round2(((this.subtotal - this.discount) * (this.taxPercent || 0)) / 100);
  this.total = round2(this.subtotal - this.discount + this.taxAmount);
  next();
});

quotationSchema.virtual('displayNumber').get(function displayNumber() {
  return this.revision > 1 ? `${this.number} (Rev ${this.revision})` : this.number;
});
quotationSchema.set('toJSON', { virtuals: true });
quotationSchema.set('toObject', { virtuals: true });

quotationSchema.index({ number: 1, revision: 1 }, { unique: true });
quotationSchema.index({ projectId: 1, createdAt: -1 });

const quotationModel = mongoose.model('quotation', quotationSchema);
module.exports = { quotationModel, QUOTATION_STATUSES, round2 };
