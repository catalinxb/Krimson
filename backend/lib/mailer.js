// Outgoing email. Configure SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / SMTP_FROM to enable.
// When SMTP isn't configured, messages are logged to the server console instead.
const nodemailer = require('nodemailer');

let transporter = null;

function isConfigured() {
  return Boolean(process.env.SMTP_HOST);
}

function getTransporter() {
  if (!transporter && isConfigured()) {
    const port = parseInt(process.env.SMTP_PORT, 10) || 587;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

async function sendMail({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    console.log(`[mailer] SMTP not configured - would send to ${to}: ${subject}\n${text}`);
    return { delivered: false };
  }
  await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text, html });
  return { delivered: true };
}

function buildResetUrl(baseUrl, resetToken) {
  const base = (process.env.APP_URL || baseUrl || 'http://localhost:5173').replace(/\/$/, '');
  return `${base}/reset-password?tokenId=${encodeURIComponent(resetToken.id)}&token=${encodeURIComponent(resetToken.token)}`;
}

async function sendPasswordResetEmail(to, resetUrl) {
  const text = `Someone requested a password reset for your Krimson account.\n\nReset your password (valid for 1 hour):\n${resetUrl}\n\nIf this wasn't you, you can ignore this email.`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:auto;padding:24px">
    <h2 style="margin:0 0 12px">Reset your Krimson password</h2>
    <p>Someone requested a password reset for your account. This link is valid for 1 hour.</p>
    <p><a href="${resetUrl}" style="display:inline-block;background:#dc2626;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Reset password</a></p>
    <p style="color:#71717a;font-size:13px">If this wasn't you, you can safely ignore this email.</p>
  </div>`;
  return sendMail({ to, subject: 'Reset your Krimson password', text, html });
}

function buildVerifyUrl(baseUrl, verification) {
  const base = (process.env.APP_URL || baseUrl || 'http://localhost:5173').replace(/\/$/, '');
  return `${base}/verify-email?id=${encodeURIComponent(verification.id)}&token=${encodeURIComponent(verification.token)}`;
}

async function sendVerificationEmail(to, verifyUrl) {
  const text = `Welcome to Krimson!\n\nConfirm your email address (valid for 48 hours):\n${verifyUrl}`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:auto;padding:24px">
    <h2 style="margin:0 0 12px">Confirm your email</h2>
    <p>Thanks for joining Krimson. Confirm your address so you can recover your account if you ever lose access.</p>
    <p><a href="${verifyUrl}" style="display:inline-block;background:#dc2626;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">Verify email</a></p>
    <p style="color:#71717a;font-size:13px">This link is valid for 48 hours.</p>
  </div>`;
  return sendMail({ to, subject: 'Confirm your Krimson email', text, html });
}

module.exports = { isConfigured, sendMail, buildResetUrl, sendPasswordResetEmail, buildVerifyUrl, sendVerificationEmail };
