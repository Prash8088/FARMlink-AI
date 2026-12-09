const mongoose = require('mongoose');

const DELIVERY_STATUSES = [
  'REQUESTED',
  'QUOTATION_RECEIVED',
  'TRANSPORTER_ASSIGNED',
  'PICKUP_PENDING',
  'PICKED_UP',
  'IN_TRANSIT',
  'DELIVERED',
  'DELIVERY_CONFIRMED',
  'CANCELLED'
];

const statusHistoryEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: DELIVERY_STATUSES,
      required: true
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    role: {
      type: String,
      required: true
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    notes: {
      type: String,
      default: '',
      trim: true
    },
    location: {
      name: { type: String, default: '' },
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null }
    }
  },
  { _id: true }
);

const deliverySchema = new mongoose.Schema(
  {
    deliveryNumber: {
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
      required: true,
      index: true
    },
    requestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransportRequest',
      required: [true, 'Transport request reference is required'],
      index: true
    },
    quotationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransportQuotation',
      required: [true, 'Accepted quotation reference is required']
    },
    transporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Transporter ID is required'],
      index: true
    },
    transporterProfileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'TransporterProfile'
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    cropName: {
      type: String,
      required: true
    },
    quantity: {
      type: Number,
      required: true
    },
    unit: {
      type: String,
      default: 'quintal'
    },
    currentStatus: {
      type: String,
      enum: {
        values: DELIVERY_STATUSES,
        message: '{VALUE} is not a valid delivery status'
      },
      default: 'TRANSPORTER_ASSIGNED',
      index: true
    },
    statusHistory: [statusHistoryEntrySchema],
    pickupDetails: {
      address: { type: String, required: true },
      village: { type: String, default: '' },
      district: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, default: '' },
      contactPerson: { type: String, default: '' },
      contactPhone: { type: String, default: '' },
      coordinates: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null }
      },
      scheduledPickupDate: { type: Date },
      actualPickupDate: { type: Date }
    },
    deliveryDetails: {
      address: { type: String, required: true },
      village: { type: String, default: '' },
      district: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, default: '' },
      recipientName: { type: String, default: '' },
      recipientPhone: { type: String, default: '' },
      coordinates: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null }
      },
      estimatedDeliveryDate: { type: Date },
      actualDeliveryDate: { type: Date }
    },
    vehicleDetails: {
      vehicleType: { type: String, required: true },
      vehicleNumber: { type: String, required: true },
      capacity: { type: Number },
      capacityUnit: { type: String }
    },
    pricing: {
      quotedPrice: { type: Number, required: true },
      additionalCharges: { type: Number, default: 0 },
      totalPrice: { type: Number, required: true },
      estimatedDistance: { type: Number, default: 0 },
      estimatedDeliveryTime: { type: String, default: '' }
    },
    blockchainRecords: [
      {
        eventType: { type: String, required: true },
        sequence: { type: Number },
        eventHash: { type: String },
        transactionHash: { type: String },
        recordedAt: { type: Date, default: Date.now }
      }
    ]
  },
  {
    timestamps: true
  }
);

// Pre-save hook to generate unique deliveryNumber
deliverySchema.pre('save', async function (next) {
  if (!this.deliveryNumber) {
    const timestamp = Date.now().toString().slice(-6);
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    this.deliveryNumber = `DEL-${timestamp}-${randomSuffix}`;
  }
  next();
});

deliverySchema.index({ transporterId: 1, currentStatus: 1 });
deliverySchema.index({ orderId: 1, currentStatus: 1 });
deliverySchema.index({ buyerId: 1, currentStatus: 1 });
deliverySchema.index({ farmerId: 1, currentStatus: 1 });

const Delivery = mongoose.model('Delivery', deliverySchema);

module.exports = {
  Delivery,
  DELIVERY_STATUSES
};
