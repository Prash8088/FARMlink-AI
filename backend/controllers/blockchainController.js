const { Order } = require('../models/Order');
const { OrderAudit } = require('../models/OrderAudit');
const orderAuditService = require('../services/orderAuditService');
const blockchainService = require('../services/blockchainService');

/**
 * @desc    Check blockchain node & smart contract health
 * @route   GET /api/blockchain/health
 * @access  Private / Public
 */
const getBlockchainHealth = async (req, res, next) => {
  try {
    const status = await blockchainService.isAvailable();
    res.status(200).json({
      success: true,
      blockchain: status
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Verify tamper-evident integrity of an order's audit history against blockchain commitments
 * @route   GET /api/blockchain/orders/:orderId/verify
 * @access  Private (Buyer, Farmer involved or Admin)
 */
const verifyOrderAudit = async (req, res, next) => {
  try {
    const { orderId } = req.params;

    // Verify order existence & access permission
    const order = await Order.findById(orderId).select('buyerId farmerId orderNumber');
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const userId = req.user._id.toString();
    const isBuyer = order.buyerId.toString() === userId;
    const isFarmer = order.farmerId.toString() === userId;
    const isAdmin = req.user.role === 'admin';

    if (!isBuyer && !isFarmer && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to audit this order'
      });
    }

    const verificationResult = await orderAuditService.verifyOrderIntegrity(orderId);

    res.status(200).json(verificationResult);
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get order audit event trail
 * @route   GET /api/blockchain/orders/:orderId/audit
 * @access  Private (Buyer, Farmer involved or Admin)
 */
const getOrderAuditTrail = async (req, res, next) => {
  try {
    const { orderId } = req.params;

    const order = await Order.findById(orderId).select('buyerId farmerId orderNumber');
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const userId = req.user._id.toString();
    const isBuyer = order.buyerId.toString() === userId;
    const isFarmer = order.farmerId.toString() === userId;
    const isAdmin = req.user.role === 'admin';

    if (!isBuyer && !isFarmer && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to view this order audit trail'
      });
    }

    const audits = await OrderAudit.find({ orderId })
      .sort({ sequence: 1 })
      .select('-canonicalPayload')
      .lean();

    res.status(200).json({
      success: true,
      orderId,
      orderNumber: order.orderNumber,
      count: audits.length,
      audits
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Retry pending uncommitted audit records (Admin only)
 * @route   POST /api/blockchain/retry-pending
 * @access  Private (Admin only)
 */
const retryPendingAudits = async (req, res, next) => {
  try {
    const results = await orderAuditService.retryPendingAudits(req.body.limit || 10);
    res.status(200).json({
      success: true,
      processed: results.length,
      results
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getBlockchainHealth,
  verifyOrderAudit,
  getOrderAuditTrail,
  retryPendingAudits
};
