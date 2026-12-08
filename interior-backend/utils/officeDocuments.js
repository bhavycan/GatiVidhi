// Excel (.xlsx) and Word (.docx) versions of the quotation / invoice / receipt documents.
// They draw the same description as the PDF (see describeQuotation / describeInstallment in
// pdfDocuments.js), so every format shows the same numbers. Amounts stay real numbers in Excel.
const ExcelJS = require('exceljs');
const {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
} = require('docx');
const brand = require('../config/brand');
const { renderPdf, loadLogo } = require('./pdfDocuments');

const INK = '1F1F29';
const MUTED = '6B6B7B';
const LINE = 'E6E1EC';
const GREEN_BG = 'ECFDF5';
const GREEN = '047857';
const hex = (color) => String(color || '').replace('#', '').toUpperCase();
const tint = (color, amount = 0.88) => {
  const value = parseInt(hex(color).padEnd(6, '0').slice(0, 6), 16);
  const mix = (c) => Math.round(c + (255 - c) * amount);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => mix(c).toString(16).padStart(2, '0')).join('').toUpperCase();
};

const companyLines = () => [
  brand.tagline,
  brand.address,
  [brand.supportPhone, brand.supportEmail].filter(Boolean).join('  ·  '),
  brand.website,
].filter(Boolean);

// Width/height of a PNG or JPEG, scaled to fit a box (keeps the aspect ratio).
const logoInfo = (buffer, box = 56) => {
  if (!buffer) return null;
  let width = 0;
  let height = 0;
  let type = null;
  if (buffer.subarray(0, 4).toString('hex') === '89504e47') {
    type = 'png';
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
  } else if (buffer.subarray(0, 2).toString('hex') === 'ffd8') {
    type = 'jpg';
    let i = 2;
    while (i < buffer.length - 9) {
      if (buffer[i] !== 0xff) { i += 1; continue; }
      const marker = buffer[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        height = buffer.readUInt16BE(i + 5);
        width = buffer.readUInt16BE(i + 7);
        break;
      }
      i += 2 + buffer.readUInt16BE(i + 2);
    }
  }
  if (!type || !width || !height) return null;
  const scale = Math.min(box / width, box / height);
  return { type, buffer, width: Math.round(width * scale), height: Math.round(height * scale) };
};

// ── Excel ───────────────────────────────────────────────────────────────────

// Indian digit grouping (₹1,85,000.00), like the PDF; negatives (discount) keep their minus sign.
const MONEY_FORMAT = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"#,##0.00';
const NUMBER_FORMAT = 'General';

