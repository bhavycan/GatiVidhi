// Budget vs actual per project (finance roles only, see routes/budgetRoute.js).
//
//   Contract value  = accepted quotations' totals (incl. GST); without one, the payment plan total.
//   Revenue         = accepted quotations' value before GST (subtotal − discount) — GST is not income.
//   Spent           = spending entries of the project (received purchase orders are booked there).
//   Committed       = purchase orders placed with vendors but not received yet.
//   Profit          = revenue − spent;  projected profit = revenue − spent − committed.
//   Cost budget     = what the firm plans to spend (project.costBudget, optional).
const mongoose = require('mongoose');
const { projectModel } = require('../models/projectModel');
const { quotationModel, round2 } = require('../models/quotationModel');
const { paymentModel } = require('../models/paymentModel');
const { spendingModel, SPENDING_CATEGORIES } = require('../models/spendingModel');
const { purchaseOrderModel } = require('../models/purchaseOrderModel');

const sum = (list, pick) => round2(list.reduce((s, x) => s + (Number(pick(x)) || 0), 0));
const groupBy = (list, key) => {
  const map = new Map();
  list.forEach((x) => {
    const k = String(x[key]);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(x);
  });
  return map;
};

const summarize = ({ project, quotations = [], plan = null, spendings = [], openOrders = [] }) => {
  const hasQuotation = quotations.length > 0;
  const contractValue = hasQuotation ? sum(quotations, (q) => q.total) : round2(plan?.totalAmount || 0);
  const revenue = hasQuotation ? sum(quotations, (q) => q.subtotal - q.discount) : contractValue;
  const collected = plan ? sum(plan.installments.filter((i) => i.status === 'paid'), (i) => i.amount) : 0;
  const spent = sum(spendings, (s) => s.amount);
  const committed = sum(openOrders, (o) => o.total);
  const profit = round2(revenue - spent);
  const projectedProfit = round2(revenue - spent - committed);
  const costBudget = project.costBudget ?? null;

  const flags = [];
  if (costBudget && spent + committed > costBudget) flags.push('over-budget');
  if (revenue > 0 && projectedProfit < 0) flags.push('loss');
  if (!revenue) flags.push('no-contract');

  return {
    projectId: project._id,
    projectName: project.projectName,
    status: project.status,
    revenueSource: hasQuotation ? 'quotation' : plan ? 'payment-plan' : 'none',
    contractValue,
    revenue,
    collected,
    outstanding: round2(Math.max(contractValue - collected, 0)),
    spent,
    committed,
    profit,
    projectedProfit,
    margin: revenue > 0 ? round2((projectedProfit / revenue) * 100) : null,
    costBudget,
    budgetUsed: costBudget ? round2(((spent + committed) / costBudget) * 100) : null,
    flags,
  };
};

// GET /budget/overview — every project's figures plus spending not tied to a project.
module.exports.budgetOverviewController = async (req, res) => {
  try {
    const [projects, quotations, plans, spendings, openOrders] = await Promise.all([
      projectModel.find().select('projectName status +costBudget').lean(),
      quotationModel.find({ status: 'accepted' }).select('projectId subtotal discount total').lean(),
      paymentModel.find().select('projectId totalAmount installments.amount installments.status').lean(),
      spendingModel.find().select('projectId amount').lean(),
      purchaseOrderModel.find({ status: 'ordered' }).select('projectId total').lean(),
    ]);

    const q = groupBy(quotations, 'projectId');
    const s = groupBy(spendings.filter((x) => x.projectId), 'projectId');
    const o = groupBy(openOrders, 'projectId');
    const p = new Map(plans.map((x) => [String(x.projectId), x]));

    const rows = projects
      .map((project) => {
        const id = String(project._id);
        return summarize({ project, quotations: q.get(id), plan: p.get(id), spendings: s.get(id), openOrders: o.get(id) });
      })
      .sort((a, b) => (a.status === 'ongoing' ? 0 : 1) - (b.status === 'ongoing' ? 0 : 1) || a.projectName.localeCompare(b.projectName));

    const active = rows.filter((r) => r.status !== 'cancelled');
    res.status(200).json({
      projects: rows,
      overhead: sum(spendings.filter((x) => !x.projectId), (x) => x.amount),
      totals: {
        contractValue: sum(active, (r) => r.contractValue),
        revenue: sum(active, (r) => r.revenue),
        collected: sum(active, (r) => r.collected),
        spent: sum(active, (r) => r.spent),
        committed: sum(active, (r) => r.committed),
        projectedProfit: sum(active, (r) => r.projectedProfit),
      },
    });
  } catch (err) {
    console.error('[BUDGET OVERVIEW]', err);
    res.status(500).send('Something went wrong');
  }
};

