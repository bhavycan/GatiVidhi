const mongoose = require('mongoose');
const { Schema } = mongoose;
const { SPENDING_CATEGORIES } = require('./spendingModel');
const { round2 } = require('./quotationModel');

// A purchase order to a vendor for one project.
// Life cycle: draft → ordered → received; draft or ordered → cancelled.
// Receiving an order books its cost as spending entries (one per room); moving it
// back to "ordered" removes them again (purchase.controller.js).
const PURCHASE_ORDER_STATUSES = ['draft', 'ordered', 'received', 'cancelled'];

const itemSchema = new Schema({
  room: { type: String, default: '', trim: true, maxlength: 80 },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, default: 'nos', trim: true, maxlength: 20 },
  rate: { type: Number, required: true, min: 0 },
  amount: { type: Number, default: 0 },
});

const vendorSnapshotSchema = new Schema({
  name: { type: String, required: true },
  contactPerson: { type: String, default: '' },
  phone: { type: String, default: '' },
  email: { type: String, default: '' },
  gstin: { type: String, default: '' },
  address: { type: String, default: '' },
}, { _id: false });

const purchaseOrderSchema = new Schema({
  number: { type: String, required: true, unique: true },
  projectId: { type: Schema.Types.ObjectId, ref: 'project', required: true },
  projectName: { type: String, default: '' },
  vendorId: { type: Schema.Types.ObjectId, ref: 'vendor', default: null },
  vendor: { type: vendorSnapshotSchema, required: true },
  category: { type: String, enum: SPENDING_CATEGORIES, default: 'material' },
  items: {
    type: [itemSchema],
    validate: { validator: (items) => items.length > 0 && items.length <= 300, message: 'Add between 1 and 300 items' },
  },
  taxPercent: { type: Number, default: 0, min: 0, max: 100 },
  subtotal: { type: Number, default: 0 },
  taxAmount: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  expectedDate: { type: Date, default: null },
  deliveryAddress: { type: String, default: '', trim: true, maxlength: 400 },
  notes: { type: String, default: '', trim: true, maxlength: 2000 },
  status: { type: String, enum: PURCHASE_ORDER_STATUSES, default: 'draft' },
  orderedAt: { type: Date, default: null },
  receivedAt: { type: Date, default: null },
  cancelledAt: { type: Date, default: null },
  quotationId: { type: Schema.Types.ObjectId, ref: 'quotation', default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: 'admin', default: null },
  createdByName: { type: String, default: '' },
}, { timestamps: true });

// Totals are always computed on the server from the items.
purchaseOrderSchema.pre('validate', function computeTotals(next) {
  let subtotal = 0;
  this.items.forEach((item) => {
    item.amount = round2(item.quantity * item.rate);
    subtotal += item.amount;
  });
  this.subtotal = round2(subtotal);
  this.taxAmount = round2((this.subtotal * (this.taxPercent || 0)) / 100);
  this.total = round2(this.subtotal + this.taxAmount);
  next();
});

purchaseOrderSchema.index({ projectId: 1, createdAt: -1 });
purchaseOrderSchema.index({ status: 1 });

const purchaseOrderModel = mongoose.model('purchaseorder', purchaseOrderSchema);
module.exports = { purchaseOrderModel, PURCHASE_ORDER_STATUSES };
