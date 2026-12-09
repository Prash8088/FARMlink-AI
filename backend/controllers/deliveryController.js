const { Delivery, DELIVERY_STATUSES } = require('../models/Delivery');
const { TransportRequest } = require('../models/TransportRequest');
const { Order } = require('../models/Order');
const orderAuditService = require('../services/orderAuditService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

// Allowed sequential status transitions
const ALLOWED_NEXT_STATUSES = {
  TRANSPORTER_ASSIGNED: ['PICKUP_PENDING', 'CANCELLED'],
  PICKUP_PENDING: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['IN_TRANSIT', 'CANCELLED'],
  IN_TRANSIT: ['DELIVERED', 'CANCELLED'],
  DELIVERED: ['DELIVERY_CONFIRMED'],
  DELIVERY_CONFIRMED: [],
  CANCELLED: []
};

/**
 * @desc    Get all deliveries filtered by user role
 * @route   GET /api/deliveries
 * @access  Private
 */
exports.getDeliveries = async (req, res, next) => {
  try {
    const { status, orderId } = req.query;
    const filter = {};

    if (status) filter.currentStatus = status;
    if (orderId) filter.orderId = orderId;

    if (req.user.role === 'transporter') {
      filter.transporterId = req.user._id;
    } else if (req.user.role === 'farmer') {
      filter.farmerId = req.user._id;
    } else if (req.user.role === 'buyer') {
      filter.buyerId = req.user._id;
    }
    // Admin sees all

    const deliveries = await Delivery.find(filter)
      .populate('orderId', 'orderNumber status agreedPrice agreedQuantity totalAmount')
      .populate('transporterId', 'fullName phone email profileImage')
      .populate('farmerId', 'fullName phone email village district state')
      .populate('buyerId', 'fullName phone email village district state')
      .sort({ updatedAt: -1 });

    return successResponse(
      res,
      { count: deliveries.length, deliveries },
      'Deliveries retrieved successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get single delivery by ID
 * @route   GET /api/deliveries/:id
 * @access  Private
 */
exports.getDeliveryById = async (req, res, next) => {
  try {
    const delivery = await Delivery.findById(req.params.id)
      .populate('orderId')
      .populate('requestId')
      .populate('quotationId')
      .populate('transporterId', 'fullName phone email profileImage transporterDetails')
      .populate('farmerId', 'fullName phone email state district village')
      .populate('buyerId', 'fullName phone email state district village')
      .populate('statusHistory.updatedBy', 'fullName role');

    if (!delivery) {
      return errorResponse(res, 'Delivery record not found', 404);
    }

    const userIdStr = req.user._id.toString();
    const isParticipant =
      delivery.transporterId?._id?.toString() === userIdStr ||
      delivery.buyerId?._id?.toString() === userIdStr ||
      delivery.farmerId?._id?.toString() === userIdStr;
    if (!isParticipant && req.user.role !== 'admin') {
      return errorResponse(res, 'Access denied: Not authorized to view this delivery record.', 403);
    }

    return successResponse(res, delivery, 'Delivery details retrieved');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Update delivery status and push to audit timeline
 * @route   PATCH /api/deliveries/:id/status
 * @access  Private (Transporter for in-transit; Buyer/Farmer/Admin for confirmation)
 */
exports.updateDeliveryStatus = async (req, res, next) => {
  try {
    const { status: targetStatus, notes = '', location } = req.body;

    if (!targetStatus || !DELIVERY_STATUSES.includes(targetStatus)) {
      return errorResponse(
        res,
        `Invalid status. Allowed values: ${DELIVERY_STATUSES.join(', ')}`,
        422
      );
    }

    const delivery = await Delivery.findById(req.params.id);
    if (!delivery) {
      return errorResponse(res, 'Delivery not found', 404);
    }

    const currentStatus = delivery.currentStatus;
    const allowedNext = ALLOWED_NEXT_STATUSES[currentStatus] || [];

    // 1. Strict status workflow check
    if (!allowedNext.includes(targetStatus)) {
      return errorResponse(
        res,
        `Invalid status transition: Cannot transition from ${currentStatus} to ${targetStatus}. Allowed next states: [${allowedNext.join(', ')}]`,
        400
      );
    }

    // 2. Authorization check
    const userIdStr = req.user._id.toString();
    const isTransporter = delivery.transporterId.toString() === userIdStr;
    const isBuyer = delivery.buyerId.toString() === userIdStr;
    const isFarmer = delivery.farmerId.toString() === userIdStr;
    const isAdmin = req.user.role === 'admin';

    // Transporter actions: PICKUP_PENDING, PICKED_UP, IN_TRANSIT, DELIVERED
    const transporterActions = ['PICKUP_PENDING', 'PICKED_UP', 'IN_TRANSIT', 'DELIVERED'];
    if (transporterActions.includes(targetStatus) && !isTransporter && !isAdmin) {
      return errorResponse(
        res,
        'Access denied: Only the assigned transporter can update transit progress.',
        403
      );
    }

    // Confirmation action: DELIVERY_CONFIRMED (Buyer, Farmer, Admin)
    if (targetStatus === 'DELIVERY_CONFIRMED' && !isBuyer && !isFarmer && !isAdmin) {
      return errorResponse(
        res,
        'Access denied: Only the consignee buyer or farmer can confirm final delivery.',
        403
      );
    }

    // 3. Update Delivery status and append to history
    delivery.currentStatus = targetStatus;

    if (targetStatus === 'PICKED_UP') {
      delivery.pickupDetails.actualPickupDate = new Date();
    }
    if (targetStatus === 'DELIVERED') {
      delivery.deliveryDetails.actualDeliveryDate = new Date();
    }

    const historyEntry = {
      status: targetStatus,
      updatedBy: req.user._id,
      role: req.user.role,
      timestamp: new Date(),
      notes: notes || `Status updated to ${targetStatus} by ${req.user.fullName}`,
      location: location || { name: '', latitude: null, longitude: null }
    };
    delivery.statusHistory.push(historyEntry);

    // 4. Synchronize TransportRequest status
    const transportRequest = await TransportRequest.findById(delivery.requestId);
    if (transportRequest) {
      if (['PICKED_UP', 'IN_TRANSIT'].includes(targetStatus)) {
        transportRequest.status = 'IN_PROGRESS';
      } else if (targetStatus === 'DELIVERY_CONFIRMED') {
        transportRequest.status = 'COMPLETED';
      } else if (targetStatus === 'CANCELLED') {
        transportRequest.status = 'CANCELLED';
      }
      await transportRequest.save();
    }

    // 5. If delivery is confirmed, mark Order as COMPLETED
    const order = await Order.findById(delivery.orderId);
    if (targetStatus === 'DELIVERY_CONFIRMED' && order && order.status !== 'COMPLETED') {
      order.status = 'COMPLETED';
      order.completedAt = new Date();
      await order.save();
    }

    // 6. Record Blockchain Audit Event for key logistics milestones
    const blockchainEventMap = {
      PICKED_UP: 'PRODUCT_PICKED_UP',
      IN_TRANSIT: 'PRODUCT_IN_TRANSIT',
      DELIVERED: 'PRODUCT_DELIVERED',
      DELIVERY_CONFIRMED: 'DELIVERY_CONFIRMED'
    };

    const blockchainEventType = blockchainEventMap[targetStatus];
    if (blockchainEventType && order) {
      try {
        const auditResult = await orderAuditService.recordOrderEvent({
          order,
          eventType: blockchainEventType,
          eventData: {
            deliveryId: delivery._id.toString(),
            deliveryNumber: delivery.deliveryNumber,
            status: targetStatus,
            carrierName: req.user.fullName,
            vehicleNumber: delivery.vehicleDetails.vehicleNumber,
            updatedAt: new Date().toISOString(),
            notes: notes || ''
          },
          actorRole: req.user.role,
          actorId: req.user._id
        });

        if (auditResult) {
          delivery.blockchainRecords.push({
            eventType: blockchainEventType,
            sequence: auditResult.sequence,
            eventHash: auditResult.eventHash,
            transactionHash: auditResult.transactionHash || null,
            recordedAt: new Date()
          });
        }
      } catch (auditErr) {
        console.warn(`[Delivery ${targetStatus}] Blockchain audit notice:`, auditErr.message);
      }
    }

    await delivery.save();

    return successResponse(
      res,
      delivery,
      `Delivery status updated to: ${targetStatus}`
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get delivery timeline
 * @route   GET /api/deliveries/:id/timeline
 * @access  Private
 */
exports.getDeliveryTimeline = async (req, res, next) => {
  try {
    const delivery = await Delivery.findById(req.params.id)
      .populate('statusHistory.updatedBy', 'fullName role')
      .select('deliveryNumber currentStatus statusHistory transporterId buyerId farmerId createdAt updatedAt');

    if (!delivery) {
      return errorResponse(res, 'Delivery not found', 404);
    }

    const userIdStr = req.user._id.toString();
    const isParticipant =
      delivery.transporterId?.toString() === userIdStr ||
      delivery.buyerId?.toString() === userIdStr ||
      delivery.farmerId?.toString() === userIdStr;
    if (!isParticipant && req.user.role !== 'admin') {
      return errorResponse(res, 'Access denied: Not authorized to view this delivery timeline.', 403);
    }

    return successResponse(
      res,
      {
        deliveryNumber: delivery.deliveryNumber,
        currentStatus: delivery.currentStatus,
        timeline: delivery.statusHistory
      },
      'Delivery timeline retrieved'
    );
  } catch (error) {
    next(error);
  }
};
