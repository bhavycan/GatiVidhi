const mongoose = require('mongoose');

// Atomic sequences for document numbers, one per document type and financial year
// (e.g. _id "invoice:26-27"). Incremented with findOneAndUpdate + $inc, so two
// documents can never get the same number.
const counterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  seq: { type: Number, default: 0 },
});

const counterModel = mongoose.model('counter', counterSchema);
module.exports = { counterModel };
