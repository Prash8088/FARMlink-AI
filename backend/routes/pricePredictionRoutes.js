const express = require('express');
const router = express.Router();
const {
  getPricePredictionHealth,
  getSupportedMarkets,
  getPriceHistory,
  predictCropPrice,
  compareMarkets,
  getPriceModelMetrics,
  retrainPricePredictionModels
} = require('../controllers/pricePredictionController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);

// Service readiness
router.get('/health', getPricePredictionHealth);

// Market discovery, historical series, predictions, comparisons & safe evaluation metrics
router.get('/markets', authorize('farmer', 'buyer', 'admin'), getSupportedMarkets);
router.get('/history', authorize('farmer', 'buyer', 'admin'), getPriceHistory);
router.post('/predict', authorize('farmer', 'buyer', 'admin'), predictCropPrice);
router.get('/compare-markets', authorize('farmer', 'buyer', 'admin'), compareMarkets);
router.get('/metrics', authorize('farmer', 'buyer', 'admin'), getPriceModelMetrics);

// Strict Admin-only model retraining
router.post('/admin/retrain', authorize('admin'), retrainPricePredictionModels);

module.exports = router;
