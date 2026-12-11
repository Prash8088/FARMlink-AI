const express = require('express');
const router = express.Router();
const {
  getBlockchainHealth,
  verifyOrderAudit,
  getOrderAuditTrail,
  retryPendingAudits
} = require('../controllers/blockchainController');
const { protect, authorize } = require('../middleware/authMiddleware');

// Health check endpoint (can be checked to determine network availability)
router.get('/health', getBlockchainHealth);

// Authenticated order audit endpoints
router.get('/orders/:orderId/verify', protect, verifyOrderAudit);
router.get('/orders/:orderId/audit', protect, getOrderAuditTrail);

// Admin-only retry trigger
router.post('/retry-pending', protect, authorize('admin'), retryPendingAudits);

module.exports = router;
