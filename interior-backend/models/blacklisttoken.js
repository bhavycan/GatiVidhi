const mongoose = require('mongoose')
const {Schema} = mongoose


const BlacklistSchema = new Schema({
  token: { type: String, required: true },
  // Removed automatically once the token itself has expired (TTL index below). A new field
  // rather than the old `createdAt` (1-day TTL), whose index setting MongoDB keeps as it was.
  expiresAt: { type: Date, required: true },
});

BlacklistSchema.index({ token : 1 }, { unique : true }); 
BlacklistSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const blacklist = mongoose.model("Blacklist", BlacklistSchema);
module.exports = {blacklistModel : blacklist}