const mongoose = require('mongoose');
const { paymentModel } = require('../models/paymentModel');
const { spendingModel, SPENDING_CATEGORIES } = require('../models/spendingModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const sendEmail = require('../utils/emailNotification');
const brand = require('../config/brand');
const { notifyClient } = require('../utils/notify');
const { nextDocumentNumber } = require('../utils/documentNumbers');
const { describeInstallment } = require('../utils/pdfDocuments');
const { documentFormat, sendDocument } = require('../utils/officeDocuments');

const formatINR = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN')}`;

const notifyPayment = (projectId, message) => notifyClient(projectId, 'payment', message);

// GET /payment/my — client: the payment schedule of their own project
module.exports.getMyPaymentPlanController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email }).select('_id').lean();
    const project = user ? await projectModel.findOne({ clientId: user._id }).select('_id projectName').lean() : null;
    if (!project) return res.status(200).json({ plan: null, projectName: null });

    const plan = await paymentModel.findOne({ projectId: project._id }).lean();
    if (!plan) return res.status(200).json({ plan: null, projectName: project.projectName });

    const installments = [...plan.installments].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    const paid = installments.filter((i) => i.status === 'paid').reduce((sum, i) => sum + i.amount, 0);
    res.status(200).json({
      projectName: project.projectName,
      plan: {
        totalAmount: plan.totalAmount,
        paidAmount: paid,
        balance: Math.max(plan.totalAmount - paid, 0),
        // Internal reminder bookkeeping is not shown to clients.
        installments: installments.map(({ lastReminderAt: _r, ...rest }) => rest),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.createPaymentPlanController = async (req, res) => {
  const { projectId, totalAmount, installments } = req.body;
  if (!projectId || !totalAmount || !Array.isArray(installments) || installments.length === 0) {
    return res.status(400).send('projectId, totalAmount and at least one installment are required');
  }

  try {
    const project = await projectModel.findById(projectId);
    if (!project) return res.status(404).send('Project not found');

    const existing = await paymentModel.findOne({ projectId });
    if (existing) return res.status(400).send('Payment plan already exists for this project');

    const plan = await paymentModel.create({ projectId, totalAmount, installments });
    await notifyPayment(projectId, `Your payment schedule (${formatINR(totalAmount)} in ${installments.length} installment${installments.length === 1 ? '' : 's'}) is now available`);
    const populated = await plan.populate('projectId', 'projectName');
    res.status(201).json({ plan: populated });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.getPaymentPlanController = async (req, res) => {
  const { projectId } = req.params;
  try {
    const plan = await paymentModel.findOne({ projectId }).populate('projectId', 'projectName');
    if (!plan) return res.status(404).send('No payment plan found');
    res.status(200).json({ plan });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.getAllPaymentPlansController = async (req, res) => {
  try {
    const plans = await paymentModel.find({}).populate('projectId', 'projectName');
    res.status(200).json({ plans });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.markInstallmentPaidController = async (req, res) => {
  const { planId, installmentId } = req.body;
  if (!planId || !installmentId) return res.status(400).send('planId and installmentId are required');

  try {
    const plan = await paymentModel.findById(planId);
    if (!plan) return res.status(404).send('Payment plan not found');

    const installment = plan.installments.id(installmentId);
    if (!installment) return res.status(404).send('Installment not found');

    const wasPaid = installment.status === 'paid';
    installment.status = 'paid';
    installment.paidAt = installment.paidAt || new Date();
    if (!installment.receiptNumber) installment.receiptNumber = await nextDocumentNumber('receipt', installment.paidAt);
    await plan.save();
    if (!wasPaid) await notifyPayment(plan.projectId, `Payment of ${formatINR(installment.amount)} received — thank you!`);

    const populated = await plan.populate('projectId', 'projectName');
    res.status(200).json({ plan: populated });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.updatePaymentPlanController = async (req, res) => {
  const { planId, totalAmount, installments } = req.body;
  if (!planId) return res.status(400).send('planId is required');

  try {
    const plan = await paymentModel.findById(planId);
    if (!plan) return res.status(404).send('Payment plan not found');

    plan.totalAmount = totalAmount ?? plan.totalAmount;
    if (Array.isArray(installments)) {
      // Issued invoice/receipt numbers stay with their installment even if the client omits them.
      const issued = new Map(plan.installments.map((i) => [String(i._id), i]));
      plan.installments = installments.map((ins) => {
        const before = ins._id ? issued.get(String(ins._id)) : null;
        return before
          ? { ...ins, invoiceNumber: before.invoiceNumber, receiptNumber: before.receiptNumber }
          : ins;
      });
    }
    await plan.save();

    const populated = await plan.populate('projectId', 'projectName');
    res.status(200).json({ plan: populated });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.editInstallmentController = async (req, res) => {
  const { planId, installmentId, amount, dueDate, notes } = req.body;
  if (!planId || !installmentId) return res.status(400).send('planId and installmentId are required');

  try {
    const plan = await paymentModel.findById(planId);
    if (!plan) return res.status(404).send('Payment plan not found');

    const installment = plan.installments.id(installmentId);
    if (!installment) return res.status(404).send('Installment not found');

    if (amount !== undefined) installment.amount = parseFloat(amount);
    if (dueDate !== undefined) installment.dueDate = dueDate;
    if (notes !== undefined) installment.notes = notes;

    await plan.save();
    const populated = await plan.populate('projectId', 'projectName');
    res.status(200).json({ plan: populated });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.getDueInstallmentsController = async (req, res) => {
  try {
    const now = new Date();
    const plans = await paymentModel.find({}).populate({
      path: 'projectId',
      select: 'projectName clientId',
      populate: { path: 'clientId', select: 'name email' },
    });

    const due = [];
    plans.forEach(plan => {
      plan.installments.forEach(ins => {
        if (ins.status === 'pending' && new Date(ins.dueDate) < now) {
          due.push({
            planId: plan._id,
            installmentId: ins._id,
            amount: ins.amount,
            dueDate: ins.dueDate,
            notes: ins.notes,
            lastReminderAt: ins.lastReminderAt,
            projectName: plan.projectId?.projectName || 'Unknown',
            projectId: plan.projectId?._id,
            clientName: plan.projectId?.clientId?.name || 'Client',
            clientEmail: plan.projectId?.clientId?.email || null,
          });
        }
      });
    });

    // Sort by most overdue first
    due.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
    res.status(200).json({ due });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.sendPaymentReminderController = async (req, res) => {
  const { planId, installmentId } = req.body;
  if (!planId || !installmentId) return res.status(400).send('planId and installmentId are required');

  try {
    const plan = await paymentModel.findById(planId).populate({
      path: 'projectId',
      select: 'projectName clientId',
      populate: { path: 'clientId', select: 'name email' },
    });
    if (!plan) return res.status(404).send('Payment plan not found');

    const installment = plan.installments.id(installmentId);
    if (!installment) return res.status(404).send('Installment not found');

    const client = plan.projectId?.clientId;
    if (!client?.email) return res.status(400).send('Client email not found');

    const dueDateFormatted = new Date(installment.dueDate).toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric',
    });

    await sendEmail(
      {
        name: client.name,
        email: client.email,
        projectName: plan.projectId.projectName,
        amount: installment.amount.toLocaleString('en-IN'),
        dueDate: dueDateFormatted,
        notes: installment.notes || '',
        subject: `Payment reminder: ₹${installment.amount.toLocaleString('en-IN')} due ${dueDateFormatted} — ${brand.companyName}`,
      },
      'paymentReminder'
    );

    installment.lastReminderAt = new Date();
    await plan.save();

    res.status(200).json({ message: 'Reminder sent', lastReminderAt: installment.lastReminderAt });
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.deletePaymentPlanController = async (req, res) => {
  const { planId } = req.body;
  if (!planId) return res.status(400).send('planId is required');

  try {
    await paymentModel.findByIdAndDelete(planId);
    res.status(200).send('Payment plan deleted');
  } catch (err) {
    console.error(err);
    res.status(500).send('Something went wrong');
  }
};

// POST /payment/spending — add a spending entry
// { name, amount, date?, projectId?, category?, room?, notes? } — without a project it is overhead ("General").
module.exports.addSpendingController = async (req, res) => {
  const { name, amount, date, projectId, category, room, notes } = req.body || {};
  const value = Number(amount);
  if (!name || !String(name).trim() || !Number.isFinite(value) || value <= 0) {
    return res.status(400).json({ message: 'A name and an amount above zero are required' });
  }
  if (category && !SPENDING_CATEGORIES.includes(category)) return res.status(400).json({ message: 'Unknown category' });
  const when = date ? new Date(date) : new Date();
  if (Number.isNaN(when.getTime())) return res.status(400).json({ message: 'Invalid date' });
  try {
    let project = null;
    if (projectId) {
      if (!mongoose.isValidObjectId(projectId)) return res.status(400).json({ message: 'Invalid project' });
      project = await projectModel.findById(projectId).select('projectName').lean();
      if (!project) return res.status(404).json({ message: 'Project not found' });
    }
    const spending = await spendingModel.create({
      name: String(name).trim().slice(0, 200),
      amount: Math.round(value * 100) / 100,
      date: when,
      projectId: project?._id || null,
      projectName: project?.projectName || 'General',
      category: category || 'other',
      room: String(room || '').trim().slice(0, 80),
      notes: String(notes || '').trim().slice(0, 500),
    });
    return res.status(201).json({ spending });
  } catch (err) {
    console.error('[SPENDING ADD ERROR]', err);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// GET /payment/spendings[?projectId=] — spending entries (newest first)
module.exports.getSpendingsController = async (req, res) => {
  const filter = {};
  if (req.query.projectId) {
    if (req.query.projectId === 'general') filter.projectId = null;
    else if (mongoose.isValidObjectId(req.query.projectId)) filter.projectId = req.query.projectId;
    else return res.status(400).json({ message: 'Invalid project' });
  }
  try {
    const spendings = await spendingModel.find(filter).sort({ date: -1 }).lean();
    return res.status(200).json({ spendings });
  } catch (err) {
    console.error('[SPENDING GET ERROR]', err);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// DELETE /payment/spending/:id — remove a spending entry. Entries booked by receiving a
// purchase order are changed through the order (mark it "ordered" again).
module.exports.deleteSpendingController = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Not found' });
  try {
    const spending = await spendingModel.findById(req.params.id).select('purchaseOrderId notes').lean();
    if (!spending) return res.status(404).json({ message: 'Not found' });
    if (spending.purchaseOrderId) {
      return res.status(409).json({ message: `This cost comes from a received purchase order. Undo "received" on the order in Purchases to remove it.` });
    }
    await spendingModel.deleteOne({ _id: req.params.id });
    return res.status(200).json({ message: 'Deleted' });
  } catch (err) {
    console.error('[SPENDING DELETE ERROR]', err);
    return res.status(500).json({ message: 'Something went wrong' });
  }
};

// ── Invoices & receipts ─────────────────────────────────────────────────────

// Gives the installment its document number the first time it is issued: an invoice number
// while it is pending, a receipt number once it is paid. Numbers are never reused.
const issueDocumentNumber = async (plan, installment) => {
  const field = installment.status === 'paid' ? 'receiptNumber' : 'invoiceNumber';
  if (installment[field]) return;
  const number = await nextDocumentNumber(field === 'receiptNumber' ? 'receipt' : 'invoice', installment.paidAt || new Date());
  const result = await paymentModel.updateOne(
    { _id: plan._id, installments: { $elemMatch: { _id: installment._id, [field]: null } } },
    { $set: { [`installments.$.${field}`]: number } }
  );
  if (result.modifiedCount) installment[field] = number;
  else installment[field] = (await paymentModel.findById(plan._id).lean()).installments.find((i) => String(i._id) === String(installment._id))?.[field];
};

const installmentDocument = async (res, plan, installment, format) => {
  await issueDocumentNumber(plan, installment);
  const project = await projectModel.findById(plan.projectId).select('projectName clientId').lean();
  const client = project ? await userModel.findById(project.clientId).select('name email phone').lean() : null;
  await sendDocument(res, describeInstallment({ plan, installment, project, client }), format);
};

// GET /payment/document/:planId/:installmentId[?format=pdf|xlsx|docx] — team (finance roles)
module.exports.installmentDocumentController = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.planId)) return res.status(404).send('Installment not found');
  const format = documentFormat(req.query.format);
  if (!format) return res.status(400).send('Unknown format — use pdf, xlsx or docx');
  try {
    const plan = await paymentModel.findById(req.params.planId).lean();
    const installment = plan?.installments.find((i) => String(i._id) === req.params.installmentId);
    if (!installment) return res.status(404).send('Installment not found');
    await installmentDocument(res, plan, installment, format);
  } catch (err) {
    console.error('[PAYMENT DOCUMENT]', err);
    res.status(500).send('Could not create the document');
  }
};

// GET /payment/my/document/:installmentId[?format=pdf|xlsx|docx] — client: invoice or receipt for their own installment
module.exports.myInstallmentDocumentController = async (req, res) => {
  const format = documentFormat(req.query.format);
  if (!format) return res.status(400).send('Unknown format — use pdf, xlsx or docx');
  try {
    const user = await userModel.findOne({ email: req.user.email }).select('_id').lean();
    const project = user ? await projectModel.findOne({ clientId: user._id }).select('_id').lean() : null;
    const plan = project ? await paymentModel.findOne({ projectId: project._id }).lean() : null;
    const installment = plan?.installments.find((i) => String(i._id) === req.params.installmentId);
    if (!installment) return res.status(404).send('Installment not found');
    await installmentDocument(res, plan, installment, format);
  } catch (err) {
    console.error('[PAYMENT MY DOCUMENT]', err);
    res.status(500).send('Could not create the document');
  }
};
