const express = require('express');
const router = express.Router();
const {
  getProfitIntelligenceHealth,
  getFarmerOptimizationContext,
  calculateProfit,
  compareMarkets,
  compareTransporters,
  optimizeProfitAndLogistics,
  getAnalysisHistory,
  getAnalysisHistoryById,
  deleteAnalysisHistoryById
} = require('../controllers/profitIntelligenceController');
const { protect, authorize } = require('../middleware/authMiddleware');

router.use(protect);

// Service readiness
router.get('/health', getProfitIntelligenceHealth);

// Farmer/Admin strictly scoped profit intelligence & logistics optimization endpoints
// Buyers and transporters receive 403 Forbidden to protect private farmer economics
router.get('/context', authorize('farmer', 'admin'), getFarmerOptimizationContext);
router.post('/calculate', authorize('farmer', 'admin'), calculateProfit);
router.post('/compare-markets', authorize('farmer', 'admin'), compareMarkets);
router.post('/compare-transporters', authorize('farmer', 'admin'), compareTransporters);
router.post('/optimize', authorize('farmer', 'admin'), optimizeProfitAndLogistics);
router.get('/history', authorize('farmer', 'admin'), getAnalysisHistory);
router.get('/history/:id', authorize('farmer', 'admin'), getAnalysisHistoryById);
router.delete('/history/:id', authorize('farmer', 'admin'), deleteAnalysisHistoryById);

module.exports = router;
