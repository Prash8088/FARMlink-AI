const mongoose = require('mongoose');

const MATCH_ACTIONS = [
  'RECOMMENDED',
  'SHORTLISTED',
  'INVITED',
  'DISMISSED',
  'ORDER_CREATED'
];

const buyerMatchLogSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true
    },
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    matchScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    predictedConversionProb: {
      type: Number,
      default: 0
    },
    scoringMode: {
      type: String,
      default: 'hybrid_ml'
    },
    modelVersion: {
      type: String,
      default: 'v5.0-gbrt'
    },
    action: {
      type: String,
      enum: MATCH_ACTIONS,
      default: 'RECOMMENDED',
      index: true
    },
    actionByRole: {
      type: String,
      enum: ['farmer', 'buyer', 'admin', 'system'],
      default: 'system'
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    },
    compatibilityBreakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    matchReasons: {
      type: [String],
      default: []
    }
  },
  {
    timestamps: true
  }
);

buyerMatchLogSchema.index({ productId: 1, buyerId: 1 });
buyerMatchLogSchema.index({ farmerId: 1, productId: 1, action: 1 });

const BuyerMatchLog = mongoose.model('BuyerMatchLog', buyerMatchLogSchema);

module.exports = {
  BuyerMatchLog,
  MATCH_ACTIONS
};
