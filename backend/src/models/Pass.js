const mongoose = require('mongoose');

const passSchema = new mongoose.Schema(
  {
    applicationId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    passengerName: {
      type: String,
      required: [true, 'Passenger name is required'],
      trim: true,
      minlength: [2, 'Passenger name must be at least 2 characters'],
      maxlength: [100, 'Passenger name cannot exceed 100 characters']
    },
    age: {
      type: Number,
      required: [true, 'Age is required'],
      min: [1, 'Age must be at least 1'],
      max: [120, 'Age cannot exceed 120']
    },
    gender: {
      type: String,
      enum: ['male', 'female', 'other'],
      required: [true, 'Gender is required']
    },
    // Store only masked and last-4 digits to minimize Aadhaar exposure
    aadhaarLast4: {
      type: String,
      required: true,
      match: [/^\d{4}$/, 'Invalid Aadhaar last 4 digits']
    },
    aadhaarMasked: {
      type: String,
      required: true
    },
    mobile: {
      type: String,
      required: [true, 'Mobile number is required'],
      trim: true,
      match: [/^\d{10}$/, 'Mobile number must be 10 digits']
    },
    transportType: {
      type: String,
      enum: ['bus', 'train'],
      required: [true, 'Transport type is required']
    },
    passPlan: {
      type: String,
      enum: ['monthly', 'unlimited', '3months'],
      required: [true, 'Pass plan is required']
    },
    boardingPoint: {
      type: String,
      required: [true, 'Boarding point is required'],
      trim: true
    },
    destination: {
      type: String,
      required: [true, 'Destination is required'],
      trim: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    paymentStatus: {
      type: String,
      enum: ['pending', 'completed', 'failed'],
      default: 'pending'
    },
    paymentMode: {
      type: String,
      enum: ['demo', 'razorpay'],
      default: 'demo'
    },
    paymentMethod: {
      type: String,
      enum: ['gpay', 'paytm', 'phonepe', 'razorpay', 'none'],
      default: 'none'
    },
    razorpayOrderId: {
      type: String,
      default: null
    },
    razorpayPaymentId: {
      type: String,
      default: null
    },
    applicationStatus: {
      type: String,
      enum: ['pending', 'verified', 'approved', 'rejected', 'active', 'expired'],
      default: 'pending'
    },
    validFrom: {
      type: Date,
      required: true
    },
    validUntil: {
      type: Date,
      required: true
    }
  },
  { timestamps: true }
);

passSchema.set('toJSON', {
  transform: function (_doc, ret) {
    delete ret.__v;
    return ret;
  }
});

module.exports = mongoose.model('Pass', passSchema);
