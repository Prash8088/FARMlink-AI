const mongoose = require('mongoose');

const ANALYSIS_TYPES = ['CALCULATOR', 'MARKET_COMPARISON', 'LOGISTICS_OPTIMIZATION'];

const profitAnalysisLogSchema = new mongoose.Schema(
  {
    farmerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Farmer ID reference is required'],
      index: true
    },
    analysisType: {
      type: String,
      enum: ANALYSIS_TYPES,
      required: true,
      index: true
    },
    crop: {
      type: String,
      required: [true, 'Crop name is required'],
      trim: true
    },
    assumptions: {
      quantity: { type: Number, required: true },
      quantityUnit: { type: String, enum: ['kg', 'quintal', 'ton'], required: true },
      normalizedQuantityQuintals: { type: Number, required: true },
      pickupLocation: {
        state: { type: String, default: '' },
        district: { type: String, default: '' },
        village: { type: String, default: '' }
      },
      selectedMarket: { type: String, default: '' },
      selectedDistrict: { type: String, default: '' },
      horizonDays: { type: Number, default: 7 },
      priceSource: { type: String, default: 'USER_CONFIRMED' },
      sellingPricePerQuintal: { type: Number, default: null },
      priceUnitConfirmed: { type: Boolean, default: false },
      transportExpense: { type: Number, default: null },
      transportExpenseSource: { type: String, default: 'MANUAL_INPUT' },
      loadingExpense: { type: Number, default: 0 },
      otherExpenses: { type: Number, default: 0 },
      orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', default: null },
      transportRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportRequest', default: null }
    },
    results: {
      grossRevenue: { type: Number, default: null },
      totalExpenses: { type: Number, default: null },
      estimatedNetProfit: { type: Number, default: null },
      profitPerQuintal: { type: Number, default: null },
      recommendedMarket: { type: String, default: '' },
      recommendedTransporter: { type: String, default: '' },
      distanceKm: { type: Number, default: null },
      reliabilityCategory: { type: String, default: '' },
      explanation: { type: String, default: '' },
      dataLimitations: { type: [String], default: [] }
    }
  },
  {
    timestamps: true
  }
);

profitAnalysisLogSchema.index({ farmerId: 1, createdAt: -1 });

const ProfitAnalysisLog = mongoose.model('ProfitAnalysisLog', profitAnalysisLogSchema);

module.exports = {
  ProfitAnalysisLog,
  ANALYSIS_TYPES
};
