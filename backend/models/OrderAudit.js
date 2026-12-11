const mongoose = require('mongoose');

const AUDIT_EVENT_TYPES = [
  'ORDER_CREATED',
  'BUYER_OFFER_SUBMITTED',
  'FARMER_COUNTER_OFFERED',
  'PRICE_AGREED',
  'ORDER_CONFIRMED',
  'ORDER_CANCELLED',
  'ORDER_COMPLETED',
  'TRANSPORT_REQUEST_CREATED',
  'TRANSPORTER_ASSIGNED',
  'PRODUCT_PICKED_UP',
  'PRODUCT_IN_TRANSIT',
  'PRODUCT_DELIVERED',
  'DELIVERY_CONFIRMED'
];

const TRANSACTION_STATUSES = ['PENDING', 'CONFIRMED', 'FAILED', 'SKIPPED'];

const orderAuditSchema = new mongoose.Schema(
  {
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
    sequence: {
      type: Number,
      required: [true, 'Event sequence is required'],
      min: [1, 'Sequence must be at least 1']
    },
    eventType: {
      type: String,
      required: [true, 'Event type is required'],
      enum: {
        values: AUDIT_EVENT_TYPES,
        message: '{VALUE} is not a valid audit event type'
      },
      index: true
    },
    eventPayload: {
      type: mongoose.Schema.Types.Mixed,
      required: [true, 'Sanitized event payload is required']
    },
    canonicalPayload: {
      type: String,
      required: [true, 'Canonical JSON payload string is required']
    },
    eventHash: {
      type: String,
      required: [true, 'Cryptographic Keccak-256 event hash is required'],
      match: [/^0x[a-fA-F0-9]{64}$/, 'Must be a valid 32-byte hex hash']
    },
    previousEventHash: {
      type: String,
      required: [true, 'Previous event hash is required'],
      match: [/^0x[a-fA-F0-9]{64}$/, 'Must be a valid 32-byte hex hash']
    },
    transactionHash: {
      type: String,
      default: null,
      index: true
    },
    blockNumber: {
      type: Number,
      default: null
    },
    blockchainNetwork: {
      type: String,
      default: 'hardhat'
    },
    transactionStatus: {
      type: String,
      enum: TRANSACTION_STATUSES,
      default: 'PENDING',
      index: true
    },
    retryCount: {
      type: Number,
      default: 0
    },
    lastError: {
      type: String,
      default: null
    },
    recordedOnChainAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

// Unique compound index: enforces sequence continuity per order
orderAuditSchema.index({ orderId: 1, sequence: 1 }, { unique: true });
orderAuditSchema.index({ orderId: 1, createdAt: 1 });
orderAuditSchema.index({ transactionStatus: 1, retryCount: 1 });

const OrderAudit = mongoose.model('OrderAudit', orderAuditSchema);

module.exports = {
  OrderAudit,
  AUDIT_EVENT_TYPES,
  TRANSACTION_STATUSES
};
