// Branded transactional email.
//
//   await sendEmail(user, 'otp')        // renders views/emails/otp.ejs inside views/emails/layout.ejs
//
// `user` must contain `email` and `subject`; every other key is available to the
// template as `user.<key>`. Templates also receive `brand` (config/brand.js) and `ui`,
// a set of helpers that return inline-styled HTML blocks (works in Gmail/Outlook/mobile).
// Throws on failure — callers that do not await it must attach `.catch()`.
const ejs = require('ejs');
const path = require('path');
const transporter = require('../config/nodemailer');
const brand = require('../config/brand');

const TEMPLATE_DIR = path.join(__dirname, '../views/emails');

// Sender shown to recipients. Must be a sender verified in Brevo — set SMTP_FROM per deployment.
const FROM = process.env.SMTP_FROM
  || (brand.supportEmail ? `"${brand.companyName}" <${brand.supportEmail}>` : `"${brand.companyName}" <bhavy203@gmail.com>`);

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const color = brand.primaryColor;

const ui = {
  heading: (text) =>
    `<h1 style="margin:0 0 18px; font-size:22px; line-height:1.3; color:#2d2340;">${escapeHtml(text)}</h1>`,

  button: (label, url) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;"><tr>
      <td style="border-radius:10px; background-color:${color};">
        <a href="${escapeHtml(url)}" style="display:inline-block; padding:13px 26px; font-size:15px; font-weight:600; color:#ffffff; text-decoration:none; border-radius:10px;">${escapeHtml(label)}</a>
      </td></tr></table>`,

  details: (rows) =>
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0; background-color:#faf6fd; border:1px solid #eee2f6; border-radius:12px;">
      ${rows
        .map(
          ([label, value], i) => `<tr><td style="padding:12px 18px; ${i ? 'border-top:1px solid #eee2f6;' : ''}">
            <div style="font-size:12px; text-transform:uppercase; letter-spacing:0.6px; color:#8a7d99;">${escapeHtml(label)}</div>
            <div style="font-size:15px; font-weight:600; color:#2d2340; word-break:break-word;">${escapeHtml(value)}</div>
          </td></tr>`
        )
        .join('')}
    </table>`,

  list: (items) =>
    `<ul style="margin:0 0 8px; padding-left:20px;">${items
      .map((item) => `<li style="margin:0 0 6px;">${escapeHtml(item)}</li>`)
      .join('')}</ul>`,

  code: (code) =>
    `<div style="margin:22px 0; text-align:center;">
      <span style="display:inline-block; padding:14px 26px; font-family:'Courier New', monospace; font-size:34px; font-weight:700; letter-spacing:8px; color:${color}; background-color:#faf6fd; border:2px dashed ${color}; border-radius:12px;">${escapeHtml(code)}</span>
    </div>`,

  amount: (text) =>
    `<div style="margin:18px 0 0; font-size:32px; font-weight:700; color:${color};">${escapeHtml(text)}</div>`,

  quote: (text) =>
    `<div style="margin:18px 0; padding:14px 18px; border-left:4px solid ${color}; background-color:#faf6fd; border-radius:0 10px 10px 0; font-size:14px; color:#4a3f59;">${escapeHtml(text)}</div>`,

  note: (text) =>
    `<div style="margin:18px 0; padding:12px 16px; background-color:#fff8e6; border-radius:10px; font-size:14px; color:#6b5a2e;">${escapeHtml(text)}</div>`,
};

const renderEmail = async (user, templateName) => {
  const body = await ejs.renderFile(path.join(TEMPLATE_DIR, `${templateName}.ejs`), { user, brand, ui });
  return ejs.renderFile(path.join(TEMPLATE_DIR, 'layout.ejs'), {
    brand,
    body,
    title: user.subject,
    preheader: user.preheader || user.subject,
    year: new Date().getFullYear(),
  });
};

const sendEmail = async (user, templateName) => {
  try {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS_KEY) {
      throw new Error('Email is not configured (SMTP_USER / SMTP_PASS_KEY missing)');
    }
    const html = await renderEmail(user, templateName);
    const info = await transporter.sendMail({ from: FROM, to: user.email, subject: user.subject, html });
    console.log(`[EMAIL] "${templateName}" sent:`, info.messageId);
  } catch (error) {
    console.error(`[EMAIL] "${templateName}" failed:`, error.message || error);
    throw error;
  }
};

module.exports = sendEmail;
module.exports.renderEmail = renderEmail;