// GET /budget/project/:projectId — one project's figures with breakdowns.
module.exports.budgetProjectController = async (req, res) => {
  const { projectId } = req.params;
  if (!mongoose.isValidObjectId(projectId)) return res.status(404).send('Project not found');
  try {
    const project = await projectModel.findById(projectId).select('projectName status +costBudget').lean();
    if (!project) return res.status(404).send('Project not found');

    const [quotations, plan, spendings, orders] = await Promise.all([
      quotationModel.find({ projectId, status: 'accepted' }).select('number revision title subtotal discount total items').lean(),
      paymentModel.findOne({ projectId }).lean(),
      spendingModel.find({ projectId }).sort({ date: -1 }).lean(),
      purchaseOrderModel.find({ projectId }).select('number vendor.name category status total expectedDate orderedAt receivedAt createdAt').sort({ createdAt: -1 }).lean(),
    ]);
    const openOrders = orders.filter((x) => x.status === 'ordered');
    const summary = summarize({ project, quotations, plan, spendings, openOrders });

    const byCategory = SPENDING_CATEGORIES
      .map((category) => ({
        category,
        spent: sum(spendings.filter((x) => (x.category || 'other') === category), (x) => x.amount),
        committed: sum(openOrders.filter((x) => x.category === category), (x) => x.total),
      }))
      .filter((c) => c.spent || c.committed);

    // Quoted (selling, before discount and GST) vs spent, room by room.
    const rooms = new Map();
    const room = (name) => {
      const key = (name || '').trim() || 'General';
      if (!rooms.has(key)) rooms.set(key, { room: key, quoted: 0, spent: 0 });
      return rooms.get(key);
    };
    quotations.forEach((q) => q.items.forEach((item) => { room(item.room).quoted += item.amount || 0; }));
    spendings.forEach((x) => { room(x.room).spent += x.amount || 0; });
    const byRoom = [...rooms.values()].map((r) => ({ ...r, quoted: round2(r.quoted), spent: round2(r.spent) }));

    res.status(200).json({
      summary,
      byCategory,
      byRoom,
      quotations: quotations.map(({ items: _items, ...q }) => ({ ...q, displayNumber: q.revision > 1 ? `${q.number} (Rev ${q.revision})` : q.number })),
      spendings,
      orders,
    });
  } catch (err) {
    console.error('[BUDGET PROJECT]', err);
    res.status(500).send('Something went wrong');
  }
};

// PUT /budget/project/:projectId { costBudget } — null/empty clears it.
module.exports.setCostBudgetController = async (req, res) => {
  const { projectId } = req.params;
  if (!mongoose.isValidObjectId(projectId)) return res.status(404).send('Project not found');
  const raw = req.body?.costBudget;
  const costBudget = raw === null || raw === '' || raw === undefined ? null : Number(raw);
  if (costBudget !== null && (!Number.isFinite(costBudget) || costBudget < 0)) return res.status(400).send('Enter a valid budget amount');
  try {
    const project = await projectModel.findByIdAndUpdate(projectId, { costBudget }, { new: true }).select('+costBudget').lean();
    if (!project) return res.status(404).send('Project not found');
    res.status(200).json({ costBudget: project.costBudget ?? null });
  } catch (err) {
    console.error('[BUDGET SET]', err);
    res.status(500).send('Something went wrong');
  }
};

module.exports.summarizeBudget = summarize;
