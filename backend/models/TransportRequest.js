const mongoose = require('mongoose');

const TRANSPORT_REQUEST_STATUSES = [
  'REQUESTED',
  'QUOTATIONS_RECEIVED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
];

const transportRequestSchema = new mongoose.Schema(
  {
    requestNumber: {
      type: String,
      unique: true,
      index: true
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'Order reference is required'],
      index: true
    },
    orderNumber: {
      type: String,
      required: [true, 'Order number is required'],
      index: true
    },
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Requesting user ID is required'],
      index: true
    },
    requesterRole: {
      type: String,
      enum: ['buyer', 'farmer', 'admin'],
      required: true
    },
    pickupLocation: {
      address: { type: String, required: [true, 'Pickup address is required'], trim: true },
      village: { type: String, default: '', trim: true },
      district: { type: String, required: [true, 'Pickup district is required'], trim: true },
      state: { type: String, required: [true, 'Pickup state is required'], trim: true },
      pincode: { type: String, default: '', trim: true },
      contactName: { type: String, default: '', trim: true },
      contactPhone: { type: String, default: '', trim: true },
      coordinates: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null }
      }
    },
    deliveryLocation: {
      address: { type: String, required: [true, 'Delivery address is required'], trim: true },
      village: { type: String, default: '', trim: true },
      district: { type: String, required: [true, 'Delivery district is required'], trim: true },
      state: { type: String, required: [true, 'Delivery state is required'], trim: true },
      pincode: { type: String, default: '', trim: true },
      recipientName: { type: String, default: '', trim: true },
      recipientPhone: { type: String, default: '', trim: true },
      coordinates: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null }
      }
    },
    cropName: {
      type: String,
      required: [true, 'Crop name is required'],
      trim: true
    },
    quantity: {
      type: Number,
      required: [true, 'Transport quantity is required'],
      min: [0.01, 'Quantity must be greater than zero']
    },
    unit: {
      type: String,
      enum: ['kg', 'quintal', 'ton'],
      default: 'quintal'
    },
    quantityInQuintals: {
      type: Number,
      required: true,
      min: [0.01, 'Quantity in quintals must be greater than zero']
    },
    requiredVehicleType: {
      type: String,
      enum: ['Any', 'Tractor', 'Mini Truck', 'Pickup Truck', 'Truck', 'Refrigerated Truck'],
      default: 'Any'
    },
    requiredCapacity: {
      type: Number,
      required: true,
      min: [0.01, 'Required capacity must be greater than zero']
    },
    preferredPickupDate: {
      type: Date,
      required: [true, 'Preferred pickup date is required']
    },
    deliveryInstructions: {
      type: String,
      trim: true,
      maxlength: [1000, 'Instructions cannot exceed 1000 characters'],
      default: ''
    },
    specialHandling: {
      type: String,
      enum: ['Standard Bulk Dry', 'Refrigeration Required', 'Fragile Produce', 'Moisture Sensitive'],
      default: 'Standard Bulk Dry'
    },
    status: {
      type: String,
      enum: {
        values: TRANSPORT_REQUEST_STATUSES,
        message: '{VALUE} is not a valid transport request status'
      },
      default: 'REQUESTED',
      index: true
    },
    quotationCount: {
      type: Number,
      default: 0
    },
    activeQuotationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransportQuotation',
      default: null
    },
    activeDeliveryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Delivery',
      default: null
    },
    cancellationReason: {
      type: String,
      default: ''
    },
    cancelledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    }
  },
  {
    timestamps: true
  }
);

// Pre-save hook to generate unique requestNumber
transportRequestSchema.pre('save', async function (next) {
  if (!this.requestNumber) {
    const timestamp = Date.now().toString().slice(-6);
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    this.requestNumber = `TRQ-${timestamp}-${randomSuffix}`;
  }
  next();
});

// Compound index to help query active request per order
transportRequestSchema.index({ orderId: 1, status: 1 });
transportRequestSchema.index({ status: 1, createdAt: -1 });

const TransportRequest = mongoose.model('TransportRequest', transportRequestSchema);

module.exports = {
  TransportRequest,
  TRANSPORT_REQUEST_STATUSES
};
