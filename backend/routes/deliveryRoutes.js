const express = require('express');
const router = express.Router();
const {
  getDeliveries,
  getDeliveryById,
  updateDeliveryStatus,
  getDeliveryTimeline
} = require('../controllers/deliveryController');
const { protect } = require('../middleware/authMiddleware');

// Authenticated routes
router.use(protect);

router.get('/', getDeliveries);
router.get('/:id', getDeliveryById);
router.patch('/:id/status', updateDeliveryStatus);
router.get('/:id/timeline', getDeliveryTimeline);

module.exports = router;
