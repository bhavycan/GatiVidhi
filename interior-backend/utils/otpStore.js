// In-memory one-time-password store used by the password reset / change flows.
// One store per role so the same email can exist as client, worker and admin.
// NOTE: in-memory means OTPs are lost on restart and not shared across instances —
// fine for a single-instance deployment.
const crypto = require('crypto');

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const createOtpStore = () => {
  const store = new Map(); // email -> { otp, expiresAt, attempts }

  return {
    // Generate and remember a fresh 6-digit OTP for this email.
    issue(email) {
      const otp = crypto.randomInt(100000, 1000000).toString();
      store.set(email, { otp, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
      return otp;
    },

    // Returns null when the OTP is valid (and consumes it), otherwise an error message.
    verify(email, otp) {
      const record = store.get(email);
      if (!record) return 'No OTP requested. Please request a new one.';
      if (Date.now() > record.expiresAt) {
        store.delete(email);
        return 'OTP has expired. Please request a new one.';
      }
      if (record.otp !== String(otp).trim()) {
        record.attempts += 1;
        if (record.attempts >= MAX_ATTEMPTS) {
          store.delete(email);
          return 'Too many incorrect attempts. Please request a new OTP.';
        }
        return 'Invalid OTP';
      }
      store.delete(email);
      return null;
    },
  };
};

module.exports = { createOtpStore };
