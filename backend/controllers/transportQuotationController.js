const { TransportQuotation } = require('../models/TransportQuotation');
const { TransportRequest } = require('../models/TransportRequest');
const { TransporterProfile } = require('../models/TransporterProfile');
const { Delivery } = require('../models/Delivery');
const { Order } = require('../models/Order');
const orderAuditService = require('../services/orderAuditService');
const { estimateRoute } = require('../services/routingService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

/**
 * @desc    Submit a freight quotation for an open transport request
 * @route   POST /api/transport/requests/:id/quotations
 * @access  Private (Transporter only)
 */
exports.submitQuotation = async (req, res, next) => {
  try {
    if (req.user.role !== 'transporter' && req.user.role !== 'admin') {
      return errorResponse(res, 'Access denied. Only registered transporters can submit freight quotations.', 403);
    }

    const requestId = req.params.id;
    const request = await TransportRequest.findById(requestId);
    if (!request) {
      return errorResponse(res, 'Transportation request not found', 404);
    }

    if (request.status !== 'REQUESTED' && request.status !== 'QUOTATIONS_RECEIVED') {
      return errorResponse(
        res,
        `Cannot submit quotation: This request is already ${request.status}`,
        400
      );
    }

    // 1. Fetch transporter profile
    let profile = await TransporterProfile.findOne({ userId: req.user._id });
    if (!profile) {
      // Auto-create basic profile from user details if not yet initialized
      profile = await TransporterProfile.create({
        userId: req.user._id,
        companyOrIndividualName: req.user.transporterDetails?.companyOrIndividualName || req.user.fullName,
        vehicleType: 'Pickup Truck',
        vehicleNumber: req.user.transporterDetails?.vehicleRegNumber || 'DL-01-AB-1234',
        capacity: 50,
        capacityUnit: 'quintal',
        capacityInQuintals: 50,
        isAvailable: true
      });
    }

    // 2. Capacity validation: Transporter vehicle capacity must be >= requested cargo weight
    if (profile.capacityInQuintals < request.quantityInQuintals) {
      return errorResponse(
        res,
        `Insufficient vehicle capacity! Your vehicle capacity is ${profile.capacityInQuintals} quintals, but the requested shipment requires ${request.quantityInQuintals} quintals.`,
        400
      );
    }

    // 3. Vehicle Type validation (if specific type required, e.g. Refrigerated Truck)
    if (
      request.requiredVehicleType &&
      request.requiredVehicleType !== 'Any' &&
      profile.vehicleType !== request.requiredVehicleType
    ) {
      return errorResponse(
        res,
        `Vehicle type mismatch: This consignment requires a "${request.requiredVehicleType}", but your vehicle is a "${profile.vehicleType}".`,
        400
      );
    }

    if (request.specialHandling === 'Refrigeration Required' && !profile.hasRefrigeration) {
      return errorResponse(
        res,
        'Special handling requirement: Refrigerated truck required for this consignment.',
        400
      );
    }

    // 4. Duplicate quotation guard: Prevent multiple active quotations from same carrier
    const existingQuote = await TransportQuotation.findOne({
      requestId: request._id,
      transporterId: req.user._id,
      status: { $in: ['PENDING', 'ACCEPTED'] }
    });

    if (existingQuote) {
      return errorResponse(
        res,
        `You have already submitted an active quotation for this transport request (${existingQuote.quotationNumber}: ₹${existingQuote.totalPrice})`,
        400
      );
    }

    const {
      quotedPrice,
      additionalCharges = 0,
      estimatedDistance,
      estimatedDeliveryTime,
      notes = ''
    } = req.body;

    const numQuotedPrice = Number(quotedPrice);
    if (!numQuotedPrice || numQuotedPrice <= 0) {
      return errorResponse(res, 'Valid positive quoted freight price is required', 422);
    }

    // Compute route distance if not supplied
    let routeKm = Number(estimatedDistance);
    let transitTime = estimatedDeliveryTime;
    if (!routeKm || !transitTime) {
      const routeEstimate = await estimateRoute({
        origin: request.pickupLocation,
        destination: request.deliveryLocation
      });
      if (!routeKm) routeKm = routeEstimate.distanceKm;
      if (!transitTime) transitTime = routeEstimate.durationText;
    }

    // 5. Create Quotation
    const quotation = await TransportQuotation.create({
      requestId: request._id,
      orderId: request.orderId,
      transporterId: req.user._id,
      transporterProfileId: profile._id,
      vehicleDetails: {
        vehicleType: profile.vehicleType,
        vehicleNumber: profile.vehicleNumber,
        capacity: profile.capacity,
        capacityUnit: profile.capacityUnit,
        capacityInQuintals: profile.capacityInQuintals
      },
      estimatedDistance: routeKm,
      estimatedDeliveryTime: transitTime,
      quotedPrice: numQuotedPrice,
      additionalCharges: Number(additionalCharges) || 0,
      notes,
      status: 'PENDING'
    });

    // 6. Update Transport Request status & count
    request.status = 'QUOTATIONS_RECEIVED';
    request.quotationCount = (request.quotationCount || 0) + 1;
    await request.save();

    return successResponse(
      res,
      quotation,
      'Freight quotation submitted successfully to the order owner.',
      201
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all quotations for a transport request
 * @route   GET /api/transport/requests/:id/quotations
 * @access  Private
 */
exports.getQuotationsForRequest = async (req, res, next) => {
  try {
    const requestId = req.params.id;
    const request = await TransportRequest.findById(requestId).populate('orderId');
    if (!request) {
      return errorResponse(res, 'Transportation request not found', 404);
    }

    const order = request.orderId;
    const userIdStr = req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    const isParticipant =
      order &&
      (order.buyerId?.toString() === userIdStr || order.farmerId?.toString() === userIdStr);

    const filter = { requestId };
    if (req.user.role === 'transporter') {
      filter.transporterId = req.user._id;
    } else if (!isParticipant && !isAdmin) {
      return errorResponse(res, 'Access denied: Not authorized to view quotations for this order.', 403);
    }

    const quotations = await TransportQuotation.find(filter)
      .populate('transporterId', 'fullName phone email profileImage')
      .populate('transporterProfileId')
      .sort({ totalPrice: 1, createdAt: 1 });

    return successResponse(
      res,
      { count: quotations.length, quotations },
      'Quotations retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Accept a transporter quotation, assign carrier, and generate delivery track
 * @route   PATCH /api/transport/quotations/:id/accept
 * @access  Private (Buyer, Farmer, Admin)
 */
exports.acceptQuotation = async (req, res, next) => {
  try {
    const quotation = await TransportQuotation.findById(req.params.id)
      .populate('transporterId')
      .populate('transporterProfileId');

    if (!quotation) {
      return errorResponse(res, 'Quotation not found', 404);
    }

    if (quotation.status !== 'PENDING') {
      return errorResponse(res, `Quotation cannot be accepted. Current status: ${quotation.status}`, 400);
    }

    const request = await TransportRequest.findById(quotation.requestId);
    if (!request) {
      return errorResponse(res, 'Associated transport request not found', 404);
    }

    if (request.status === 'ASSIGNED' || request.status === 'COMPLETED') {
      return errorResponse(
        res,
        'This transport request has already been assigned or completed. Conflicting active assignments are prevented.',
        400
      );
    }

    // Authorization: User must be buyer, farmer of the order, or admin
    const order = await Order.findById(request.orderId);
    if (!order) {
      return errorResponse(res, 'Associated order not found', 404);
    }

    const userIdStr = req.user._id.toString();
    const isBuyer = order.buyerId.toString() === userIdStr;
    const isFarmer = order.farmerId.toString() === userIdStr;
    const isAdmin = req.user.role === 'admin';

    if (!isBuyer && !isFarmer && !isAdmin) {
      return errorResponse(res, 'Unauthorized: Only the buyer or farmer of this order can select a transporter', 403);
    }

    // 1. Mark accepted quotation
    quotation.status = 'ACCEPTED';
    quotation.acceptedAt = new Date();
    await quotation.save();

    // 2. Reject all other pending quotations for this request
    await TransportQuotation.updateMany(
      { requestId: request._id, _id: { $ne: quotation._id }, status: 'PENDING' },
      { $set: { status: 'REJECTED', rejectedAt: new Date() } }
    );

    // 3. Create Delivery tracking document
    const delivery = await Delivery.create({
      orderId: order._id,
      orderNumber: order.orderNumber,
      requestId: request._id,
      quotationId: quotation._id,
      transporterId: quotation.transporterId._id,
      transporterProfileId: quotation.transporterProfileId?._id,
      buyerId: order.buyerId,
      farmerId: order.farmerId,
      cropName: request.cropName,
      quantity: request.quantity,
      unit: request.unit,
      currentStatus: 'TRANSPORTER_ASSIGNED',
      statusHistory: [
        {
          status: 'TRANSPORTER_ASSIGNED',
          updatedBy: req.user._id,
          role: req.user.role,
          timestamp: new Date(),
          notes: `Quotation accepted at ₹${quotation.totalPrice} by ${req.user.fullName} (${req.user.role})`
        }
      ],
      pickupDetails: {
        address: request.pickupLocation.address,
        village: request.pickupLocation.village,
        district: request.pickupLocation.district,
        state: request.pickupLocation.state,
        pincode: request.pickupLocation.pincode,
        contactPerson: request.pickupLocation.contactName,
        contactPhone: request.pickupLocation.contactPhone,
        coordinates: request.pickupLocation.coordinates,
        scheduledPickupDate: request.preferredPickupDate
      },
      deliveryDetails: {
        address: request.deliveryLocation.address,
        village: request.deliveryLocation.village,
        district: request.deliveryLocation.district,
        state: request.deliveryLocation.state,
        pincode: request.deliveryLocation.pincode,
        recipientName: request.deliveryLocation.recipientName,
        recipientPhone: request.deliveryLocation.recipientPhone,
        coordinates: request.deliveryLocation.coordinates
      },
      vehicleDetails: {
        vehicleType: quotation.vehicleDetails.vehicleType,
        vehicleNumber: quotation.vehicleDetails.vehicleNumber,
        capacity: quotation.vehicleDetails.capacity,
        capacityUnit: quotation.vehicleDetails.capacityUnit
      },
      pricing: {
        quotedPrice: quotation.quotedPrice,
        additionalCharges: quotation.additionalCharges,
        totalPrice: quotation.totalPrice,
        estimatedDistance: quotation.estimatedDistance,
        estimatedDeliveryTime: quotation.estimatedDeliveryTime
      }
    });

    // 4. Update Transport Request status
    request.status = 'ASSIGNED';
    request.activeQuotationId = quotation._id;
    request.activeDeliveryId = delivery._id;
    await request.save();

    // 5. Record Blockchain Audit Event: TRANSPORTER_ASSIGNED
    try {
      const auditResult = await orderAuditService.recordOrderEvent({
        order,
        eventType: 'TRANSPORTER_ASSIGNED',
        eventData: {
          requestId: request._id.toString(),
          quotationId: quotation._id.toString(),
          deliveryId: delivery._id.toString(),
          deliveryNumber: delivery.deliveryNumber,
          transporterName: quotation.transporterId.fullName,
          vehicleType: quotation.vehicleDetails.vehicleType,
          vehicleNumber: quotation.vehicleDetails.vehicleNumber,
          agreedFreightAmount: quotation.totalPrice,
          estimatedDistanceKm: quotation.estimatedDistance
        },
        actorRole: req.user.role,
        actorId: req.user._id
      });

      // Track blockchain record on delivery
      if (auditResult) {
        delivery.blockchainRecords.push({
          eventType: 'TRANSPORTER_ASSIGNED',
          sequence: auditResult.sequence,
          eventHash: auditResult.eventHash,
          transactionHash: auditResult.transactionHash || null,
          recordedAt: new Date()
        });
        await delivery.save();
      }
    } catch (auditErr) {
      console.warn('[QuotationAcceptance] Blockchain audit notice:', auditErr.message);
    }

    return successResponse(
      res,
      { quotation, delivery, request },
      `Transporter ${quotation.transporterId.fullName} assigned successfully! Delivery consignment ${delivery.deliveryNumber} initiated.`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Reject a transporter quotation
 * @route   PATCH /api/transport/quotations/:id/reject
 * @access  Private (Buyer, Farmer, Admin)
 */
exports.rejectQuotation = async (req, res, next) => {
  try {
    const quotation = await TransportQuotation.findById(req.params.id);
    if (!quotation) {
      return errorResponse(res, 'Quotation not found', 404);
    }

    const order = await Order.findById(quotation.orderId);
    if (!order) {
      return errorResponse(res, 'Associated order not found', 404);
    }

    const userIdStr = req.user._id.toString();
    const isBuyer = order.buyerId.toString() === userIdStr;
    const isFarmer = order.farmerId.toString() === userIdStr;
    const isAdmin = req.user.role === 'admin';

    if (!isBuyer && !isFarmer && !isAdmin) {
      return errorResponse(res, 'Unauthorized: Only the buyer or farmer of this order can reject a quotation', 403);
    }

    if (quotation.status !== 'PENDING') {
      return errorResponse(res, `Cannot reject quotation. Status is: ${quotation.status}`, 400);
    }

    quotation.status = 'REJECTED';
    quotation.rejectedAt = new Date();
    await quotation.save();

    return successResponse(res, quotation, 'Quotation rejected');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Withdraw a quotation (Transporter only)
 * @route   PATCH /api/transport/quotations/:id/withdraw
 * @access  Private (Transporter only)
 */
exports.withdrawQuotation = async (req, res, next) => {
  try {
    const quotation = await TransportQuotation.findById(req.params.id);
    if (!quotation) {
      return errorResponse(res, 'Quotation not found', 404);
    }

    if (quotation.transporterId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return errorResponse(res, 'You can only withdraw your own quotation', 403);
    }

    if (quotation.status !== 'PENDING') {
      return errorResponse(res, `Cannot withdraw quotation. Status is: ${quotation.status}`, 400);
    }

    quotation.status = 'WITHDRAWN';
    quotation.withdrawnAt = new Date();
    await quotation.save();

    return successResponse(res, quotation, 'Quotation withdrawn successfully');
  } catch (error) {
    next(error);
  }
};
