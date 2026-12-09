const mongoose = require('mongoose');

const passSchema = new mongoose.Schema({
  applicationId: {
    type: String,
    required: true,
    unique: true
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  name: {
    type: String,
    required: true
  },
  email: {
    type: String,
    required: true
  },
  phone: {
    type: String,
    required: true
  },
  dob: {
    type: Date,
    required: true
  },
  address: {
    type: String,
    required: true
  },
  passType: {
    type: String,
    enum: ['bus', 'train', 'combo'],
    required: true
  },
  duration: {
    type: Number,
    required: true
  },
  category: {
    type: String,
    enum: ['general', 'student', 'senior', 'disabled'],
    required: true
  },
  idType: {
    type: String,
    required: true
  },
  idNumber: {
    type: String,
    required: true
  },
  photo: {
    type: String
  },
  idProof: {
    type: String
  },
  amount: {
    type: Number,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'verified', 'approved', 'rejected', 'active', 'expired'],
    default: 'pending'
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'pending'
  },
  validFrom: Date,
  validUntil: Date
}, { timestamps: true });

module.exports = mongoose.model('Pass', passSchema);

