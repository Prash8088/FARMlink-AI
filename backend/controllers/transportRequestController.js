const { TransportRequest } = require('../models/TransportRequest');
const { TransportQuotation } = require('../models/TransportQuotation');
const { TransporterProfile } = require('../models/TransporterProfile');
const { Order } = require('../models/Order');
const { Product } = require('../models/Product');
const orderAuditService = require('../services/orderAuditService');
const { estimateRoute } = require('../services/routingService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

/**
 * Helper to convert any quantity to quintals
 */
function convertToQuintals(quantity, unit) {
  const qty = Number(quantity);
  if (unit === 'kg') return Number((qty / 100).toFixed(2));
  if (unit === 'ton') return Number((qty * 10).toFixed(2));
  return qty; // default quintal
}

/**
 * @desc    Create a new transportation request for a confirmed/accepted order
 * @route   POST /api/transport/requests
 * @access  Private (Buyer, Farmer, Admin)
 */
exports.createTransportRequest = async (req, res, next) => {
  try {
    const {
      orderId,
      requiredVehicleType = 'Any',
      preferredPickupDate,
      deliveryInstructions = '',
      specialHandling = 'Standard Bulk Dry',
      customPickupLocation,
      customDeliveryLocation
    } = req.body;

    if (!orderId) {
      return errorResponse(res, 'Order ID is required to request transportation', 422);
    }

    if (!preferredPickupDate) {
      return errorResponse(res, 'Preferred pickup date is required', 422);
    }

    // 1. Fetch order and populated product
    const order = await Order.findById(orderId).populate('productId');
    if (!order) {
      return errorResponse(res, 'Order not found', 404);
    }

    // 2. Validate order eligibility: Order must be CONFIRMED or ACCEPTED
    if (order.status !== 'CONFIRMED' && order.status !== 'ACCEPTED') {
      return errorResponse(
        res,
        `Transportation can only be requested for CONFIRMED or ACCEPTED orders. Current order status: ${order.status}`,
        400
      );
    }

    // 3. Authorization: Only buyer, farmer, or admin associated with this order can request transport
    const userIdStr = req.user._id.toString();
    const isBuyer = order.buyerId.toString() === userIdStr;
    const isFarmer = order.farmerId.toString() === userIdStr;
    const isAdmin = req.user.role === 'admin';

    if (!isBuyer && !isFarmer && !isAdmin) {
      return errorResponse(
        res,
        'Access denied: You are not authorized to request transportation for this order.',
        403
      );
    }

    // 4. Duplicate prevention: Check if an active transport request already exists
    const existingActiveRequest = await TransportRequest.findOne({
      orderId: order._id,
      status: { $nin: ['CANCELLED', 'COMPLETED'] }
    });

    if (existingActiveRequest) {
      return errorResponse(
        res,
        `An active transportation request already exists for this order (${existingActiveRequest.requestNumber}, Status: ${existingActiveRequest.status})`,
        400
      );
    }

    // 5. Build pickup and delivery locations
    const product = order.productId;
    const cropQuantity = order.agreedQuantity || order.requestedQuantity;
    const cropUnit = order.unit || 'quintal';
    const quantityInQuintals = convertToQuintals(cropQuantity, cropUnit);

    const pickupLocation = customPickupLocation || {
      address: product?.pickupLocation || `${product?.village || ''}, ${product?.district || ''}`,
      village: product?.village || '',
      district: product?.district || order.deliveryLocation?.district || '',
      state: product?.state || order.deliveryLocation?.state || '',
      pincode: '',
      contactName: isFarmer ? req.user.fullName : 'Farm Dispatcher',
      contactPhone: isFarmer ? req.user.phone : ''
    };

    const deliveryLocation = customDeliveryLocation || {
      address: order.deliveryLocation?.address || '',
      village: order.deliveryLocation?.village || '',
      district: order.deliveryLocation?.district || '',
      state: order.deliveryLocation?.state || '',
      pincode: order.deliveryLocation?.pincode || '',
      recipientName: isBuyer ? req.user.fullName : 'Receiving Warehouse',
      recipientPhone: isBuyer ? req.user.phone : ''
    };

    // 6. Create Transport Request
    const transportRequest = await TransportRequest.create({
      orderId: order._id,
      orderNumber: order.orderNumber,
      requestedBy: req.user._id,
      requesterRole: req.user.role,
      pickupLocation,
      deliveryLocation,
      cropName: product?.cropName || 'Agricultural Produce',
      quantity: cropQuantity,
      unit: cropUnit,
      quantityInQuintals,
      requiredVehicleType,
      requiredCapacity: quantityInQuintals,
      preferredPickupDate: new Date(preferredPickupDate),
      deliveryInstructions,
      specialHandling,
      status: 'REQUESTED'
    });

    // 7. Record Blockchain Audit Event (V3.5 integration)
    try {
      await orderAuditService.recordOrderEvent({
        order,
        eventType: 'TRANSPORT_REQUEST_CREATED',
        eventData: {
          requestId: transportRequest._id.toString(),
          requestNumber: transportRequest.requestNumber,
          cropName: transportRequest.cropName,
          quantity: transportRequest.quantity,
          unit: transportRequest.unit,
          requiredCapacity: transportRequest.requiredCapacity,
          pickupDistrict: pickupLocation.district,
          pickupState: pickupLocation.state,
          deliveryDistrict: deliveryLocation.district,
          deliveryState: deliveryLocation.state,
          preferredPickupDate: transportRequest.preferredPickupDate
        },
        actorRole: req.user.role,
        actorId: req.user._id
      });
    } catch (auditErr) {
      console.warn('[TransportRequest] Blockchain audit notice:', auditErr.message);
    }

    return successResponse(
      res,
      transportRequest,
      'Transportation request created successfully. Transporters can now submit freight quotations.',
      201
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get all transport requests filtered by user role
 * @route   GET /api/transport/requests
 * @access  Private (Authenticated users)
 */
exports.getTransportRequests = async (req, res, next) => {
  try {
    const { status, orderId } = req.query;
    const filter = {};

    if (status) {
      filter.status = status;
    }

    if (orderId) {
      filter.orderId = orderId;
    }

    const userIdStr = req.user._id.toString();
    let myQuotesByRequest = {};

    // Role-based visibility
    if (req.user.role === 'farmer' || req.user.role === 'buyer') {
      // Find orders where current user is farmer or buyer
      const userOrders = await Order.find({
        $or: [{ buyerId: req.user._id }, { farmerId: req.user._id }]
      }).select('_id');
      const orderIds = userOrders.map((o) => o._id);

      filter.$or = [{ requestedBy: req.user._id }, { orderId: { $in: orderIds } }];
    } else if (req.user.role === 'transporter') {
      // Transporters view open requests or requests they have quoted on
      const myQuotes = await TransportQuotation.find({ transporterId: req.user._id }).sort({ createdAt: -1 });
      const quotedRequestIds = myQuotes.map((q) => q.requestId);
      myQuotes.forEach((q) => {
        const reqKey = q.requestId.toString();
        if (!myQuotesByRequest[reqKey]) {
          myQuotesByRequest[reqKey] = q;
        }
      });

      filter.$or = [
        { status: { $in: ['REQUESTED', 'QUOTATIONS_RECEIVED'] } },
        { _id: { $in: quotedRequestIds } }
      ];
    }
    // Admin sees all requests

    const requests = await TransportRequest.find(filter)
      .populate('orderId', 'orderNumber status agreedPrice agreedQuantity totalAmount')
      .populate('requestedBy', 'fullName phone email role')
      .populate('activeQuotationId')
      .populate('activeDeliveryId')
      .sort({ createdAt: -1 })
      .lean();

    const enrichedRequests = req.user.role === 'transporter'
      ? requests.map((r) => ({
          ...r,
          myQuotation: myQuotesByRequest[r._id.toString()] || null
        }))
      : requests;

    return successResponse(
      res,
      { count: enrichedRequests.length, requests: enrichedRequests },
      'Transport requests retrieved'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single transport request by ID
 * @route   GET /api/transport/requests/:id
 * @access  Private
 */
exports.getTransportRequestById = async (req, res, next) => {
  try {
    const request = await TransportRequest.findById(req.params.id)
      .populate('orderId')
      .populate('requestedBy', 'fullName phone email role')
      .populate({
        path: 'activeQuotationId',
        populate: { path: 'transporterId', select: 'fullName phone email transporterDetails' }
      })
      .populate('activeDeliveryId');

    if (!request) {
      return errorResponse(res, 'Transportation request not found', 404);
    }

    const order = request.orderId;
    const isAdmin = req.user.role === 'admin';
    const isOrderParticipant =
      order &&
      (order.buyerId?.toString() === req.user._id.toString() ||
        order.farmerId?.toString() === req.user._id.toString());

    let quoteFilter = { requestId: request._id };
    if (req.user.role === 'transporter') {
      const isOpen = ['REQUESTED', 'QUOTATIONS_RECEIVED'].includes(request.status);
      const myQuote = await TransportQuotation.findOne({
        requestId: request._id,
        transporterId: req.user._id
      });
      if (!isOpen && !myQuote) {
        return errorResponse(res, 'Access denied: Not authorized to view this transport request.', 403);
      }
      quoteFilter.transporterId = req.user._id;
    } else if (!isOrderParticipant && !isAdmin) {
      return errorResponse(res, 'Access denied: Not authorized to view this transport request.', 403);
    }

    // Fetch quotations associated with this request
    const quotations = await TransportQuotation.find(quoteFilter)
      .populate('transporterId', 'fullName phone email profileImage transporterDetails')
      .populate('transporterProfileId')
      .sort({ quotedPrice: 1 });

    return successResponse(
      res,
      { request, quotations },
      'Transport request details retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Find matching transporters for a transport request
 * @route   GET /api/transport/requests/:id/matching-transporters
 * @access  Private (Buyer, Farmer, Admin)
 */
exports.getMatchingTransporters = async (req, res, next) => {
  try {
    const request = await TransportRequest.findById(req.params.id).populate('orderId');
    if (!request) {
      return errorResponse(res, 'Transportation request not found', 404);
    }

    const order = request.orderId;
    const userIdStr = req.user._id.toString();
    const isParticipant =
      order &&
      (order.buyerId?.toString() === userIdStr || order.farmerId?.toString() === userIdStr);
    if (!isParticipant && req.user.role !== 'admin') {
      return errorResponse(res, 'Access denied: Not authorized to view matching carriers for this order.', 403);
    }

    // 1. Vehicle Capacity Filter: Must be able to carry required quantity
    const minCapacity = request.quantityInQuintals;

    const filter = {
      isAvailable: true,
      capacityInQuintals: { $gte: minCapacity }
    };

    // 2. Vehicle Type Filter (if specific type required)
    if (request.requiredVehicleType && request.requiredVehicleType !== 'Any') {
      filter.vehicleType = request.requiredVehicleType;
    }

    if (request.specialHandling === 'Refrigeration Required') {
      filter.hasRefrigeration = true;
    }

    // Query available transporters
    const matchingTransporters = await TransporterProfile.find(filter).populate(
      'userId',
      'fullName phone email state district village profileImage'
    );

    // Calculate road distance estimate for the route
    const routeEstimate = await estimateRoute({
      origin: request.pickupLocation,
      destination: request.deliveryLocation
    });

    // Score and enrich each transporter
    const enriched = matchingTransporters.map((tp) => {
      // Check regional service area match
      const servesPickup = tp.serviceAreas.some(
        (sa) =>
          sa.state.toLowerCase() === request.pickupLocation.state.toLowerCase() ||
          sa.districts.some((d) => d.toLowerCase() === request.pickupLocation.district.toLowerCase())
      );
      const servesDelivery = tp.serviceAreas.some(
        (sa) =>
          sa.state.toLowerCase() === request.deliveryLocation.state.toLowerCase() ||
          sa.districts.some((d) => d.toLowerCase() === request.deliveryLocation.district.toLowerCase())
      );

      // Estimated freight price baseline: ₹35 / quintal / 100km or min base rate
      const baseFreightRate = Math.round(
        Math.max(routeEstimate.distanceKm * 0.35 * request.quantityInQuintals, 1200)
      );

      return {
        transporter: tp,
        servesRoute: servesPickup || servesDelivery,
        estimatedDistanceKm: routeEstimate.distanceKm,
        estimatedDurationHours: routeEstimate.durationHours,
        suggestedPrice: baseFreightRate
      };
    });

    return successResponse(
      res,
      {
        count: enriched.length,
        routeEstimate,
        matchingTransporters: enriched
      },
      'Matching transporters retrieved'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Cancel a transport request
 * @route   PATCH /api/transport/requests/:id/cancel
 * @access  Private (Requester or Admin)
 */
exports.cancelTransportRequest = async (req, res, next) => {
  try {
    const request = await TransportRequest.findById(req.params.id);
    if (!request) {
      return errorResponse(res, 'Transport request not found', 404);
    }

    const userIdStr = req.user._id.toString();
    const isOwner = request.requestedBy.toString() === userIdStr;
    const isAdmin = req.user.role === 'admin';

    if (!isOwner && !isAdmin) {
      return errorResponse(res, 'You are not authorized to cancel this request', 403);
    }

    if (request.status === 'ASSIGNED' || request.status === 'IN_PROGRESS') {
      return errorResponse(
        res,
        'Cannot cancel a transport request that has already been assigned to an active carrier. Please coordinate with the assigned transporter.',
        400
      );
    }

    request.status = 'CANCELLED';
    request.cancellationReason = req.body.reason || 'Cancelled by requester';
    request.cancelledBy = req.user._id;
    await request.save();

    // Mark pending quotations as withdrawn
    await TransportQuotation.updateMany(
      { requestId: request._id, status: 'PENDING' },
      { $set: { status: 'WITHDRAWN', withdrawnAt: new Date() } }
    );

    return successResponse(res, request, 'Transportation request cancelled successfully');
  } catch (error) {
    next(error);
  }
};