const renderXlsx = async (d) => {
  const color = hex(brand.primaryColor);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = brand.appName;
  workbook.company = brand.companyName;
  workbook.title = d.docTitle;
  const sheet = workbook.addWorksheet(d.heading.slice(0, 31), {
    views: [{ showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true },
  });
  const last = d.columns.length;
  sheet.columns = d.columns.map((c) => ({ width: Math.max(6, Math.round(c.width / 5.4)) }));
  const lineChars = sheet.columns.reduce((sum, c) => sum + c.width, 0);
  sheet.headerFooter.oddFooter = `&L&8${d.footer.replace(/&/g, '&&')}&R&8Page &P of &N`;

  const font = (extra = {}) => ({ name: 'Calibri', size: 10, color: { argb: `FF${INK}` }, ...extra });
  const fill = (rgb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${rgb}` } });

  // One full-width line of text; wraps and grows the row for long paragraphs.
  const textLine = (text, style = {}, { align = 'left', wrap = false } = {}) => {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, last);
    const cell = row.getCell(1);
    cell.font = font(style.font);
    cell.alignment = { horizontal: align, vertical: 'top', wrapText: wrap };
    if (style.fill) cell.fill = fill(style.fill);
    if (wrap) row.height = Math.max(15, Math.ceil(String(text).length / (lineChars * 1.1)) * 14);
    return row;
  };
  const blank = () => sheet.addRow([]);

  // Company block (logo on the right)
  const logo = logoInfo(await loadLogo());
  if (logo) {
    const id = workbook.addImage({ buffer: logo.buffer, extension: logo.type === 'jpg' ? 'jpeg' : 'png' });
    sheet.addImage(id, { tl: { col: last - 1, row: 0 }, ext: { width: logo.width, height: logo.height } });
  }
  textLine(brand.companyName, { font: { size: 16, bold: true } }).height = 22;
  companyLines().forEach((line) => textLine(line, { font: { size: 9, color: { argb: `FF${MUTED}` } } }));
  if (brand.gstin) textLine(`GSTIN: ${brand.gstin}`, { font: { size: 9, bold: true } });
  blank();

  // Title, status and meta
  textLine(d.heading, { font: { size: 18, bold: true, color: { argb: `FF${color}` } } }).height = 26;
  if (d.stamp) textLine(d.stamp.text, { font: { bold: true, color: { argb: `FF${hex(d.stamp.color)}` } } });
  const split = Math.min(2, last - 1);
  d.meta.forEach(([label, value]) => {
    const row = sheet.addRow([]);
    row.getCell(1).value = label;
    row.getCell(1).font = font({ color: { argb: `FF${MUTED}` } });
    row.getCell(split + 1).value = value;
    row.getCell(split + 1).font = font({ bold: true });
    if (split > 1) sheet.mergeCells(row.number, 1, row.number, split);
    sheet.mergeCells(row.number, split + 1, row.number, last);
  });
  blank();

  // Parties side by side: first in columns 1..split, second in split+1..last
  const partyLines = d.parties.map((p) => [
    { text: p.label.toUpperCase(), font: { size: 8, bold: true, color: { argb: `FF${color}` } } },
    { text: p.title || '—', font: { size: 11, bold: true } },
    ...(p.lines || []).filter(Boolean).map((text) => ({ text, font: { size: 9, color: { argb: `FF${MUTED}` } } })),
  ]);
  const ranges = [[1, split], [split + 1, last]];
  const depth = Math.max(...partyLines.map((l) => l.length));
  for (let i = 0; i < depth; i++) {
    const row = sheet.addRow([]);
    partyLines.slice(0, 2).forEach((lines, p) => {
      const [from, to] = ranges[p];
      if (to > from) sheet.mergeCells(row.number, from, row.number, to);
      if (!lines[i]) return;
      const cell = row.getCell(from);
      cell.value = lines[i].text;
      cell.font = font(lines[i].font);
      cell.alignment = { vertical: 'top', wrapText: true };
    });
  }
  blank();

  // Items table
  const border = { bottom: { style: 'thin', color: { argb: `FF${LINE}` } } };
  const head = sheet.addRow(d.columns.map((c) => c.label));
  head.height = 20;
  head.eachCell((cell, i) => {
    cell.font = font({ bold: true, size: 9 });
    cell.fill = fill(tint(brand.primaryColor));
    cell.alignment = { horizontal: d.columns[i - 1].align || 'left', vertical: 'middle' };
  });

  d.rows.forEach((r) => {
    if (r.section) {
      const row = sheet.addRow([r.section]);
      if (last > 2) sheet.mergeCells(row.number, 1, row.number, last - 1);
      row.getCell(1).font = font({ bold: true, color: { argb: `FF${color}` } });
      if (r.rightValue != null) {
        const cell = row.getCell(last);
        cell.value = r.rightValue;
        cell.numFmt = MONEY_FORMAT;
        cell.font = font({ size: 9, color: { argb: `FF${MUTED}` } });
        cell.alignment = { horizontal: 'right' };
      }
      return;
    }
    const row = sheet.addRow(d.columns.map((c) => {
      if (c.key === 'description' && r.sub) return `${r.description}\n${r.sub}`;
      return r.values?.[c.key] ?? r[c.key] ?? '';
    }));
    d.columns.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.font = font({ bold: Boolean(c.bold) });
      cell.alignment = { horizontal: c.align || 'left', vertical: 'top', wrapText: c.key === 'description', indent: c.key === 'unit' ? 1 : 0 };
      cell.border = border;
      if (c.type === 'money') cell.numFmt = MONEY_FORMAT;
      if (c.type === 'number') cell.numFmt = NUMBER_FORMAT;
    });
    const descWidth = sheet.columns[d.columns.findIndex((c) => c.key === 'description')]?.width || 40;
    const lines = String(r.description || '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / descWidth)), 0) + (r.sub ? 1 : 0);
    if (lines > 1) row.height = lines * 14;
  });
  blank();

  // Totals: label across the left columns, value in the last column; last line highlighted
  d.totals.forEach(([label, , value], i) => {
    const isLast = i === d.totals.length - 1;
    const row = sheet.addRow([]);
    sheet.mergeCells(row.number, 1, row.number, last - 1);
    const labelCell = row.getCell(1);
    const valueCell = row.getCell(last);
    labelCell.value = label;
    labelCell.alignment = { horizontal: 'right' };
    valueCell.value = value;
    valueCell.numFmt = MONEY_FORMAT;
    valueCell.alignment = { horizontal: 'right' };
    if (isLast) {
      row.height = 20;
      [labelCell, valueCell].forEach((c) => {
        c.font = font({ bold: true, size: 11, color: { argb: 'FFFFFFFF' } });
        c.fill = fill(color);
        c.alignment = { ...c.alignment, vertical: 'middle' };
      });
    } else {
      labelCell.font = font({ color: { argb: `FF${MUTED}` } });
      valueCell.font = font({ bold: true });
    }
  });
  textLine(d.words, { font: { size: 9, italic: true } }, { align: 'right' });
  blank();

  d.blocks.forEach((b) => {
    textLine(b.heading, { font: { bold: true } });
    b.paragraphs.forEach((text, i) => textLine(b.numbered ? `${i + 1}.  ${text}` : text, { font: { size: 9, color: { argb: `FF${MUTED}` } } }, { wrap: true }));
    blank();
  });

  if (d.banner) {
    textLine(d.banner.title, { font: { bold: true, color: { argb: `FF${GREEN}` } }, fill: GREEN_BG });
    if (d.banner.note) textLine(d.banner.note, { font: { size: 9, color: { argb: `FF${GREEN}` } }, fill: GREEN_BG }, { wrap: true });
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
};

// ── Word ────────────────────────────────────────────────────────────────────

const PT = 20; // twips per point
const PAGE_WIDTH = 11906; // A4 in twips
const MARGIN = 40 * PT;
const CONTENT = PAGE_WIDTH - MARGIN * 2;
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const ALIGN = { right: AlignmentType.RIGHT, center: AlignmentType.CENTER, left: AlignmentType.LEFT };

const run = (text, opts = {}) => new TextRun({ text: String(text ?? ''), font: 'Calibri', size: 19, color: INK, ...opts });
const para = (children, opts = {}) => new Paragraph({ spacing: { after: 40 }, ...opts, children: Array.isArray(children) ? children : [children] });
const cell = (children, opts = {}) => new TableCell({
  margins: { top: 80, bottom: 80, left: 110, right: 110 },
  verticalAlign: VerticalAlign.TOP,
  ...opts,
  children,
});

const renderDocx = async (d) => {
  const color = hex(brand.primaryColor);
  const logo = logoInfo(await loadLogo());

  // Header: company on the left, document title + meta on the right
  const left = [
    ...(logo ? [para(new ImageRun({ type: logo.type, data: logo.buffer, transformation: { width: logo.width, height: logo.height } }))] : []),
    para(run(brand.companyName, { bold: true, size: 34 })),
    ...companyLines().map((line) => para(run(line, { size: 17, color: MUTED }), { spacing: { after: 0 } })),
    ...(brand.gstin ? [para(run(`GSTIN: ${brand.gstin}`, { size: 17, bold: true }))] : []),
  ];
  const right = [
    para(run(d.heading, { bold: true, size: 40, color }), { alignment: AlignmentType.RIGHT }),
    ...(d.stamp ? [para(run(d.stamp.text, { bold: true, size: 20, color: hex(d.stamp.color) }), { alignment: AlignmentType.RIGHT })] : []),
    ...d.meta.map(([label, value]) => para([run(`${label}   `, { size: 18, color: MUTED }), run(value, { size: 18, bold: true })], { alignment: AlignmentType.RIGHT, spacing: { after: 0 } })),
  ];
  const header = new Table({
    width: { size: CONTENT, type: WidthType.DXA },
    columnWidths: [CONTENT * 0.58, CONTENT * 0.42],
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [new TableRow({ children: [cell(left, { margins: {} }), cell(right, { margins: {} })] })],
  });
  const divider = para(run(''), { border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 4 } }, spacing: { after: 240 } });

  // Parties
  const lineBorder = { style: BorderStyle.SINGLE, size: 4, color: LINE };
  const partyWidth = CONTENT / d.parties.length;
  const parties = new Table({
    width: { size: CONTENT, type: WidthType.DXA },
    columnWidths: d.parties.map(() => partyWidth),
    layout: TableLayoutType.FIXED,
    borders: { top: lineBorder, bottom: lineBorder, left: lineBorder, right: lineBorder, insideVertical: lineBorder, insideHorizontal: NONE },
    rows: [new TableRow({
      children: d.parties.map((p) => cell([
        para(run(p.label.toUpperCase(), { bold: true, size: 15, color, characterSpacing: 12 })),
        para(run(p.title || '—', { bold: true, size: 21 })),
        ...(p.lines || []).filter(Boolean).map((line) => para(run(line, { size: 17, color: MUTED }), { spacing: { after: 0 } })),
      ], { width: { size: partyWidth, type: WidthType.DXA } })),
    })],
  });

  // Items
  const widths = d.columns.map((c) => Math.round(c.width * PT));
  const rowBorder = { top: NONE, left: NONE, right: NONE, bottom: { style: BorderStyle.SINGLE, size: 4, color: LINE } };
  const items = new Table({
    width: { size: CONTENT, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: NO_BORDERS,
    rows: [
      new TableRow({
        tableHeader: true,
        children: d.columns.map((c, i) => cell([para(run(c.label, { bold: true, size: 16 }), { alignment: ALIGN[c.align] || AlignmentType.LEFT, spacing: { after: 0 } })], {
          width: { size: widths[i], type: WidthType.DXA },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: tint(brand.primaryColor) },
        })),
      }),
      ...d.rows.map((r, index) => {
        if (r.section) {
          return new TableRow({
            children: [
              cell([para(run(r.section, { bold: true, size: 18, color }), { spacing: { after: 0 } })], { columnSpan: d.columns.length - 1, borders: rowBorder }),
              cell([para(run(r.right || '', { size: 17, color: MUTED }), { alignment: AlignmentType.RIGHT, spacing: { after: 0 } })], { borders: rowBorder }),
            ],
          });
        }
        const shading = index % 2 === 1 ? { type: ShadingType.CLEAR, color: 'auto', fill: 'FAF8FC' } : undefined;
        return new TableRow({
          cantSplit: true,
          children: d.columns.map((c, i) => cell([
            para(run(r[c.key], { size: 17, bold: Boolean(c.bold) }), { alignment: ALIGN[c.align] || AlignmentType.LEFT, spacing: { after: 0 } }),
            ...(c.key === 'description' && r.sub ? [para(run(r.sub, { size: 15, color: MUTED }), { spacing: { after: 0 } })] : []),
          ], { width: { size: widths[i], type: WidthType.DXA }, borders: rowBorder, shading })),
        });
      }),
    ],
  });

  // Totals (right-aligned block, last line highlighted)
  const totalsWidth = 230 * PT;
  const totals = new Table({
    width: { size: totalsWidth, type: WidthType.DXA },
    columnWidths: [totalsWidth / 2, totalsWidth / 2],
    layout: TableLayoutType.FIXED,
    alignment: AlignmentType.RIGHT,
    borders: NO_BORDERS,
    rows: d.totals.map(([label, value], i) => {
      const isLast = i === d.totals.length - 1;
      const shading = isLast ? { type: ShadingType.CLEAR, color: 'auto', fill: color } : undefined;
      const opts = isLast ? { bold: true, size: 21, color: 'FFFFFF' } : { size: 18 };
      return new TableRow({
        children: [
          cell([para(run(label, { ...opts, ...(isLast ? {} : { color: MUTED }) }), { spacing: { after: 0 } })], { shading }),
          cell([para(run(value, { ...opts, ...(isLast ? {} : { bold: true }) }), { alignment: AlignmentType.RIGHT, spacing: { after: 0 } })], { shading }),
        ],
      });
    }),
  });

  const blocks = d.blocks.flatMap((b) => [
    para(run(b.heading, { bold: true, size: 18 }), { spacing: { before: 200, after: 60 } }),
    ...b.paragraphs.map((text, i) => para(run(b.numbered ? `${i + 1}.  ${text}` : text, { size: 17, color: MUTED }))),
  ]);

  const banner = d.banner
    ? [para([
        run(d.banner.title, { bold: true, size: 19, color: GREEN }),
        ...(d.banner.note ? [run(d.banner.note, { size: 17, color: GREEN, break: 1 })] : []),
      ], { shading: { type: ShadingType.CLEAR, color: 'auto', fill: GREEN_BG }, spacing: { before: 240 } })]
    : [];

  const footer = new Footer({
    children: [para([
      run(d.footer, { size: 15, color: MUTED }),
      run('\tPage ', { size: 15, color: MUTED }),
      new TextRun({ children: [PageNumber.CURRENT], font: 'Calibri', size: 15, color: MUTED }),
      run(' of ', { size: 15, color: MUTED }),
      new TextRun({ children: [PageNumber.TOTAL_PAGES], font: 'Calibri', size: 15, color: MUTED }),
    ], { tabStops: [{ type: TabStopType.RIGHT, position: CONTENT }], border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } } })],
  });

  const doc = new Document({
    creator: brand.appName,
    title: d.docTitle,
    description: d.docTitle,
    styles: { default: { document: { run: { font: 'Calibri', size: 19, color: INK } } } },
    sections: [{
      properties: { page: { size: { width: PAGE_WIDTH, height: 16838 }, margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, footer: 400 } } },
      footers: { default: footer },
      children: [
        header,
        divider,
        parties,
        para(run(''), { spacing: { after: 120 } }),
        items,
        para(run(''), { spacing: { after: 120 } }),
        totals,
        para(run(d.words, { size: 17, bold: true }), { alignment: AlignmentType.RIGHT, spacing: { before: 120, after: 200 } }),
        ...blocks,
        ...banner,
      ],
    }],
  });
  return Packer.toBuffer(doc);
};

// ── Format choice ───────────────────────────────────────────────────────────

const FORMATS = {
  pdf: { ext: 'pdf', type: 'application/pdf', render: renderPdf, inline: true },
  xlsx: { ext: 'xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', render: renderXlsx },
  docx: { ext: 'docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', render: renderDocx },
};
// Accepts ?format=pdf|xlsx|docx (also excel/word); anything else → null.
const ALIASES = { excel: 'xlsx', xls: 'xlsx', word: 'docx', doc: 'docx' };
const documentFormat = (value) => {
  const key = String(value || 'pdf').toLowerCase();
  return FORMATS[ALIASES[key] || key] ? ALIASES[key] || key : null;
};

// Renders a document description in the chosen format and sends it.
// PDFs open inline (the in-app viewer); Excel/Word download as attachments.
const sendDocument = async (res, description, format = 'pdf') => {
  const f = FORMATS[format] || FORMATS.pdf;
  const buffer = await f.render(description);
  const safe = `${String(description.filename).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')}.${f.ext}`;
  res.set({
    'Content-Type': f.type,
    'Content-Length': buffer.length,
    'Content-Disposition': `${f.inline ? 'inline' : 'attachment'}; filename="${safe}"`,
    'Cache-Control': 'private, no-store',
  });
  res.end(buffer);
};

module.exports = { renderXlsx, renderDocx, documentFormat, sendDocument };
