// Branded A4 PDFs: quotations, invoices and payment receipts.
// Rendered on demand with pdfkit (no browser needed) using the bundled Poppins font,
// which includes the ₹ sign. Every firm detail comes from config/brand.js.
const path = require('path');
const PDFDocument = require('pdfkit');
const brand = require('../config/brand');

const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const FONTS = {
  regular: path.join(FONT_DIR, 'Poppins-Regular.ttf'),
  medium: path.join(FONT_DIR, 'Poppins-Medium.ttf'),
  bold: path.join(FONT_DIR, 'Poppins-SemiBold.ttf'),
};

const PAGE = { width: 595.28, height: 841.89, margin: 40 };
const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const FOOTER_SPACE = 50;
const INK = '#1f1f29';
const MUTED = '#6b6b7b';
const LINE = '#e6e1ec';

// ── Formatting ──────────────────────────────────────────────────────────────

const money = (n) =>
  `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (n) => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const formatDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

// A light tint of the brand colour for table headers and boxes.
const tint = (hex, amount = 0.9) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#f4eef8';
  const n = parseInt(m[1], 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('')}`;
};

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const twoDigits = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const threeDigits = (n) =>
  [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', n % 100 ? twoDigits(n % 100) : ''].filter(Boolean).join(' ');

// Indian numbering: crore, lakh, thousand.
const integerWords = (value) => {
  let n = Math.floor(value);
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1e3); n %= 1e3;
  if (crore) parts.push(`${integerWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));
  return parts.join(' ');
};

const amountInWords = (amount) => {
  const total = Math.round((Number(amount) || 0) * 100);
  const rupees = Math.floor(total / 100);
  const paise = total % 100;
  return `Rupees ${integerWords(rupees)}${paise ? ` and ${twoDigits(paise)} Paise` : ''} Only`;
};

// ── Logo (optional COMPANY_LOGO_URL, cached) ────────────────────────────────

let logoCache = { url: null, buffer: null, fetchedAt: 0 };
const loadLogo = async () => {
  const url = brand.logoUrl;
  if (!url) return null;
  const fresh = logoCache.url === url && Date.now() - logoCache.fetchedAt < 60 * 60 * 1000;
  if (fresh) return logoCache.buffer;
  let buffer = null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const bytes = Buffer.from(await res.arrayBuffer());
      const isPng = bytes.subarray(0, 4).toString('hex') === '89504e47';
      const isJpeg = bytes.subarray(0, 2).toString('hex') === 'ffd8';
      if (isPng || isJpeg) buffer = bytes;
      else console.warn('[PDF] COMPANY_LOGO_URL must point to a PNG or JPEG image');
    }
  } catch (error) {
    console.warn('[PDF] Could not load COMPANY_LOGO_URL:', error.message);
  }
  logoCache = { url, buffer, fetchedAt: Date.now() };
  return buffer;
};

// ── Shared layout ───────────────────────────────────────────────────────────

const createDoc = (title) => {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: { Title: title, Author: brand.companyName, Creator: brand.appName },
  });
  doc.registerFont('regular', FONTS.regular);
  doc.registerFont('medium', FONTS.medium);
  doc.registerFont('bold', FONTS.bold);
  doc.font('regular').fillColor(INK);
  return doc;
};

const toBuffer = (doc) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });

const bottomLimit = () => PAGE.height - PAGE.margin - FOOTER_SPACE;

// Adds a page when `height` more points would run into the footer.
const ensureSpace = (doc, height, onNewPage) => {
  if (doc.y + height <= bottomLimit()) return false;
  doc.addPage();
  doc.y = PAGE.margin;
  if (onNewPage) onNewPage();
  return true;
};

// Company block on the left, document title + meta lines on the right.
const drawHeader = (doc, { title, meta, logo }) => {
  const color = brand.primaryColor;
  doc.rect(0, 0, PAGE.width, 6).fill(color);

  let leftX = PAGE.margin;
  const top = PAGE.margin;
  if (logo) {
    try {
      doc.image(logo, leftX, top, { fit: [56, 56] });
      leftX += 66;
    } catch {
      /* unreadable image: skip the logo */
    }
  }
  const leftWidth = 300 - (leftX - PAGE.margin);
  doc.font('bold').fontSize(17).fillColor(INK).text(brand.companyName, leftX, top, { width: leftWidth });
  if (brand.tagline) doc.font('regular').fontSize(8.5).fillColor(MUTED).text(brand.tagline, leftX, doc.y, { width: leftWidth });
  const contact = [brand.address, [brand.supportPhone, brand.supportEmail].filter(Boolean).join('  ·  '), brand.website]
    .filter(Boolean);
  doc.moveDown(0.3);
  contact.forEach((line) => doc.font('regular').fontSize(8.5).fillColor(MUTED).text(line, leftX, doc.y, { width: leftWidth }));
  if (brand.gstin) doc.font('medium').fontSize(8.5).fillColor(INK).text(`GSTIN: ${brand.gstin}`, leftX, doc.y, { width: leftWidth });
  const leftBottom = doc.y;

  const rightX = PAGE.margin + 300;
  const rightWidth = CONTENT_WIDTH - 300;
  doc.font('bold').fontSize(20).fillColor(color).text(title, rightX, top, { width: rightWidth, align: 'right' });
  doc.moveDown(0.2);
  meta.forEach(([label, value]) => {
    const y = doc.y;
    doc.font('medium').fontSize(9);
    const valueWidth = doc.widthOfString(value);
    doc.fillColor(INK).text(value, rightX, y, { width: rightWidth, align: 'right', lineBreak: false });
    doc.font('regular').fontSize(9).fillColor(MUTED)
      .text(label, rightX, y, { width: rightWidth - valueWidth - 8, align: 'right', lineBreak: false });
    doc.y = y + 14;
  });

  doc.y = Math.max(leftBottom, doc.y) + 14;
  doc.moveTo(PAGE.margin, doc.y).lineTo(PAGE.width - PAGE.margin, doc.y).lineWidth(1).strokeColor(LINE).stroke();
  doc.y += 14;
};

// Two side-by-side boxes, e.g. "Bill to" and "Project".
const drawPartyBoxes = (doc, boxes) => {
  const gap = 14;
  const width = (CONTENT_WIDTH - gap * (boxes.length - 1)) / boxes.length;
  const top = doc.y;
  let maxBottom = top;
  boxes.forEach((box, i) => {
    const x = PAGE.margin + i * (width + gap);
    doc.font('bold').fontSize(8).fillColor(brand.primaryColor).text(box.label.toUpperCase(), x + 10, top + 9, { width: width - 20, characterSpacing: 0.6 });
    doc.font('bold').fontSize(10.5).fillColor(INK).text(box.title || '—', x + 10, doc.y + 2, { width: width - 20 });
    (box.lines || []).filter(Boolean).forEach((line) =>
      doc.font('regular').fontSize(8.5).fillColor(MUTED).text(line, x + 10, doc.y, { width: width - 20 })
    );
    maxBottom = Math.max(maxBottom, doc.y + 9);
  });
  boxes.forEach((_, i) => {
    const x = PAGE.margin + i * (width + gap);
    doc.roundedRect(x, top, width, maxBottom - top, 6).lineWidth(0.8).strokeColor(LINE).stroke();
  });
  doc.y = maxBottom + 16;
};

// Generic table: columns [{ key, label, width, align }], rows of objects (strings),
// optional section rows { section: 'Living room', right: '₹…' }.
const drawTable = (doc, columns, rows) => {
  const color = brand.primaryColor;
  const padX = 6;
  const drawHead = () => {
    const y = doc.y;
    doc.rect(PAGE.margin, y, CONTENT_WIDTH, 22).fill(tint(color, 0.88));
    let x = PAGE.margin;
    columns.forEach((col) => {
      doc.font('bold').fontSize(8).fillColor(INK).text(col.label, x + padX, y + 7, { width: col.width - padX * 2, align: col.align || 'left' });
      x += col.width;
    });
    doc.y = y + 22;
  };
  drawHead();

  rows.forEach((row, index) => {
    if (row.section) {
      ensureSpace(doc, 26, drawHead);
      const y = doc.y + 4;
      doc.font('bold').fontSize(9).fillColor(color).text(row.section, PAGE.margin + padX, y + 4, { width: CONTENT_WIDTH * 0.6 });
      if (row.right) doc.font('medium').fontSize(8.5).fillColor(MUTED).text(row.right, PAGE.margin, y + 4, { width: CONTENT_WIDTH - padX, align: 'right' });
      doc.y = y + 20;
      return;
    }
    doc.font('regular').fontSize(8.5);
    const heights = columns.map((col) => doc.heightOfString(String(row[col.key] ?? ''), { width: col.width - padX * 2 }));
    const subHeight = row.sub ? doc.fontSize(7.5).heightOfString(row.sub, { width: columns[1].width - padX * 2 }) + 2 : 0;
    const rowHeight = Math.max(...heights, 10) + subHeight + 12;
    ensureSpace(doc, rowHeight, drawHead);

    const y = doc.y;
    if (index % 2 === 1) doc.rect(PAGE.margin, y, CONTENT_WIDTH, rowHeight).fill('#faf8fc');
    let x = PAGE.margin;
    columns.forEach((col, ci) => {
      doc.font(col.bold ? 'medium' : 'regular').fontSize(8.5).fillColor(INK)
        .text(String(row[col.key] ?? ''), x + padX, y + 6, { width: col.width - padX * 2, align: col.align || 'left' });
      if (ci === 1 && row.sub) doc.font('regular').fontSize(7.5).fillColor(MUTED).text(row.sub, x + padX, doc.y + 1, { width: col.width - padX * 2 });
      x += col.width;
    });
    doc.moveTo(PAGE.margin, y + rowHeight).lineTo(PAGE.width - PAGE.margin, y + rowHeight).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + rowHeight;
  });
  doc.y += 10;
};

// Right-aligned totals block; the last line is highlighted.
const drawTotals = (doc, lines) => {
  const width = 230;
  const x = PAGE.width - PAGE.margin - width;
  ensureSpace(doc, lines.length * 20 + 30);
  lines.forEach(([label, value], i) => {
    const last = i === lines.length - 1;
    const y = doc.y;
    if (last) {
      doc.roundedRect(x, y, width, 26, 5).fill(brand.primaryColor);
      doc.font('bold').fontSize(10.5).fillColor('#ffffff').text(label, x + 10, y + 7, { width: width / 2 });
      doc.text(value, x + 10, y + 7, { width: width - 20, align: 'right' });
      doc.y = y + 32;
    } else {
      doc.font('regular').fontSize(9).fillColor(MUTED).text(label, x + 10, y, { width: width / 2 });
      doc.font('medium').fillColor(INK).text(value, x + 10, y, { width: width - 20, align: 'right' });
      doc.y = y + 18;
    }
  });
};

const drawParagraphBlock = (doc, heading, paragraphs, { numbered = false } = {}) => {
  const items = paragraphs.filter(Boolean);
  if (!items.length) return;
  ensureSpace(doc, 40);
  doc.font('bold').fontSize(9).fillColor(INK).text(heading, PAGE.margin, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.2);
  items.forEach((text, i) => {
    doc.font('regular').fontSize(8.5).fillColor(MUTED);
    ensureSpace(doc, doc.heightOfString(text, { width: CONTENT_WIDTH - 14 }) + 4);
    doc.text(numbered ? `${i + 1}.  ${text}` : text, PAGE.margin, doc.y, { width: CONTENT_WIDTH, paragraphGap: 2 });
  });
  doc.moveDown(0.8);
};

// Diagonal stamp such as DRAFT or PAID, drawn under the content of the first page.
const drawStamp = (doc, text, color) => {
  doc.switchToPage(0);
  doc.save();
  doc.rotate(-24, { origin: [PAGE.width / 2, PAGE.height / 2] });
  doc.font('bold').fontSize(86).fillColor(color).fillOpacity(0.08)
    .text(text, 0, PAGE.height / 2 - 60, { width: PAGE.width, align: 'center', lineBreak: false });
  doc.restore();
  doc.fillOpacity(1);
};

const drawFooters = (doc, note) => {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const y = PAGE.height - PAGE.margin - 18;
    doc.moveTo(PAGE.margin, y - 8).lineTo(PAGE.width - PAGE.margin, y - 8).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('regular').fontSize(7.5).fillColor(MUTED)
      .text(note, PAGE.margin, y, { width: CONTENT_WIDTH - 80, lineBreak: false, height: 12 });
    doc.text(`Page ${i - range.start + 1} of ${range.count}`, PAGE.width - PAGE.margin - 80, y, { width: 80, align: 'right', lineBreak: false });
  }
};

const clientLines = (client) => [client?.email, client?.phone].filter(Boolean);

// ── Document descriptions ───────────────────────────────────────────────────
// Each document is described once, independent of file type; renderPdf (here) and
// renderXlsx / renderDocx (utils/officeDocuments.js) draw the same description, so the
// PDF, Excel and Word versions always show the same numbers.
//
// { filename, docTitle, heading, meta: [[label, value]], parties: [{ label, title, lines }],
//   columns: [{ key, label, width (PDF points), align, bold, type: 'money'|'number' }],
//   rows: [{ ...formatted strings, values: { key: raw number }, sub } | { section, right, rightValue }],
//   totals: [[label, formatted, raw]], words, blocks: [{ heading, paragraphs, numbered }],
//   banner: { title, note } | null, stamp: { text, color } | null, footer }

const quotationNumber = (q) => (q.revision > 1 ? `${q.number} (Rev ${q.revision})` : q.number);

// Items grouped by room in the order rooms first appear; no headings when no room is set.
const groupedRows = (items) => {
  const hasRooms = items.some((i) => i.room);
  const groups = new Map();
  items.forEach((item) => {
    const key = hasRooms ? item.room || 'General' : '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  const rows = [];
  let n = 0;
  groups.forEach((list, room) => {
    if (room) {
      const roomTotal = list.reduce((s, i) => s + (i.amount || 0), 0);
      rows.push({ section: room, right: money(roomTotal), rightValue: roomTotal });
    }
    list.forEach((item) => {
      n += 1;
      rows.push({
        n: String(n),
        description: item.description,
        qty: qty(item.quantity),
        unit: item.unit || '',
        rate: money(item.rate),
        amount: money(item.amount),
        values: { n, qty: Number(item.quantity) || 0, rate: Number(item.rate) || 0, amount: Number(item.amount) || 0 },
      });
    });
  });
  return rows;
};

const STATUS_STAMPS = {
  draft: { text: 'DRAFT', color: MUTED },
  superseded: { text: 'REVISED', color: MUTED },
  rejected: { text: 'DECLINED', color: '#dc2626' },
};

const describeQuotation = ({ quotation, project, client }) => {
  const number = quotationNumber(quotation);
  const totals = [['Subtotal', money(quotation.subtotal), quotation.subtotal]];
  if (quotation.discount > 0) totals.push(['Discount', `− ${money(quotation.discount)}`, -quotation.discount]);
  if (quotation.taxPercent > 0) totals.push([`GST @ ${qty(quotation.taxPercent)}%`, money(quotation.taxAmount), quotation.taxAmount]);
  totals.push(['Total', money(quotation.total), quotation.total]);

  return {
    filename: `Quotation-${number}`,
    docTitle: `Quotation ${number}`,
    heading: 'QUOTATION',
    meta: [
      ['No.', number],
      ['Date', formatDate(quotation.sentAt || quotation.createdAt)],
      ['Valid until', formatDate(quotation.validUntil)],
    ],
    parties: [
      { label: 'Prepared for', title: client?.name, lines: clientLines(client) },
      {
        label: 'Project',
        title: project?.projectName,
        lines: [quotation.title, project?.squareFeet ? `${qty(project.squareFeet)} sq ft` : null, quotation.createdByName ? `Prepared by ${quotation.createdByName}` : null].filter(Boolean),
      },
    ],
    columns: [
      { key: 'n', label: '#', width: 26 },
      { key: 'description', label: 'Description', width: 229 },
      { key: 'qty', label: 'Qty', width: 50, align: 'right', type: 'number' },
      { key: 'unit', label: 'Unit', width: 45 },
      { key: 'rate', label: 'Rate', width: 80, align: 'right', type: 'money' },
      { key: 'amount', label: 'Amount', width: CONTENT_WIDTH - 430, align: 'right', bold: true, type: 'money' },
    ],
    rows: groupedRows(quotation.items),
    totals,
    words: amountInWords(quotation.total),
    blocks: [
      { heading: 'Notes', paragraphs: [quotation.notes].filter(Boolean) },
      { heading: 'Terms & conditions', paragraphs: (quotation.terms || []).filter(Boolean), numbered: true },
    ].filter((b) => b.paragraphs.length),
    banner: quotation.status === 'accepted'
      ? {
          title: `Accepted by ${client?.name || 'the client'} on ${formatDate(quotation.respondedAt)}`,
          note: quotation.clientNote ? `“${quotation.clientNote}”` : '',
        }
      : null,
    stamp: STATUS_STAMPS[quotation.status] || null,
    footer: `${brand.companyName} · Quotation ${number} · Generated with ${brand.appName}`,
  };
};

// Invoice / payment receipt (one installment of a payment plan).
const describeInstallment = ({ plan, installment, project, client }) => {
  const isReceipt = installment.status === 'paid';
  const ordered = [...plan.installments].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
  const position = ordered.findIndex((i) => String(i._id) === String(installment._id)) + 1;
  const paidBefore = ordered
    .filter((i) => i.status === 'paid' && String(i._id) !== String(installment._id))
    .reduce((sum, i) => sum + i.amount, 0);
  const paidIncludingThis = paidBefore + (isReceipt ? installment.amount : 0);
  const balanceAfter = Math.max(plan.totalAmount - paidBefore - installment.amount, 0);
  const number = isReceipt ? installment.receiptNumber : installment.invoiceNumber;
  const kind = isReceipt ? 'Receipt' : 'Invoice';

  const blocks = isReceipt
    ? [{
        heading: 'Thank you',
        paragraphs: [`We have received ${money(installment.amount)} towards your project. Total received so far: ${money(paidIncludingThis)} of ${money(plan.totalAmount)}.`],
      }]
    : [{
        heading: 'How to pay',
        paragraphs: brand.paymentDetails.length ? brand.paymentDetails : [
          `Please contact ${brand.companyName}${brand.supportPhone ? ` on ${brand.supportPhone}` : ''} for payment details.`,
        ],
      }];
  if (brand.invoiceNote) blocks.push({ heading: 'Note', paragraphs: [brand.invoiceNote] });

  return {
    filename: `${kind}-${number}`,
    docTitle: `${kind} ${number}`,
    heading: isReceipt ? 'PAYMENT RECEIPT' : 'INVOICE',
    meta: isReceipt
      ? [['No.', number], ['Received on', formatDate(installment.paidAt)], ...(installment.invoiceNumber ? [['Against invoice', installment.invoiceNumber]] : [])]
      : [['No.', number], ['Date', formatDate(new Date())], ['Due date', formatDate(installment.dueDate)]],
    parties: [
      { label: isReceipt ? 'Received from' : 'Bill to', title: client?.name, lines: clientLines(client) },
      { label: 'Project', title: project?.projectName, lines: [`Total project value ${money(plan.totalAmount)}`] },
    ],
    columns: [
      { key: 'n', label: '#', width: 26 },
      { key: 'description', label: 'Description', width: 309 },
      { key: 'date', label: isReceipt ? 'Paid on' : 'Due on', width: 80 },
      { key: 'amount', label: 'Amount', width: CONTENT_WIDTH - 415, align: 'right', bold: true, type: 'money' },
    ],
    rows: [{
      n: '1',
      description: `Installment ${position} of ${ordered.length} — ${project?.projectName || 'Interior project'}`,
      sub: installment.notes || '',
      date: formatDate(isReceipt ? installment.paidAt : installment.dueDate),
      amount: money(installment.amount),
      values: { n: 1, amount: installment.amount },
    }],
    totals: [
      ['Project value', money(plan.totalAmount), plan.totalAmount],
      ['Paid before this', money(paidBefore), paidBefore],
      ['Balance after this', money(balanceAfter), balanceAfter],
      [isReceipt ? 'Amount received' : 'Amount due', money(installment.amount), installment.amount],
    ],
    words: amountInWords(installment.amount),
    blocks,
    banner: null,
    stamp: isReceipt ? { text: 'PAID', color: '#059669' } : null,
    footer: `${brand.companyName} · ${kind} ${number} · Generated with ${brand.appName}`,
  };
};

const PO_STAMPS = {
  draft: { text: 'DRAFT', color: MUTED },
  cancelled: { text: 'CANCELLED', color: '#dc2626' },
  received: { text: 'RECEIVED', color: '#059669' },
};

// Purchase order to a vendor. Rates here are the firm's cost prices, never the client's.
const describePurchaseOrder = ({ order }) => {
  const totals = [['Subtotal', money(order.subtotal), order.subtotal]];
  if (order.taxPercent > 0) totals.push([`GST @ ${qty(order.taxPercent)}%`, money(order.taxAmount), order.taxAmount]);
  totals.push(['Total', money(order.total), order.total]);
  const v = order.vendor || {};
  const meta = [['No.', order.number], ['Date', formatDate(order.orderedAt || order.createdAt)]];
  if (order.expectedDate) meta.push(['Deliver by', formatDate(order.expectedDate)]);

  return {
    filename: `Purchase-Order-${order.number}`,
    docTitle: `Purchase order ${order.number}`,
    heading: 'PURCHASE ORDER',
    meta,
    parties: [
      {
        label: 'Vendor',
        title: v.name,
        lines: [v.contactPerson, v.phone, v.email, v.address, v.gstin ? `GSTIN ${v.gstin}` : null].filter(Boolean),
      },
      {
        label: 'Deliver to',
        title: order.projectName,
        lines: [order.deliveryAddress, order.createdByName ? `Ordered by ${order.createdByName}` : null].filter(Boolean),
      },
    ],
    columns: [
      { key: 'n', label: '#', width: 26 },
      { key: 'description', label: 'Description', width: 229 },
      { key: 'qty', label: 'Qty', width: 50, align: 'right', type: 'number' },
      { key: 'unit', label: 'Unit', width: 45 },
      { key: 'rate', label: 'Rate', width: 80, align: 'right', type: 'money' },
      { key: 'amount', label: 'Amount', width: CONTENT_WIDTH - 430, align: 'right', bold: true, type: 'money' },
    ],
    rows: groupedRows(order.items),
    totals,
    words: amountInWords(order.total),
    blocks: [
      { heading: 'Notes', paragraphs: [order.notes].filter(Boolean) },
      {
        heading: 'Please note',
        paragraphs: [
          `Quote PO number ${order.number} on your invoice and delivery challan.`,
          brand.gstin ? `Bill to ${brand.companyName}, GSTIN ${brand.gstin}.` : `Bill to ${brand.companyName}.`,
        ],
      },
    ].filter((b) => b.paragraphs.length),
    banner: order.status === 'received' && order.receivedAt
      ? { title: `Goods received on ${formatDate(order.receivedAt)}`, note: '' }
      : null,
    stamp: PO_STAMPS[order.status] || null,
    footer: `${brand.companyName} · Purchase order ${order.number} · Generated with ${brand.appName}`,
  };
};

// ── PDF ─────────────────────────────────────────────────────────────────────

const renderPdf = async (d) => {
  const doc = createDoc(d.docTitle);
  drawHeader(doc, { title: d.heading, logo: await loadLogo(), meta: d.meta });
  drawPartyBoxes(doc, d.parties);
  drawTable(doc, d.columns, d.rows);
  drawTotals(doc, d.totals);

  ensureSpace(doc, 30);
  doc.font('medium').fontSize(8.5).fillColor(INK).text(d.words, PAGE.margin, doc.y, { width: CONTENT_WIDTH, align: 'right' });
  doc.moveDown(1.2);

  d.blocks.forEach((b) => drawParagraphBlock(doc, b.heading, b.paragraphs, { numbered: b.numbered }));

  if (d.banner) {
    ensureSpace(doc, 50);
    const y = doc.y;
    doc.roundedRect(PAGE.margin, y, CONTENT_WIDTH, 40, 6).fill('#ecfdf5');
    doc.font('bold').fontSize(9.5).fillColor('#047857').text(d.banner.title, PAGE.margin + 12, y + 8, { width: CONTENT_WIDTH - 24 });
    if (d.banner.note) doc.font('regular').fontSize(8.5).text(d.banner.note, PAGE.margin + 12, doc.y, { width: CONTENT_WIDTH - 24, height: 14, ellipsis: true });
    doc.y = y + 50;
  }

  if (d.stamp) drawStamp(doc, d.stamp.text, d.stamp.color);
  drawFooters(doc, d.footer);
  return toBuffer(doc);
};

const renderQuotationPdf = (data) => renderPdf(describeQuotation(data));
const renderInstallmentPdf = (data) => renderPdf(describeInstallment(data));

// Sends a PDF buffer inline (viewable in the app), with a safe download name.
const sendPdf = (res, buffer, filename) => {
  const safe = String(filename).replace(/[^A-Za-z0-9._-]+/g, '-');
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': buffer.length,
    'Content-Disposition': `inline; filename="${safe}"`,
    'Cache-Control': 'private, no-store',
  });
  res.end(buffer);
};

module.exports = {
  describeQuotation,
  describeInstallment,
  describePurchaseOrder,
  renderPdf,
  renderQuotationPdf,
  renderInstallmentPdf,
  sendPdf,
  loadLogo,
  amountInWords,
  quotationNumber,
  money,
  formatDate,
};
