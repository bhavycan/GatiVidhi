const mongoose = require('mongoose');

// What the money was spent on. Used for the budget-vs-actual breakdown (budget.controller.js).
const SPENDING_CATEGORIES = ['material', 'labour', 'contractor', 'transport', 'design', 'other'];

const spendingSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true, maxlength: 200 },
  amount:      { type: Number, required: true, min: 0 },
  date:        { type: Date,   default: Date.now },
  projectId:   { type: mongoose.Schema.Types.ObjectId, ref: 'project', default: null },
  projectName: { type: String, default: 'General' },
  category:    { type: String, enum: SPENDING_CATEGORIES, default: 'other' },
  room:        { type: String, default: '', trim: true, maxlength: 80 },
  notes:       { type: String, default: '', trim: true, maxlength: 500 },
  // Set when the entry was created by receiving a purchase order; such entries are
  // changed through the order, not deleted by hand.
  purchaseOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'purchaseorder', default: null },
}, { timestamps: true });


// Indexes for the queries the app runs most (lookups by project / client).
spendingSchema.index({ date: -1 });
spendingSchema.index({ projectId: 1 });
spendingSchema.index({ purchaseOrderId: 1 });

const spendingModel = mongoose.model('spending', spendingSchema);
module.exports = { spendingModel, SPENDING_CATEGORIES };
