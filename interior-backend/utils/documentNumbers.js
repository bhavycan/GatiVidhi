// Sequential document numbers per Indian financial year (April–March):
//   QT/26-27/0001   quotation      (QUOTATION_PREFIX, default QT)
//   INV/26-27/0001  invoice        (INVOICE_PREFIX,   default INV)
//   RCT/26-27/0001  payment receipt (RECEIPT_PREFIX,  default RCT)
//   PO/26-27/0001   purchase order (PURCHASE_ORDER_PREFIX, default PO)
const { counterModel } = require('../models/counterModel');

const PREFIXES = {
  quotation: () => process.env.QUOTATION_PREFIX || 'QT',
  invoice: () => process.env.INVOICE_PREFIX || 'INV',
  receipt: () => process.env.RECEIPT_PREFIX || 'RCT',
  purchaseOrder: () => process.env.PURCHASE_ORDER_PREFIX || 'PO',
};

const financialYear = (date = new Date()) => {
  const year = date.getFullYear();
  const start = date.getMonth() >= 3 ? year : year - 1; // April = month 3
  return `${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
};

const nextDocumentNumber = async (kind, date = new Date()) => {
  if (!PREFIXES[kind]) throw new Error(`Unknown document kind: ${kind}`);
  const fy = financialYear(date);
  const counter = await counterModel.findOneAndUpdate(
    { _id: `${kind}:${fy}` },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );
  return `${PREFIXES[kind]()}/${fy}/${String(counter.seq).padStart(4, '0')}`;
};

module.exports = { nextDocumentNumber, financialYear };
