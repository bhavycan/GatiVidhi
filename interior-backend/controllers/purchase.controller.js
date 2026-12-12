// Vendors and purchase orders (finance roles only, see routes/purchaseRoute.js).
// Receiving an order books its cost as spending entries, which feed the budget-vs-actual
// screen (budget.controller.js); moving it back to "ordered" removes them again.
const mongoose = require('mongoose');
const { vendorModel } = require('../models/vendorModel');
const { purchaseOrderModel, PURCHASE_ORDER_STATUSES } = require('../models/purchaseOrderModel');
const { spendingModel, SPENDING_CATEGORIES } = require('../models/spendingModel');
const { projectModel } = require('../models/projectModel');
const { quotationModel, round2 } = require('../models/quotationModel');
const { nextDocumentNumber } = require('../utils/documentNumbers');
const { describePurchaseOrder } = require('../utils/pdfDocuments');
const { documentFormat, sendDocument } = require('../utils/officeDocuments');

const isId = (id) => mongoose.isValidObjectId(String(id || ''));
const text = (value, max) => String(value ?? '').trim().slice(0, max);

// ── Vendors ─────────────────────────────────────────────────────────────────

const vendorFields = (body) => {
  const fields = {
    name: text(body.name, 120),
    contactPerson: text(body.contactPerson, 120),
    phone: text(body.phone, 30),
    email: text(body.email, 120),
    gstin: text(body.gstin, 20),
    address: text(body.address, 400),
    notes: text(body.notes, 500),
  };
  if (body.category !== undefined) fields.category = body.category;
  return fields;
};

const vendorError = (fields) => {
  if (!fields.name) return 'Vendor name is required';
  if (fields.category && !SPENDING_CATEGORIES.includes(fields.category)) return 'Unknown category';
  if (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) return 'Enter a valid email or leave it empty';
  return null;
};

