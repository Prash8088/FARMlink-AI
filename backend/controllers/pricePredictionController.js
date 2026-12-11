const pricePredictionService = require('../services/pricePredictionService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

const ALLOWED_CROPS = ['onion', 'potato', 'tomato'];

function handleServiceError(res, err, fallbackMsg) {
  if (err?.statusCode) {
    return errorResponse(res, err.message, err.statusCode);
  }
  return errorResponse(res, fallbackMsg || 'Crop price prediction service error.', 500);
}

/**
 * @desc    Check V6 crop price prediction FastAPI health & model status
 * @route   GET /api/price-prediction/health
 * @access  Private (Authenticated users)
 */
exports.getPricePredictionHealth = async (req, res) => {
  const aiHealth = await pricePredictionService.checkHealth();
  return successResponse(
    res,
    {
      nodeGateway: 'healthy',
      aiService: aiHealth
    },
    'Price prediction engine status retrieved'
  );
};

/**
 * @desc    List supported Karnataka crops, districts, and markets with readiness telemetry
 * @route   GET /api/price-prediction/markets
 * @access  Private (Farmer, Buyer, Admin)
 */
exports.getSupportedMarkets = async (req, res) => {
  try {
    const { crop, district } = req.query;
    if (crop && !ALLOWED_CROPS.includes(String(crop).trim().toLowerCase())) {
      return errorResponse(res, `Unsupported crop '${crop}'. Supported crops: Onion, Potato, Tomato.`, 422);
    }

    const result = await pricePredictionService.getMarkets({
      crop: crop ? String(crop).trim() : undefined,
      district: district ? String(district).trim() : undefined
    });
    return successResponse(res, result, 'Supported crop markets retrieved');
  } catch (err) {
    return handleServiceError(res, err, 'Failed to load supported crop markets.');
  }
};

/**
 * @desc    Get historical weekly modal/min/max mandi price series for a crop & market
 * @route   GET /api/price-prediction/history
 * @access  Private (Farmer, Buyer, Admin)
 */
exports.getPriceHistory = async (req, res) => {
  try {
    const { crop, market, district, startDate, endDate, limit } = req.query;

    if (!crop || !String(crop).trim()) {
      return errorResponse(res, 'Query parameter "crop" is required (Onion, Potato, or Tomato).', 422);
    }
    if (!ALLOWED_CROPS.includes(String(crop).trim().toLowerCase())) {
      return errorResponse(res, `Unsupported crop '${crop}'. Supported crops: Onion, Potato, Tomato.`, 422);
    }
    if ((!market || !String(market).trim()) && (!district || !String(district).trim())) {
      return errorResponse(res, 'Please specify either "market" or "district".', 422);
    }

    const parsedLimit = limit !== undefined ? Number(limit) : 104;
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 2000) {
      return errorResponse(res, 'Query parameter "limit" must be an integer between 1 and 2000.', 422);
    }

    const result = await pricePredictionService.getHistory({
      crop: String(crop).trim(),
      market: market ? String(market).trim() : undefined,
      district: district ? String(district).trim() : undefined,
      startDate: startDate ? String(startDate).trim() : undefined,
      endDate: endDate ? String(endDate).trim() : undefined,
      limit: parsedLimit
    });

    return successResponse(res, result, 'Historical mandi price series retrieved');
  } catch (err) {
    return handleServiceError(res, err, 'Failed to load historical crop prices.');
  }
};

/**
 * @desc    Generate ML price forecast with empirical interval & reliability metadata
 * @route   POST /api/price-prediction/predict
 * @access  Private (Farmer, Buyer, Admin)
 */
exports.predictCropPrice = async (req, res) => {
  try {
    const { crop, market, district, horizonDays = 7 } = req.body || {};

    if (!crop || !String(crop).trim()) {
      return errorResponse(res, 'Field "crop" is required (Onion, Potato, or Tomato).', 422);
    }
    if (!ALLOWED_CROPS.includes(String(crop).trim().toLowerCase())) {
      return errorResponse(res, `Unsupported crop '${crop}'. Supported crops: Onion, Potato, Tomato.`, 422);
    }
    if ((!market || !String(market).trim()) && (!district || !String(district).trim())) {
      return errorResponse(res, 'Please provide either "market" or "district" for prediction.', 422);
    }

    const parsedHorizon = Number(horizonDays);
    if (!Number.isInteger(parsedHorizon) || parsedHorizon < 1 || parsedHorizon > 365) {
      return errorResponse(res, 'Field "horizonDays" must be an integer between 1 and 365.', 422);
    }

    const result = await pricePredictionService.predictPrice({
      crop: String(crop).trim(),
      market: market ? String(market).trim() : undefined,
      district: district ? String(district).trim() : undefined,
      horizonDays: parsedHorizon
    });

    return successResponse(res, result, 'Crop price forecast generated successfully');
  } catch (err) {
    return handleServiceError(res, err, 'Failed to generate crop price prediction.');
  }
};

/**
 * @desc    Compare historical & predicted mandi prices across Karnataka markets for a crop
 * @route   GET /api/price-prediction/compare-markets
 * @access  Private (Farmer, Buyer, Admin)
 */
exports.compareMarkets = async (req, res) => {
  try {
    const { crop, district, horizonDays = 7, limit = 25 } = req.query;

    if (!crop || !String(crop).trim()) {
      return errorResponse(res, 'Query parameter "crop" is required (Onion, Potato, or Tomato).', 422);
    }
    if (!ALLOWED_CROPS.includes(String(crop).trim().toLowerCase())) {
      return errorResponse(res, `Unsupported crop '${crop}'. Supported crops: Onion, Potato, Tomato.`, 422);
    }

    const parsedHorizon = Number(horizonDays);
    const parsedLimit = Number(limit);
    if (!Number.isInteger(parsedHorizon) || parsedHorizon < 1 || parsedHorizon > 365) {
      return errorResponse(res, 'Query parameter "horizonDays" must be an integer between 1 and 365.', 422);
    }
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      return errorResponse(res, 'Query parameter "limit" must be an integer between 1 and 50.', 422);
    }

    const result = await pricePredictionService.compareMarkets({
      crop: String(crop).trim(),
      district: district ? String(district).trim() : undefined,
      horizonDays: parsedHorizon,
      limit: parsedLimit
    });

    return successResponse(res, result, 'Market comparison retrieved successfully');
  } catch (err) {
    return handleServiceError(res, err, 'Failed to compare market prices.');
  }
};

/**
 * @desc    Expose safe chronological evaluation metrics & dataset provenance
 * @route   GET /api/price-prediction/metrics
 * @access  Private (Farmer, Buyer, Admin)
 */
exports.getPriceModelMetrics = async (req, res) => {
  try {
    const result = await pricePredictionService.getMetrics();
    return successResponse(res, result, 'Price prediction evaluation metrics retrieved');
  } catch (err) {
    return handleServiceError(res, err, 'Failed to load model evaluation metrics.');
  }
};

/**
 * @desc    Trigger administrative retraining of V6 price prediction models
 * @route   POST /api/price-prediction/admin/retrain
 * @access  Private (Admin only)
 */
exports.retrainPricePredictionModels = async (req, res) => {
  try {
    const result = await pricePredictionService.retrainModels();
    return successResponse(res, result, 'Crop price prediction models retrained successfully');
  } catch (err) {
    return handleServiceError(res, err, 'Failed to retrain price prediction models.');
  }
};
