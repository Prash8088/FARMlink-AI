const mongoose = require('mongoose');
const { PRODUCT_CATEGORIES, QUALITY_GRADES, MEASUREMENT_UNITS } = require('./Product');

const buyerPreferenceSchema = new mongoose.Schema(
  {
    buyerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Buyer ID reference is required'],
      unique: true,
      index: true
    },
    preferredCategories: {
      type: [String],
      default: [],
      validate: {
        validator: function (arr) {
          return arr.every((c) => PRODUCT_CATEGORIES.includes(c));
        },
        message: 'One or more preferred categories are invalid'
      }
    },
    preferredCrops: {
      type: [String],
      default: []
    },
    preferredGrades: {
      type: [String],
      default: ['Grade A (Premium)', 'Grade B (Standard)'],
      validate: {
        validator: function (arr) {
          return arr.every((g) => QUALITY_GRADES.includes(g));
        },
        message: 'One or more quality grades are invalid'
      }
    },
    preferredUnit: {
      type: String,
      enum: MEASUREMENT_UNITS,
      default: 'quintal'
    },
    minQuantity: {
      type: Number,
      default: null,
      min: [0, 'Minimum quantity cannot be negative']
    },
    maxQuantity: {
      type: Number,
      default: null,
      min: [0, 'Maximum quantity cannot be negative']
    },
    minQuantityQuintals: {
      type: Number,
      default: null
    },
    maxQuantityQuintals: {
      type: Number,
      default: null
    },
    maxPricePerUnit: {
      type: Number,
      default: null,
      min: [0, 'Maximum price cannot be negative']
    },
    maxPricePerQuintal: {
      type: Number,
      default: null
    },
    preferredStates: {
      type: [String],
      default: []
    },
    preferredDistricts: {
      type: [String],
      default: []
    },
    maxDistanceKm: {
      type: Number,
      default: 600,
      min: [10, 'Maximum distance must be at least 10 km']
    },
    isActivelySourcing: {
      type: Boolean,
      default: true,
      index: true
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [1000, 'Sourcing notes cannot exceed 1000 characters'],
      default: ''
    }
  },
  {
    timestamps: true
  }
);

// Normalize quantity and price ceilings to quintals for uniform ML comparison
buyerPreferenceSchema.pre('validate', function (next) {
  const unit = (this.preferredUnit || 'quintal').toLowerCase();

  const toQuintalQty = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (isNaN(num) || num <= 0) return null;
    if (unit === 'kg') return Number((num / 100).toFixed(4));
    if (unit === 'ton') return Number((num * 10).toFixed(4));
    return num;
  };

  const toQuintalPrice = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (isNaN(num) || num <= 0) return null;
    if (unit === 'kg') return Number((num * 100).toFixed(2));
    if (unit === 'ton') return Number((num / 10).toFixed(2));
    return num;
  };

  this.minQuantityQuintals = toQuintalQty(this.minQuantity);
  this.maxQuantityQuintals = toQuintalQty(this.maxQuantity);
  this.maxPricePerQuintal = toQuintalPrice(this.maxPricePerUnit);

  if (
    this.minQuantityQuintals !== null &&
    this.maxQuantityQuintals !== null &&
    this.minQuantityQuintals > this.maxQuantityQuintals
  ) {
    return next(new Error('Minimum quantity cannot exceed maximum quantity'));
  }

  next();
});

const BuyerPreference = mongoose.model('BuyerPreference', buyerPreferenceSchema);

module.exports = { BuyerPreference };