module.exports.listVendorsController = async (req, res) => {
  try {
    const [vendors, stats] = await Promise.all([
      vendorModel.find().sort({ name: 1 }).lean(),
      purchaseOrderModel.aggregate([
        { $match: { vendorId: { $ne: null }, status: { $in: ['ordered', 'received'] } } },
        { $group: { _id: '$vendorId', orders: { $sum: 1 }, value: { $sum: '$total' } } },
      ]),
    ]);
    const byVendor = new Map(stats.map((s) => [String(s._id), s]));
    res.status(200).json({
      vendors: vendors.map((v) => ({ ...v, orderCount: byVendor.get(String(v._id))?.orders || 0, orderValue: round2(byVendor.get(String(v._id))?.value || 0) })),
    });
  } catch (err) {
    console.error('[VENDORS]', err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.createVendorController = async (req, res) => {
  const fields = vendorFields(req.body || {});
  const error = vendorError(fields);
  if (error) return res.status(400).send(error);
  try {
    const vendor = await vendorModel.create(fields);
    res.status(201).json({ vendor });
  } catch (err) {
    console.error('[VENDOR CREATE]', err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.updateVendorController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Vendor not found');
  const fields = vendorFields(req.body || {});
  const error = vendorError(fields);
  if (error) return res.status(400).send(error);
  try {
    const vendor = await vendorModel.findByIdAndUpdate(req.params.id, fields, { new: true, runValidators: true });
    if (!vendor) return res.status(404).send('Vendor not found');
    res.status(200).json({ vendor });
  } catch (err) {
    console.error('[VENDOR UPDATE]', err);
    res.status(500).send('Something went wrong');
  }
};

// Orders keep their own copy of the vendor's details, so deleting a vendor is safe.
module.exports.deleteVendorController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Vendor not found');
  try {
    const vendor = await vendorModel.findByIdAndDelete(req.params.id);
    if (!vendor) return res.status(404).send('Vendor not found');
    res.status(200).send('Vendor deleted');
  } catch (err) {
    console.error('[VENDOR DELETE]', err);
    res.status(500).send('Something went wrong');
  }
};

// ── Purchase orders ─────────────────────────────────────────────────────────

const parseItems = (items) => {
  if (!Array.isArray(items)) return { error: 'Add at least one item' };
  const clean = [];
  for (const raw of items) {
    const description = text(raw?.description, 500);
    if (!description) continue;
    const quantity = Number(raw.quantity);
    const rate = Number(raw.rate);
    if (!Number.isFinite(quantity) || quantity < 0) return { error: `Check the quantity of "${description}"` };
    if (!Number.isFinite(rate) || rate < 0) return { error: `Check the rate of "${description}"` };
    clean.push({ room: text(raw.room, 80), description, quantity, unit: text(raw.unit, 20) || 'nos', rate });
  }
  if (!clean.length) return { error: 'Add at least one item with a description' };
  if (clean.length > 300) return { error: 'An order can have at most 300 items' };
  return { items: clean };
};

const parseDate = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
};

// Shared by create and update: validates the editable fields of an order.
const orderFields = async (body) => {
  const { items, error } = parseItems(body.items);
  if (error) return { error };
  const taxPercent = Number(body.taxPercent ?? 0);
  if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) return { error: 'GST % must be between 0 and 100' };
  const category = body.category || 'material';
  if (!SPENDING_CATEGORIES.includes(category)) return { error: 'Unknown category' };
  const expectedDate = parseDate(body.expectedDate);
  if (expectedDate === undefined) return { error: 'Invalid delivery date' };

  if (!isId(body.vendorId)) return { error: 'Choose a vendor' };
  const vendor = await vendorModel.findById(body.vendorId).lean();
  if (!vendor) return { error: 'Vendor not found' };

  const fields = {
    vendorId: vendor._id,
    vendor: {
      name: vendor.name,
      contactPerson: vendor.contactPerson,
      phone: vendor.phone,
      email: vendor.email,
      gstin: vendor.gstin,
      address: vendor.address,
    },
    category,
    items,
    taxPercent,
    expectedDate,
    deliveryAddress: text(body.deliveryAddress, 400),
    notes: text(body.notes, 2000),
  };
  if (body.quotationId !== undefined) fields.quotationId = isId(body.quotationId) ? body.quotationId : null;
  return { fields };
};

module.exports.listOrdersController = async (req, res) => {
  const filter = {};
  if (req.query.projectId) {
    if (!isId(req.query.projectId)) return res.status(400).send('Invalid project');
    filter.projectId = req.query.projectId;
  }
  if (req.query.status) {
    if (!PURCHASE_ORDER_STATUSES.includes(req.query.status)) return res.status(400).send('Unknown status');
    filter.status = req.query.status;
  }
  try {
    const orders = await purchaseOrderModel.find(filter).sort({ createdAt: -1 }).limit(500).lean();
    res.status(200).json({ orders });
  } catch (err) {
    console.error('[PO LIST]', err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.getOrderController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Purchase order not found');
  try {
    const order = await purchaseOrderModel.findById(req.params.id).lean();
    if (!order) return res.status(404).send('Purchase order not found');
    res.status(200).json({ order });
  } catch (err) {
    console.error('[PO GET]', err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.createOrderController = async (req, res) => {
  const body = req.body || {};
  if (!isId(body.projectId)) return res.status(400).send('Choose a project');
  try {
    const project = await projectModel.findById(body.projectId).select('projectName').lean();
    if (!project) return res.status(404).send('Project not found');
    const { fields, error } = await orderFields(body);
    if (error) return res.status(400).send(error);

    const order = await purchaseOrderModel.create({
      ...fields,
      number: await nextDocumentNumber('purchaseOrder'),
      projectId: project._id,
      projectName: project.projectName,
      createdBy: req.admin._id,
      createdByName: req.admin.name || '',
    });
    res.status(201).json({ order });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).send(Object.values(err.errors)[0]?.message || 'Check the order');
    console.error('[PO CREATE]', err);
    res.status(500).send('Something went wrong');
  }
};

// Only drafts can be edited; an order already sent to the vendor is cancelled and re-raised instead.
module.exports.updateOrderController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Purchase order not found');
  try {
    const order = await purchaseOrderModel.findById(req.params.id);
    if (!order) return res.status(404).send('Purchase order not found');
    if (order.status !== 'draft') return res.status(409).send('Only draft orders can be edited');
    const { fields, error } = await orderFields(req.body || {});
    if (error) return res.status(400).send(error);
    order.set(fields);
    await order.save();
    res.status(200).json({ order });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).send(Object.values(err.errors)[0]?.message || 'Check the order');
    console.error('[PO UPDATE]', err);
    res.status(500).send('Something went wrong');
  }
};

// The order's cost as spending entries, one per room (GST spread in proportion).
const bookSpendings = async (order) => {
  const byRoom = new Map();
  order.items.forEach((item) => byRoom.set(item.room || '', (byRoom.get(item.room || '') || 0) + item.amount));
  const factor = order.subtotal > 0 ? order.total / order.subtotal : 1;
  const entries = [...byRoom.entries()]
    .map(([room, amount]) => ({
      name: `${order.vendor.name} · ${order.number}`,
      amount: round2(amount * factor),
      date: order.receivedAt || new Date(),
      projectId: order.projectId,
      projectName: order.projectName,
      category: order.category,
      room,
      notes: `Purchase order ${order.number}`,
      purchaseOrderId: order._id,
    }))
    .filter((e) => e.amount > 0);
  if (entries.length) await spendingModel.insertMany(entries);
};

const TRANSITIONS = {
  draft: ['ordered', 'cancelled'],
  ordered: ['received', 'cancelled', 'draft'],
  received: ['ordered'],
  cancelled: [],
};

// POST /purchase/orders/:id/status { status }
module.exports.setOrderStatusController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Purchase order not found');
  const next = req.body?.status;
  if (!PURCHASE_ORDER_STATUSES.includes(next)) return res.status(400).send('Unknown status');
  try {
    const order = await purchaseOrderModel.findById(req.params.id);
    if (!order) return res.status(404).send('Purchase order not found');
    if (!TRANSITIONS[order.status].includes(next)) {
      return res.status(409).send(`A ${order.status} order cannot be marked ${next}`);
    }

    const previous = order.status;
    order.status = next;
    const now = new Date();
    if (next === 'ordered' && previous === 'draft') order.orderedAt = now;
    if (next === 'received') order.receivedAt = parseDate(req.body.receivedAt) || now;
    if (next === 'cancelled') order.cancelledAt = now;
    if (previous === 'received') order.receivedAt = null;
    if (next === 'draft') order.orderedAt = null;
    await order.save();

    if (next === 'received') await bookSpendings(order);
    if (previous === 'received') await spendingModel.deleteMany({ purchaseOrderId: order._id });

    res.status(200).json({ order });
  } catch (err) {
    console.error('[PO STATUS]', err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.deleteOrderController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Purchase order not found');
  try {
    const order = await purchaseOrderModel.findById(req.params.id).select('status');
    if (!order) return res.status(404).send('Purchase order not found');
    if (!['draft', 'cancelled'].includes(order.status)) return res.status(409).send('Only draft or cancelled orders can be deleted');
    await order.deleteOne();
    res.status(200).send('Purchase order deleted');
  } catch (err) {
    console.error('[PO DELETE]', err);
    res.status(500).send('Something went wrong');
  }
};

// GET /purchase/orders/:id/document[?format=pdf|xlsx|docx]
module.exports.orderDocumentController = async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).send('Purchase order not found');
  const format = documentFormat(req.query.format);
  if (!format) return res.status(400).send('Unknown format — use pdf, xlsx or docx');
  try {
    const order = await purchaseOrderModel.findById(req.params.id).lean();
    if (!order) return res.status(404).send('Purchase order not found');
    await sendDocument(res, describePurchaseOrder({ order }), format);
  } catch (err) {
    console.error('[PO DOCUMENT]', err);
    res.status(500).send('Could not create the document');
  }
};

// GET /purchase/quotation-items/:projectId — items of the project's accepted quotations,
// to start an order from. Rates are left out: quotation rates are selling prices.
module.exports.quotationItemsController = async (req, res) => {
  if (!isId(req.params.projectId)) return res.status(400).send('Invalid project');
  try {
    const quotations = await quotationModel
      .find({ projectId: req.params.projectId, status: 'accepted' })
      .select('number revision title items')
      .sort({ createdAt: 1 })
      .lean();
    res.status(200).json({
      quotations: quotations.map((q) => ({
        _id: q._id,
        displayNumber: q.revision > 1 ? `${q.number} (Rev ${q.revision})` : q.number,
        title: q.title,
        items: q.items.map(({ room, description, quantity, unit }) => ({ room, description, quantity, unit })),
      })),
    });
  } catch (err) {
    console.error('[PO QUOTATION ITEMS]', err);
    res.status(500).send('Something went wrong');
  }
};
