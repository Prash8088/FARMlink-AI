const express = require('express');
const router = express.Router();
const {
  createTransportRequest,
  getTransportRequests,
  getTransportRequestById,
  getMatchingTransporters,
  cancelTransportRequest
} = require('../controllers/transportRequestController');
const {
  submitQuotation,
  getQuotationsForRequest,
  acceptQuotation,
  rejectQuotation,
  withdrawQuotation
} = require('../controllers/transportQuotationController');
const { estimateRoute } = require('../services/routingService');
const { protect, authorize } = require('../middleware/authMiddleware');
const { successResponse, errorResponse } = require('../utils/apiResponse');

// Authenticated routes
router.use(protect);

// Route distance & time estimation
router.get('/routes/estimate', async (req, res, next) => {
  try {
    const {
      originLat,
      originLng,
      destLat,
      destLng,
      originAddress,
      originDistrict,
      originState,
      destAddress,
      destDistrict,
      destState
    } = req.query;

    const origin = {
      lat: originLat ? Number(originLat) : null,
      lng: originLng ? Number(originLng) : null,
      address: originAddress,
      district: originDistrict,
      state: originState
    };

    const destination = {
      lat: destLat ? Number(destLat) : null,
      lng: destLng ? Number(destLng) : null,
      address: destAddress,
      district: destDistrict,
      state: destState
    };

    const result = await estimateRoute({ origin, destination });
    return successResponse(res, result, 'Route estimation calculated');
  } catch (error) {
    next(error);
  }
});

// Transportation Requests
router.post('/requests', authorize('buyer', 'farmer', 'admin'), createTransportRequest);
router.get('/requests', getTransportRequests);
router.get('/requests/:id', getTransportRequestById);
router.patch('/requests/:id/cancel', cancelTransportRequest);
router.get('/requests/:id/matching-transporters', getMatchingTransporters);

// Quotations
router.post('/requests/:id/quotations', authorize('transporter', 'admin'), submitQuotation);
router.get('/requests/:id/quotations', getQuotationsForRequest);
router.patch('/quotations/:id/accept', authorize('buyer', 'farmer', 'admin'), acceptQuotation);
router.patch('/quotations/:id/reject', authorize('buyer', 'farmer', 'admin'), rejectQuotation);
router.patch('/quotations/:id/withdraw', authorize('transporter', 'admin'), withdrawQuotation);

module.exports = router;
