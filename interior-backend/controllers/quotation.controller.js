// Quotations: the team prices the work room by room, sends it to the client, and the
// client accepts or declines it in the app. See models/quotationModel.js for the life cycle.
const mongoose = require('mongoose');
const { quotationModel } = require('../models/quotationModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const { paymentModel } = require('../models/paymentModel');
const brand = require('../config/brand');
const sendEmail = require('../utils/emailNotification');
const { nextDocumentNumber } = require('../utils/documentNumbers');
const { notifyClient, notifyTeam } = require('../utils/notify');
const { projectScope } = require('../utils/teamAccess');
const { describeQuotation, quotationNumber, money } = require('../utils/pdfDocuments');
const { documentFormat, sendDocument } = require('../utils/officeDocuments');

const CLIENT_VISIBLE = ['sent', 'accepted', 'rejected'];
const DAY_MS = 24 * 60 * 60 * 1000;

const endOfDay = (date) => {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
};
const isExpired = (q) => endOfDay(q.validUntil) < new Date();

const withDisplay = (q) => {
  const plain = typeof q.toObject === 'function' ? q.toObject() : q;
  return { ...plain, displayNumber: quotationNumber(plain), expired: plain.status === 'sent' && isExpired(plain) };
};

// Validates and normalises the editable fields; returns { fields } or { error }.
const readQuotationInput = (body, { partial = false } = {}) => {
  const fields = {};
  if (!partial || body.title !== undefined) {
    const title = String(body.title || '').trim();
    if (!title) return { error: 'Give the quotation a title' };
    fields.title = title.slice(0, 150);
  }
  if (!partial || body.items !== undefined) {
    if (!Array.isArray(body.items) || body.items.length === 0) return { error: 'Add at least one item' };
    if (body.items.length > 300) return { error: 'A quotation can have at most 300 items' };
    const items = [];
    for (const raw of body.items) {
      const description = String(raw?.description || '').trim();
      const quantity = Number(raw?.quantity);
      const rate = Number(raw?.rate);
      if (!description) return { error: 'Every item needs a description' };
      if (!Number.isFinite(quantity) || quantity < 0) return { error: `Invalid quantity for "${description}"` };
      if (!Number.isFinite(rate) || rate < 0) return { error: `Invalid rate for "${description}"` };
      items.push({
        room: String(raw.room || '').trim().slice(0, 80),
        description: description.slice(0, 500),
        quantity,
        unit: String(raw.unit || 'nos').trim().slice(0, 20) || 'nos',
        rate,
      });
    }
    fields.items = items;
  }
  if (body.discount !== undefined) {
    const discount = Number(body.discount || 0);
    if (!Number.isFinite(discount) || discount < 0) return { error: 'Invalid discount' };
    fields.discount = discount;
  }
  if (body.taxPercent !== undefined) {
    const taxPercent = Number(body.taxPercent || 0);
    if (!Number.isFinite(taxPercent) || taxPercent < 0 || taxPercent > 100) return { error: 'Tax must be between 0 and 100%' };
    fields.taxPercent = taxPercent;
  }
  if (body.notes !== undefined) fields.notes = String(body.notes || '').slice(0, 2000);
  if (body.terms !== undefined) {
    const terms = Array.isArray(body.terms) ? body.terms : String(body.terms || '').split('\n');
    fields.terms = terms.map((t) => String(t).trim()).filter(Boolean).slice(0, 30).map((t) => t.slice(0, 400));
  }
  if (body.validUntil !== undefined) {
    const validUntil = new Date(body.validUntil);
    if (Number.isNaN(validUntil.getTime())) return { error: 'Invalid validity date' };
    fields.validUntil = validUntil;
  }
  return { fields };
};

const loadForPdf = async (quotation) => {
  const project = await projectModel.findById(quotation.projectId).select('projectName clientId squareFeet').lean();
  const client = project ? await userModel.findById(project.clientId).select('name email phone').lean() : null;
  return { project, client };
};

// ── Admin ───────────────────────────────────────────────────────────────────

// GET /quotation/defaults — prefill values for a new quotation
module.exports.quotationDefaultsController = (req, res) =>
  res.status(200).json({
    taxPercent: brand.defaultTaxPercent,
    terms: brand.quotationTerms,
    validUntil: new Date(Date.now() + brand.quotationValidDays * DAY_MS),
  });

// GET /quotation/all?projectId= — quotations of the projects this member can see
module.exports.listQuotationsController = async (req, res) => {
  try {
    const filter = await projectScope(req.admin);
    if (req.query.projectId) {
      if (!mongoose.isValidObjectId(req.query.projectId)) return res.status(400).send('Invalid project');
      const allowed = !filter.projectId || filter.projectId.$in.some((id) => String(id) === req.query.projectId);
      if (!allowed) return res.status(403).send('You are not on the team for this project');
      filter.projectId = req.query.projectId;
    }
    const quotations = await quotationModel.find(filter).populate('projectId', 'projectName').sort({ createdAt: -1 }).lean();
    res.status(200).json({ quotations: quotations.map(withDisplay) });
  } catch (error) {
    console.error('[QUOTATION LIST]', error);
    res.status(500).send('Something went wrong');
  }
};

// GET /quotation/:id
module.exports.getQuotationController = async (req, res) => {
  try {
    const quotation = await quotationModel.findById(req.params.id).populate('projectId', 'projectName').lean();
    if (!quotation) return res.status(404).send('Quotation not found');
    res.status(200).json({ quotation: withDisplay(quotation) });
  } catch (error) {
    console.error('[QUOTATION GET]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /quotation — new draft
module.exports.createQuotationController = async (req, res) => {
  const { projectId } = req.body;
  if (!mongoose.isValidObjectId(projectId)) return res.status(400).send('Choose a project');
  const { fields, error } = readQuotationInput(req.body);
  if (error) return res.status(400).send(error);

  try {
    if (!(await projectModel.exists({ _id: projectId }))) return res.status(404).send('Project not found');
    const quotation = await quotationModel.create({
      taxPercent: brand.defaultTaxPercent,
      terms: brand.quotationTerms,
      validUntil: new Date(Date.now() + brand.quotationValidDays * DAY_MS),
      ...fields,
      projectId,
      number: await nextDocumentNumber('quotation'),
      createdBy: req.admin._id,
      createdByName: req.admin.name || '',
    });
    await quotation.populate('projectId', 'projectName');
    res.status(201).json({ quotation: withDisplay(quotation) });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).send(Object.values(err.errors)[0]?.message || 'Invalid quotation');
    console.error('[QUOTATION CREATE]', err);
    res.status(500).send('Something went wrong');
  }
};

// PUT /quotation/:id — edit a draft
module.exports.updateQuotationController = async (req, res) => {
  const { fields, error } = readQuotationInput(req.body, { partial: true });
  if (error) return res.status(400).send(error);
  try {
    const quotation = await quotationModel.findById(req.params.id);
    if (!quotation) return res.status(404).send('Quotation not found');
    if (quotation.status !== 'draft') return res.status(400).send('Only drafts can be edited. Create a revision instead.');
    Object.assign(quotation, fields);
    await quotation.save();
    await quotation.populate('projectId', 'projectName');
    res.status(200).json({ quotation: withDisplay(quotation) });
  } catch (err) {
    if (err.name === 'ValidationError') return res.status(400).send(Object.values(err.errors)[0]?.message || 'Invalid quotation');
    console.error('[QUOTATION UPDATE]', err);
    res.status(500).send('Something went wrong');
  }
};

// POST /quotation/:id/send — share a draft with the client
module.exports.sendQuotationController = async (req, res) => {
  try {
    const quotation = await quotationModel.findById(req.params.id);
    if (!quotation) return res.status(404).send('Quotation not found');
    if (quotation.status !== 'draft') return res.status(400).send('This quotation was already sent');
    if (isExpired(quotation)) return res.status(400).send('The validity date is in the past. Change it before sending.');

    quotation.status = 'sent';
    quotation.sentAt = new Date();
    await quotation.save();

    // Older versions of the same quotation are replaced by this one.
    await quotationModel.updateMany(
      { number: quotation.number, _id: { $ne: quotation._id }, status: { $in: ['sent', 'rejected'] } },
      { $set: { status: 'superseded' } }
    );

    const label = quotationNumber(quotation);
    await notifyClient(quotation.projectId, 'quotation', `New quotation ${label}: ${quotation.title} (${money(quotation.total)}) is ready for your review`);

    const { project, client } = await loadForPdf(quotation);
    if (client?.email) {
      sendEmail(
        {
          name: client.name,
          email: client.email,
          subject: `Quotation ${label} for ${project?.projectName || 'your project'} — ${brand.companyName}`,
          projectName: project?.projectName,
          number: label,
          title: quotation.title,
          total: money(quotation.total),
          validUntil: new Date(quotation.validUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }),
          itemCount: quotation.items.length,
        },
        'quotation'
      ).catch((err) => console.error('[QUOTATION EMAIL]', err.message || err));
    }

    await quotation.populate('projectId', 'projectName');
    res.status(200).json({ quotation: withDisplay(quotation) });
  } catch (error) {
    console.error('[QUOTATION SEND]', error);
    res.status(500).send('Something went wrong');
  }
};

// POST /quotation/:id/revise — copy a sent/declined quotation into a new draft revision
module.exports.reviseQuotationController = async (req, res) => {
  try {
    const source = await quotationModel.findById(req.params.id).lean();
    if (!source) return res.status(404).send('Quotation not found');
    if (!['sent', 'rejected', 'superseded'].includes(source.status)) {
      return res.status(400).send(source.status === 'accepted'
        ? 'Accepted quotations are final. Create a new quotation for extra work.'
        : 'Edit the draft directly instead');
    }
    const openDraft = await quotationModel.findOne({ number: source.number, status: 'draft' }).select('_id').lean();
    if (openDraft) return res.status(400).send('A draft revision of this quotation already exists');

    const latest = await quotationModel.findOne({ number: source.number }).sort({ revision: -1 }).select('revision').lean();
    const revision = await quotationModel.create({
      projectId: source.projectId,
      number: source.number,
      revision: (latest?.revision || source.revision) + 1,
      title: source.title,
      items: source.items.map(({ room, description, quantity, unit, rate }) => ({ room, description, quantity, unit, rate })),
      discount: source.discount,
      taxPercent: source.taxPercent,
      notes: source.notes,
      terms: source.terms,
      validUntil: new Date(Math.max(Date.now() + brand.quotationValidDays * DAY_MS, new Date(source.validUntil).getTime())),
      createdBy: req.admin._id,
      createdByName: req.admin.name || '',
    });
    await revision.populate('projectId', 'projectName');
    res.status(201).json({ quotation: withDisplay(revision) });
  } catch (error) {
    console.error('[QUOTATION REVISE]', error);
    res.status(500).send('Something went wrong');
  }
};

// DELETE /quotation/:id — accepted quotations are kept as the agreed scope
module.exports.deleteQuotationController = async (req, res) => {
  try {
    const quotation = await quotationModel.findById(req.params.id);
    if (!quotation) return res.status(404).send('Quotation not found');
    if (quotation.status === 'accepted') return res.status(400).send('Accepted quotations cannot be deleted');
    await quotation.deleteOne();
    res.status(200).send('Quotation deleted');
  } catch (error) {
    console.error('[QUOTATION DELETE]', error);
    res.status(500).send('Something went wrong');
  }
};

// GET /quotation/:id/pdf[?format=pdf|xlsx|docx]
module.exports.quotationPdfController = async (req, res) => {
  const format = documentFormat(req.query.format);
  if (!format) return res.status(400).send('Unknown format — use pdf, xlsx or docx');
  try {
    const quotation = await quotationModel.findById(req.params.id).lean();
    if (!quotation) return res.status(404).send('Quotation not found');
    const { project, client } = await loadForPdf(quotation);
    await sendDocument(res, describeQuotation({ quotation, project, client }), format);
  } catch (error) {
    console.error('[QUOTATION DOCUMENT]', error);
    res.status(500).send('Could not create the document');
  }
};

// ── Client ──────────────────────────────────────────────────────────────────

const clientProject = async (email) => {
  const user = await userModel.findOne({ email }).select('_id name').lean();
  if (!user) return {};
  const project = await projectModel.findOne({ clientId: user._id }).select('_id projectName').lean();
  return { user, project };
};

// The client's own quotation (never drafts or superseded versions), or null.
const ownQuotation = async (req, { lean = true } = {}) => {
  if (!mongoose.isValidObjectId(req.params.id)) return {};
  const { user, project } = await clientProject(req.user.email);
  if (!project) return {};
  const query = quotationModel.findOne({ _id: req.params.id, projectId: project._id, status: { $in: CLIENT_VISIBLE } });
  const quotation = lean ? await query.lean() : await query;
  return { user, project, quotation };
};

// GET /quotation/my
module.exports.myQuotationsController = async (req, res) => {
  try {
    const { project } = await clientProject(req.user.email);
    if (!project) return res.status(200).json({ quotations: [], projectName: null, hasPaymentPlan: false });
    const [quotations, plan] = await Promise.all([
      quotationModel
        .find({ projectId: project._id, status: { $in: CLIENT_VISIBLE } })
        .select('-createdBy')
        .sort({ sentAt: -1, createdAt: -1 })
        .lean(),
      paymentModel.exists({ projectId: project._id }),
    ]);
    res.status(200).json({ quotations: quotations.map(withDisplay), projectName: project.projectName, hasPaymentPlan: Boolean(plan) });
  } catch (error) {
    console.error('[QUOTATION MY]', error);
    res.status(500).send('Something went wrong');
  }
};

// GET /quotation/my/:id/pdf[?format=pdf|xlsx|docx]
module.exports.myQuotationPdfController = async (req, res) => {
  const format = documentFormat(req.query.format);
  if (!format) return res.status(400).send('Unknown format — use pdf, xlsx or docx');
  try {
    const { quotation, project, user } = await ownQuotation(req);
    if (!quotation) return res.status(404).send('Quotation not found');
    const client = await userModel.findById(user._id).select('name email phone').lean();
    const fullProject = await projectModel.findById(project._id).select('projectName squareFeet').lean();
    await sendDocument(res, describeQuotation({ quotation, project: fullProject, client }), format);
  } catch (error) {
    console.error('[QUOTATION MY DOCUMENT]', error);
    res.status(500).send('Could not create the document');
  }
};

// POST /quotation/my/:id/accept | /decline  { note }
const respond = (status) => async (req, res) => {
  try {
    const { quotation, project, user } = await ownQuotation(req, { lean: false });
    if (!quotation) return res.status(404).send('Quotation not found');
    if (quotation.status !== 'sent') return res.status(400).send(`This quotation was already ${quotation.status === 'rejected' ? 'declined' : quotation.status}`);
    if (status === 'accepted' && isExpired(quotation)) {
      return res.status(400).send('This quotation has expired. Please ask us for an updated one.');
    }
    const note = String(req.body?.note || '').trim().slice(0, 1000);
    if (status === 'rejected' && !note) return res.status(400).send('Please tell us what you would like changed');

    quotation.status = status;
    quotation.respondedAt = new Date();
    quotation.clientNote = note;
    await quotation.save();

    const label = quotationNumber(quotation);
    notifyTeam(project._id, {
      title: `Quotation ${status === 'accepted' ? 'accepted 🎉' : 'declined'} · ${project.projectName}`,
      body: `${user.name} ${status === 'accepted' ? 'accepted' : 'declined'} ${label} (${money(quotation.total)})${note ? `: ${note.slice(0, 120)}` : ''}`,
      url: '/admin/quotations',
      tag: `quotation-${quotation._id}`,
      kind: 'quotation',
    });
    res.status(200).json({ quotation: withDisplay(quotation) });
  } catch (error) {
    console.error('[QUOTATION RESPOND]', error);
    res.status(500).send('Something went wrong');
  }
};

module.exports.acceptQuotationController = respond('accepted');
module.exports.declineQuotationController = respond('rejected');
