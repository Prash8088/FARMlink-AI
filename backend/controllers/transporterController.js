const { TransporterProfile, VEHICLE_TYPES } = require('../models/TransporterProfile');
const User = require('../models/User');
const { successResponse, errorResponse } = require('../utils/apiResponse');

/**
 * @desc    Create or update current transporter's profile
 * @route   POST /api/transporters/profile
 * @access  Private (Transporter only)
 */
exports.createOrUpdateProfile = async (req, res, next) => {
  try {
    const userId = req.user._id;

    if (req.user.role !== 'transporter' && req.user.role !== 'admin') {
      return errorResponse(res, 'Access denied. Only registered transporters can configure fleet profiles.', 403);
    }

    const {
      companyOrIndividualName,
      vehicleType,
      vehicleNumber,
      capacity,
      capacityUnit = 'quintal',
      serviceAreas = [],
      isAvailable = true,
      experienceYears = 1,
      hasRefrigeration,
      currentLocation
    } = req.body;

    if (!vehicleType || !VEHICLE_TYPES.includes(vehicleType)) {
      return errorResponse(
        res,
        `Invalid vehicle type. Supported types: ${VEHICLE_TYPES.join(', ')}`,
        422
      );
    }

    if (!vehicleNumber || !vehicleNumber.trim()) {
      return errorResponse(res, 'Vehicle registration number is required', 422);
    }

    const numCapacity = Number(capacity);
    if (!numCapacity || numCapacity <= 0) {
      return errorResponse(res, 'Valid positive vehicle capacity is required', 422);
    }

    // Standardize capacity in quintals
    let capacityInQuintals = numCapacity;
    if (capacityUnit === 'kg') {
      capacityInQuintals = Number((numCapacity / 100).toFixed(2));
    } else if (capacityUnit === 'ton') {
      capacityInQuintals = Number((numCapacity * 10).toFixed(2));
    }

    let profile = await TransporterProfile.findOne({ userId });

    const profileData = {
      userId,
      companyOrIndividualName: companyOrIndividualName || req.user.fullName,
      vehicleType,
      vehicleNumber: vehicleNumber.trim().toUpperCase(),
      capacity: numCapacity,
      capacityUnit,
      capacityInQuintals,
      serviceAreas: Array.isArray(serviceAreas) && serviceAreas.length > 0
        ? serviceAreas
        : [{ state: req.user.state, districts: [req.user.district] }],
      isAvailable: isAvailable !== undefined ? Boolean(isAvailable) : true,
      experienceYears: Number(experienceYears) || 1,
      hasRefrigeration: vehicleType === 'Refrigerated Truck' ? true : Boolean(hasRefrigeration),
      currentLocation: currentLocation || {
        state: req.user.state,
        district: req.user.district,
        address: req.user.address || ''
      }
    };

    const wasExisting = Boolean(profile);

    if (profile) {
      profile = await TransporterProfile.findOneAndUpdate(
        { userId },
        { $set: profileData },
        { new: true, runValidators: true }
      );
    } else {
      profile = await TransporterProfile.create(profileData);
    }

    // Backward-compatibility sync with User embedded transporterDetails
    await User.findByIdAndUpdate(userId, {
      $set: {
        'transporterDetails.companyOrIndividualName': profile.companyOrIndividualName,
        'transporterDetails.vehicleType': profile.vehicleType,
        'transporterDetails.vehicleRegNumber': profile.vehicleNumber,
        'transporterDetails.vehicleCapacity': `${profile.capacity} ${profile.capacityUnit}`,
        'transporterDetails.operatingLocations': profile.serviceAreas.map((sa) => sa.state)
      }
    });

    return successResponse(
      res,
      profile,
      wasExisting ? 'Transporter fleet profile updated successfully' : 'Transporter fleet profile created successfully',
      wasExisting ? 200 : 201
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get current authenticated transporter profile
 * @route   GET /api/transporters/profile
 * @access  Private (Transporter only)
 */
exports.getMyProfile = async (req, res, next) => {
  try {
    let profile = await TransporterProfile.findOne({ userId: req.user._id }).populate(
      'userId',
      'fullName email phone state district village profileImage'
    );

    if (!profile) {
      // Auto-initialize profile from existing User data if not yet created
      const rawType = req.user.transporterDetails?.vehicleType || '';
      let mappedType = 'Pickup Truck';
      if (VEHICLE_TYPES.includes(rawType)) {
        mappedType = rawType;
      } else if (/refrigerated/i.test(rawType)) {
        mappedType = 'Refrigerated Truck';
      } else if (/mini/i.test(rawType)) {
        mappedType = 'Mini Truck';
      } else if (/tractor/i.test(rawType)) {
        mappedType = 'Tractor';
      } else if (/truck/i.test(rawType)) {
        mappedType = 'Truck';
      }

      const rawCapStr = req.user.transporterDetails?.vehicleCapacity || '';
      const parsedNum = parseFloat(rawCapStr);
      let defaultCapacity = 50;
      if (!isNaN(parsedNum) && parsedNum > 0) {
        defaultCapacity = /ton/i.test(rawCapStr) ? parsedNum * 10 : parsedNum;
      }

      const opLocs = req.user.transporterDetails?.operatingLocations;
      const serviceAreas = Array.isArray(opLocs) && opLocs.length > 0
        ? opLocs.map((st) => ({ state: st, districts: st === req.user.state ? [req.user.district] : [] }))
        : [{ state: req.user.state, districts: [req.user.district] }];

      profile = await TransporterProfile.create({
        userId: req.user._id,
        companyOrIndividualName: req.user.transporterDetails?.companyOrIndividualName || `${req.user.fullName}'s Logistics`,
        vehicleType: mappedType,
        vehicleNumber: req.user.transporterDetails?.vehicleRegNumber || 'HR-26-TR-1001',
        capacity: defaultCapacity,
        capacityUnit: 'quintal',
        capacityInQuintals: defaultCapacity,
        serviceAreas,
        isAvailable: true
      });

      profile = await TransporterProfile.findById(profile._id).populate(
        'userId',
        'fullName email phone state district village profileImage'
      );
    }

    return successResponse(res, profile, 'Transporter profile retrieved successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Toggle or update availability status
 * @route   PATCH /api/transporters/availability
 * @access  Private (Transporter only)
 */
exports.toggleAvailability = async (req, res, next) => {
  try {
    let profile = await TransporterProfile.findOne({ userId: req.user._id });

    if (!profile) {
      return errorResponse(res, 'Transporter profile not found. Please complete fleet profile first.', 404);
    }

    const { isAvailable } = req.body;
    profile.isAvailable = isAvailable !== undefined ? Boolean(isAvailable) : !profile.isAvailable;
    await profile.save();

    return successResponse(
      res,
      { isAvailable: profile.isAvailable },
      `Fleet availability status updated to: ${profile.isAvailable ? 'AVAILABLE' : 'OFFLINE'}`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get public/internal transporter profile by User ID
 * @route   GET /api/transporters/:userId
 * @access  Private (Authenticated users)
 */
exports.getTransporterById = async (req, res, next) => {
  try {
    const profile = await TransporterProfile.findOne({ userId: req.params.userId }).populate(
      'userId',
      'fullName phone email state district village profileImage'
    );

    if (!profile) {
      return errorResponse(res, 'Transporter profile not found', 404);
    }

    return successResponse(res, profile, 'Transporter details retrieved');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    List available transporters with filters (Admin & Internal Matchmaking)
 * @route   GET /api/transporters
 * @access  Private (Authenticated users)
 */
exports.listTransporters = async (req, res, next) => {
  try {
    const { vehicleType, minCapacity, state, district, availableOnly } = req.query;

    const filter = {};

    if (availableOnly === 'true' || availableOnly === undefined) {
      filter.isAvailable = true;
    }

    if (vehicleType && VEHICLE_TYPES.includes(vehicleType)) {
      filter.vehicleType = vehicleType;
    }

    if (minCapacity) {
      filter.capacityInQuintals = { $gte: Number(minCapacity) };
    }

    if (state) {
      filter['serviceAreas.state'] = new RegExp(state, 'i');
    }

    if (district) {
      filter['serviceAreas.districts'] = new RegExp(district, 'i');
    }

    const transporters = await TransporterProfile.find(filter)
      .populate('userId', 'fullName phone email state district village profileImage')
      .sort({ capacityInQuintals: -1 });

    return successResponse(
      res,
      { count: transporters.length, transporters },
      'Transporters retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};
