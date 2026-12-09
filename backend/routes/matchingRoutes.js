const express = require('express');
const router = express.Router();
const {
  getMatchingHealth,
  getMyPreferences,
  updateMyPreferences,
  getMatchedBuyersForProduct,
  getMatchedProductsForBuyer,
  recordMatchFeedback,
  retrainMatchingModel
} = require('../controllers/matchingController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);

// Engine health
router.get('/health', getMatchingHealth);

// Buyer sourcing preferences
router.get('/preferences', authorize('buyer', 'admin'), getMyPreferences);
router.put('/preferences', authorize('buyer', 'admin'), updateMyPreferences);

// Core AI Recommendations
router.get('/buyers/for-product/:productId', authorize('farmer', 'admin'), getMatchedBuyersForProduct);
router.get('/products/for-buyer', authorize('buyer'), getMatchedProductsForBuyer);

// Feedback & Model Retraining
router.post('/feedback', authorize('farmer', 'buyer', 'admin'), recordMatchFeedback);
router.post('/admin/retrain', authorize('admin'), retrainMatchingModel);

module.exports = router;
