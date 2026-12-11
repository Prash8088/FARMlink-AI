const mongoose = require('mongoose');

const QUOTATION_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'];

const transportQuotationSchema = new mongoose.Schema(
  {
    quotationNumber: {
      type: String,
      unique: true,
      index: true
    },
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransportRequest',
      required: [true, 'Transport request ID is required'],
      index: true
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'Order reference is required'],
      index: true
    },
    transporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Transporter ID is required'],
      index: true
    },
    transporterProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransporterProfile',
      required: true
    },
    vehicleDetails: {
      vehicleType: { type: String, required: true },
      vehicleNumber: { type: String, required: true },
      capacity: { type: Number, required: true },
      capacityUnit: { type: String, default: 'quintal' },
      capacityInQuintals: { type: Number, required: true }
    },
    estimatedDistance: {
      type: Number,
      required: [true, 'Estimated route distance in km is required'],
      min: [0, 'Distance cannot be negative']
    },
    estimatedDeliveryTime: {
      type: String,
      required: [true, 'Estimated delivery transit time is required'],
      trim: true
    },
    quotedPrice: {
      type: Number,
      required: [true, 'Quoted freight price is required'],
      min: [1, 'Quoted price must be at least ₹1']
    },
    additionalCharges: {
      type: Number,
      default: 0,
      min: [0, 'Additional charges cannot be negative']
    },
    totalPrice: {
      type: Number,
      required: true
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Notes cannot exceed 1000 characters'],
      default: ''
    },
    status: {
      type: String,
      enum: {
        values: QUOTATION_STATUSES,
        message: '{VALUE} is not a valid quotation status'
      },
      default: 'PENDING',
      index: true
    },
    acceptedAt: { type: Date },
    rejectedAt: { type: Date },
    withdrawnAt: { type: Date }
  },
  {
    timestamps: true
  }
);

// Pre-validate hook to calculate totalPrice
transportQuotationSchema.pre('validate', function (next) {
  if (this.quotedPrice !== undefined) {
    this.totalPrice = Number(this.quotedPrice) + (Number(this.additionalCharges) || 0);
  }
  next();
});

// Pre-save hook to generate unique quotationNumber
transportQuotationSchema.pre('save', async function (next) {
  if (!this.quotationNumber) {
    const timestamp = Date.now().toString().slice(-6);
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    this.quotationNumber = `QUO-${timestamp}-${randomSuffix}`;
  }
  next();
});

// Prevent duplicate active quotation from same transporter on same request
transportQuotationSchema.index({ requestId: 1, transporterId: 1 });
transportQuotationSchema.index({ requestId: 1, status: 1 });

const TransportQuotation = mongoose.model('TransportQuotation', transportQuotationSchema);

module.exports = {
  TransportQuotation,
  QUOTATION_STATUSES
};
