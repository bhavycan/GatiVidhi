const mongoose = require("mongoose");
const { type } = require("os");
const { Schema } = mongoose;

const userSchema = new Schema({
  name: { type: String, required: true },
  avatarUrl: { type: String, default: null }, // profile photo (utils/avatar.js)
  email: {
    type: String,
    required: true,
    unique: true,
    // Any address with a dot in the domain: allows "+" tags and long endings (.design, .studio)
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Please enter a valid email address"],
    lowercase: true,
  },
  phone: {
    type: String,
    required: true,
    unique: true,
    // match: [/^[6-9]\d{9}$/, "Please enter a valid Indian phone number"],
  },
  password : {
    type: String,
    required : true,
    
  },
  isVerified : {
    type: Boolean,
    default : false
  },
  role: {
    type : String,
    default : 'user'
  },
  // When the client was first offered the in-app demo tour (started or dismissed it).
  // null → the dashboard shows the "See the demo" notification.
  tourSeenAt: {
    type: Date,
    default: null
  }

});


const validateUser = (user)=>{
    const Joi = require('joi');

const userValidationSchema = Joi.object({
  name: Joi.string().required(),

  email: Joi.string()
    .email({ tlds: { allow: false } }) // disables strict TLD checking
    .required()
    .messages({
      'string.email': 'Please fill a valid email address',
    }),

  phone: Joi.string()
    // .pattern(/^[6-9]\d{9}$/)
    .required()
    .messages({
      'string.pattern.base': 'Please enter a valid Indian phone number',
    }),

  password: Joi.string().required(),
});


return userValidationSchema.validate(user)
}


const User  = mongoose.model('user', userSchema);
module.exports = {userModel : User, validateUser}