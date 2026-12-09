const mongoose = require('mongoose');

const VEHICLE_TYPES = [
  'Tractor',
  'Mini Truck',
  'Pickup Truck',
  'Truck',
  'Refrigerated Truck'
];

const transporterProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID reference is required'],
      unique: true,
      index: true
    },
    companyOrIndividualName: {
      type: String,
      required: [true, 'Company or transporter name is required'],
      trim: true,
      maxlength: [120, 'Name cannot exceed 120 characters']
    },
    vehicleType: {
      type: String,
      required: [true, 'Vehicle type is required'],
      enum: {
        values: VEHICLE_TYPES,
        message: '{VALUE} is not a valid vehicle type. Supported types: Tractor, Mini Truck, Pickup Truck, Truck, Refrigerated Truck'
      },
      index: true
    },
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle registration number is required'],
      trim: true,
      uppercase: true,
      match: [
        /^[A-Z]{2}[-\s]?[0-9]{1,2}[-\s]?[A-Z0-9]{1,3}[-\s]?[0-9]{4}$/i,
        'Please enter a valid vehicle registration number (e.g., HR-26-DQ-9042 or DL01AB1234)'
      ]
    },
    capacity: {
      type: Number,
      required: [true, 'Vehicle payload capacity is required'],
      min: [0.1, 'Capacity must be at least 0.1 quintal']
    },
    capacityUnit: {
      type: String,
      enum: ['kg', 'quintal', 'ton'],
      default: 'quintal'
    },
    // Standardized capacity in quintals for uniform matchmaking and validation
    capacityInQuintals: {
      type: Number,
      required: true,
      min: [0.1, 'Standard capacity must be at least 0.1']
    },
    serviceAreas: [
      {
        state: {
          type: String,
          required: [true, 'Service state is required'],
          trim: true
        },
        districts: {
          type: [String],
          default: []
        }
      }
    ],
    isAvailable: {
      type: Boolean,
      default: true,
      index: true
    },
    experienceYears: {
      type: Number,
      default: 1,
      min: 0
    },
    hasRefrigeration: {
      type: Boolean,
      default: false
    },
    currentLocation: {
      state: { type: String, default: '' },
      district: { type: String, default: '' },
      address: { type: String, default: '' },
      coordinates: {
        lat: { type: Number, default: null },
        lng: { type: Number, default: null }
      }
    }
  },
  {
    timestamps: true
  }
);

// Pre-validate hook to calculate standardized capacity in quintals
transporterProfileSchema.pre('validate', function (next) {
  if (this.capacity && this.capacityUnit) {
    if (this.capacityUnit === 'kg') {
      this.capacityInQuintals = Number((this.capacity / 100).toFixed(2));
    } else if (this.capacityUnit === 'ton') {
      this.capacityInQuintals = Number((this.capacity * 10).toFixed(2));
    } else {
      this.capacityInQuintals = Number(this.capacity);
    }
  }
  if (this.vehicleType === 'Refrigerated Truck') {
    this.hasRefrigeration = true;
  }
  next();
});

transporterProfileSchema.index({ isAvailable: 1, capacityInQuintals: 1 });
transporterProfileSchema.index({ 'serviceAreas.state': 1, 'serviceAreas.districts': 1 });

const TransporterProfile = mongoose.model('TransporterProfile', transporterProfileSchema);

module.exports = {
  TransporterProfile,
  VEHICLE_TYPES
};
