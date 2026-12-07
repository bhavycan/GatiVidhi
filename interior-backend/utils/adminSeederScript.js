// Creates the studio owner's account from ADMIN_EMAIL / ADMIN_SECRET on first boot and
// keeps it an owner. Accounts created before team roles existed had no teamRole: there
// was only ever one admin then, so they become owners too.
const bcrypt = require('bcrypt');
const { adminModel } = require('../models/adminModel');

const adminSeederScript = async () => {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_SECRET) {
    console.error('ADMIN_EMAIL or ADMIN_SECRET not set in .env');
    process.exit(1);
  }

  const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
  try {
    await adminModel.updateMany({ teamRole: { $exists: false } }, { $set: { teamRole: 'owner' } });

    const existing = await adminModel.findOne({ email });
    if (existing) {
      if (existing.teamRole !== 'owner') {
        existing.teamRole = 'owner';
        await existing.save();
      }
      console.log('Admin already existed (owner account ready)');
      return;
    }

    await adminModel.create({
      email,
      password: await bcrypt.hash(process.env.ADMIN_SECRET, await bcrypt.genSalt(10)),
      name: 'Studio Owner',
      teamRole: 'owner',
    });
    console.log('admin created (owner account)');
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

module.exports = adminSeederScript;
