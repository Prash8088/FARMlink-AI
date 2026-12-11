const mongoose = require('mongoose');
const { ProfitAnalysisLog } = require('../models/ProfitAnalysisLog');
const { Order } = require('../models/Order');
const { Product } = require('../models/Product');
const { TransportRequest } = require('../models/TransportRequest');
const pricePredictionService = require('../services/pricePredictionService');
const profitService = require('../services/profitIntelligenceService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

function handleV7Error(res, err, fallbackMsg) {
  if (err?.statusCode) {
    return errorResponse(res, err.message, err.statusCode);
  }
  if (err?.name === 'CastError') {
    return errorResponse(res, 'Invalid resource identifier format.', 400);
  }
  console.error('[ProfitIntelligence] Error:', err?.message);
  return errorResponse(res, fallbackMsg || 'Unable to process profit intelligence request.', 500);
}

/**
 * @desc    Check V7 Profit Intelligence & connected V4/V6 services health
 * @route   GET /api/profit-intelligence/health
 * @access  Private (Authenticated users)
 */
exports.getProfitIntelligenceHealth = async (req, res) => {
  const aiHealth = await pricePredictionService.checkHealth();
  return successResponse(
    res,
    {
      nodeEngine: 'healthy',
      deterministicOptimizerReady: true,
      routingReady: true,
      priceForecastAiAvailable: Boolean(aiHealth.available),
      aiService: aiHealth
    },
    'Profit intelligence engine status retrieved'
  );
};

/**
 * @desc    Retrieve farmer's active listings, orders & open transport requests to pre-populate optimization workflows
 * @route   GET /api/profit-intelligence/context
 * @access  Private (Farmer, Admin)
 */
exports.getFarmerOptimizationContext = async (req, res) => {
  try {
    const farmerId = req.user._id;
    const [products, orders, transportRequests] = await Promise.all([
      Product.find({ farmerId, isActive: true })
        .select('cropName category quantity unit pricePerUnit qualityGrade district state village')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      Order.find({
        farmerId,
        status: { $in: ['ACCEPTED', 'CONFIRMED', 'COMPLETED'] }
      })
        .populate('productId', 'cropName district state')
        .select('orderNumber status agreedPrice agreedQuantity unit totalAmount deliveryLocation createdAt')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean(),
      TransportRequest.find({
        $or: [{ requestedBy: farmerId }]
      })
        .select('requestNumber orderNumber cropName quantity unit pickupLocation deliveryLocation status quotationCount')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
    ]);

    return successResponse(
      res,
      {
        farmerLocation: {
          state: req.user.state || 'Karnataka',
          district: req.user.district || '',
          village: req.user.village || ''
        },
        products,
        orders,
        transportRequests
      },
      'Farmer profit optimization context retrieved'
    );
  } catch (err) {
    return handleV7Error(res, err, 'Failed to load farmer optimization context.');
  }
};

/**
 * @desc    Calculate farmer net profit and expense breakdown (Feature 1)
 * @route   POST /api/profit-intelligence/calculate
 * @access  Private (Farmer, Admin)
 */
exports.calculateProfit = async (req, res) => {
  try {
    const body = req.body || {};
    const pickupLocation = body.pickupLocation || {
      state: req.user.state || '',
      district: req.user.district || '',
      village: req.user.village || ''
    };

    const result = profitService.calculateProfit({
      ...body,
      pickupLocation
    });

    let savedRecord = null;
    if (body.saveToHistory === true) {
      savedRecord = await ProfitAnalysisLog.create({
        farmerId: req.user._id,
        analysisType: 'CALCULATOR',
        crop: result.crop,
        assumptions: {
          quantity: result.quantityInput,
          quantityUnit: result.quantityUnit,
          normalizedQuantityQuintals: result.normalizedQuantityQuintals,
          pickupLocation: {
            state: pickupLocation.state || '',
            district: pickupLocation.district || '',
            village: pickupLocation.village || ''
          },
          selectedMarket: result.selectedMarket,
          priceSource: result.priceSource,
          sellingPricePerQuintal: result.sellingPricePerQuintal,
          priceUnitConfirmed: result.priceUnitConfirmed,
          transportExpense: result.expenseBreakdown.transportationExpense,
          transportExpenseSource: result.expenseBreakdown.transportCostSource,
          loadingExpense: result.expenseBreakdown.loadingExpense,
          otherExpenses: result.expenseBreakdown.otherExpenses
        },
        results: {
          grossRevenue: result.grossRevenue,
          totalExpenses: result.totalExpenses,
          estimatedNetProfit: result.estimatedNetProfit,
          profitPerQuintal: result.profitPerQuintal,
          recommendedMarket: result.selectedMarket,
          explanation: result.warnings.join(' '),
          dataLimitations: result.warnings
        }
      });
    }

    return successResponse(
      res,
      {
        calculation: result,
        savedAnalysisId: savedRecord?._id || null
      },
      'Farmer profit calculation completed'
    );
  } catch (err) {
    return handleV7Error(res, err, 'Failed to calculate profit breakdown.');
  }
};

/**
 * @desc    Compare eligible markets by estimated net profit (Feature 2)
 * @route   POST /api/profit-intelligence/compare-markets
 * @access  Private (Farmer, Admin)
 */
exports.compareMarkets = async (req, res) => {
  try {
    const body = req.body || {};
    const pickupLocation = body.pickupLocation || {
      state: req.user.state || 'Karnataka',
      district: req.user.district || '',
      village: req.user.village || ''
    };

    const result = await profitService.compareMarketsForProfit({
      farmerId: req.user._id,
      crop: body.crop,
      quantity: body.quantity,
      quantityUnit: body.quantityUnit || 'quintal',
      pickupLocation,
      horizonDays: body.horizonDays || 7,
      loadingCost: body.loadingCost ?? 0,
      otherExpenses: body.otherExpenses ?? 0,
      customRatePerKmPerQuintal: body.customRatePerKmPerQuintal || 0.35,
      allowV4FreightEstimate: body.allowV4FreightEstimate !== false,
      manualMarketCandidates: body.manualMarketCandidates || null,
      orderId: body.orderId || null,
      requestId: body.requestId || null,
      limit: body.limit || 20
    });

    let savedRecord = null;
    if (body.saveToHistory === true && result.recommendedMarket) {
      const rec = result.recommendedMarket;
      savedRecord = await ProfitAnalysisLog.create({
        farmerId: req.user._id,
        analysisType: 'MARKET_COMPARISON',
        crop: result.crop,
        assumptions: {
          quantity: result.quantityInput,
          quantityUnit: result.quantityUnit,
          normalizedQuantityQuintals: result.normalizedQuantityQuintals,
          pickupLocation: {
            state: pickupLocation.state || '',
            district: pickupLocation.district || '',
            village: pickupLocation.village || ''
          },
          selectedMarket: rec.market,
          selectedDistrict: rec.district,
          horizonDays: result.horizonDays,
          priceSource: 'ML_PREDICTED',
          sellingPricePerQuintal: rec.predictedPrice,
          priceUnitConfirmed: true,
          transportExpense: rec.transportCost,
          transportExpenseSource: rec.transportCostType,
          loadingExpense: rec.loadingExpense,
          otherExpenses: rec.otherExpenses
        },
        results: {
          grossRevenue: rec.predictedGrossRevenue,
          totalExpenses: rec.totalExpenses,
          estimatedNetProfit: rec.estimatedNetProfit,
          profitPerQuintal: rec.profitPerQuintal,
          recommendedMarket: rec.market,
          distanceKm: rec.distanceKm,
          reliabilityCategory: rec.reliabilityCategory,
          explanation: result.recommendationExplanation
        }
      });
    }

    return successResponse(
      res,
      {
        ...result,
        savedAnalysisId: savedRecord?._id || null
      },
      result.insufficientData
        ? 'Insufficient data to compare markets reliably'
        : 'Market profit comparison completed'
    );
  } catch (err) {
    return handleV7Error(res, err, 'Failed to execute intelligent market comparison.');
  }
};

/**
 * @desc    Compare transporters on cost, distance, capacity & availability (Feature 3)
 * @route   POST /api/profit-intelligence/compare-transporters
 * @access  Private (Farmer, Admin)
 */
exports.compareTransporters = async (req, res) => {
  try {
    const body = req.body || {};
    const origin = body.origin || body.pickupLocation || {
      state: req.user.state || 'Karnataka',
      district: req.user.district || '',
      village: req.user.village || ''
    };
    const destination = body.destination || {
      state: body.destinationState || 'Karnataka',
      district: body.destinationDistrict || '',
      market: body.destinationMarket || ''
    };

    const result = await profitService.compareTransportersForLogistics({
      farmerId: req.user._id,
      quantity: body.quantity,
      quantityUnit: body.quantityUnit || 'quintal',
      origin,
      destination,
      requiredVehicleType: body.requiredVehicleType || 'Any',
      specialHandling: body.specialHandling || 'Standard Bulk Dry',
      requestId: body.requestId || null,
      orderId: body.orderId || null
    });

    return successResponse(res, result, 'Transporter comparison completed');
  } catch (err) {
    return handleV7Error(res, err, 'Failed to compare transporter options.');
  }
};

/**
 * @desc    Run end-to-end Market + Transporter Net-Profit Optimization (Feature 4)
 * @route   POST /api/profit-intelligence/optimize
 * @access  Private (Farmer, Admin)
 */
exports.optimizeProfitAndLogistics = async (req, res) => {
  try {
    const body = req.body || {};
    const pickupLocation = body.pickupLocation || {
      state: req.user.state || 'Karnataka',
      district: req.user.district || '',
      village: req.user.village || ''
    };

    const result = await profitService.optimizeLogisticsAndProfit({
      farmerId: req.user._id,
      crop: body.crop,
      quantity: body.quantity,
      quantityUnit: body.quantityUnit || 'quintal',
      pickupLocation,
      horizonDays: body.horizonDays || 7,
      requiredVehicleType: body.requiredVehicleType || 'Any',
      specialHandling: body.specialHandling || 'Standard Bulk Dry',
      loadingCost: body.loadingCost ?? 0,
      otherExpenses: body.otherExpenses ?? 0,
      customRatePerKmPerQuintal: body.customRatePerKmPerQuintal || 0.35,
      manualMarketCandidates: body.manualMarketCandidates || null,
      orderId: body.orderId || null,
      requestId: body.requestId || null,
      maxMarketsToEvaluate: body.maxMarketsToEvaluate || 10
    });

    let savedRecord = null;
    if (body.saveToHistory === true && result.bestOption) {
      const best = result.bestOption;
      savedRecord = await ProfitAnalysisLog.create({
        farmerId: req.user._id,
        analysisType: 'LOGISTICS_OPTIMIZATION',
        crop: result.crop,
        assumptions: {
          quantity: result.quantityInput,
          quantityUnit: result.quantityUnit,
          normalizedQuantityQuintals: result.normalizedQuantityQuintals,
          pickupLocation: {
            state: pickupLocation.state || '',
            district: pickupLocation.district || '',
            village: pickupLocation.village || ''
          },
          selectedMarket: best.market,
          selectedDistrict: best.district,
          horizonDays: result.horizonDays,
          priceSource: 'ML_PREDICTED',
          sellingPricePerQuintal: best.predictedPrice,
          priceUnitConfirmed: true,
          transportExpense: best.transportExpense,
          transportExpenseSource: best.transportCostSource,
          loadingExpense: best.loadingExpense,
          otherExpenses: best.otherExpenses,
          orderId: body.orderId || null,
          transportRequestId: body.requestId || null
        },
        results: {
          grossRevenue: best.grossRevenue,
          totalExpenses: best.totalExpenses,
          estimatedNetProfit: best.estimatedNetProfit,
          profitPerQuintal: best.profitPerQuintal,
          recommendedMarket: best.market,
          recommendedTransporter: best.transporterName,
          distanceKm: best.distanceKm,
          reliabilityCategory: best.reliabilityCategory,
          explanation: result.explanation,
          dataLimitations: result.dataLimitations
        }
      });
    }

    return successResponse(
      res,
      {
        ...result,
        savedAnalysisId: savedRecord?._id || null
      },
      result.insufficientData
        ? 'Insufficient data to optimize profit and logistics'
        : 'Smart logistics and net profit optimization completed'
    );
  } catch (err) {
    return handleV7Error(res, err, 'Failed to run logistics optimization.');
  }
};

/**
 * @desc    Retrieve farmer's persisted profit & optimization analysis history
 * @route   GET /api/profit-intelligence/history
 * @access  Private (Farmer owns own records; Admin can filter by farmerId)
 */
exports.getAnalysisHistory = async (req, res) => {
  try {
    const { farmerId: requestedFarmerId, analysisType, limit = 20 } = req.query;

    // Security guard: farmers cannot query another farmer's private profit logs
    if (
      requestedFarmerId &&
      req.user.role !== 'admin' &&
      requestedFarmerId.toString() !== req.user._id.toString()
    ) {
      return errorResponse(
        res,
        'Access denied: You cannot access another farmer\'s profit intelligence history.',
        403
      );
    }

    const filter = {};
    if (req.user.role === 'admin' && requestedFarmerId) {
      if (!mongoose.Types.ObjectId.isValid(requestedFarmerId)) {
        return errorResponse(res, 'Invalid farmerId filter.', 422);
      }
      filter.farmerId = requestedFarmerId;
    } else if (req.user.role !== 'admin') {
      filter.farmerId = req.user._id;
    }

    if (analysisType) {
      filter.analysisType = String(analysisType).trim();
    }

    const parsedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const logs = await ProfitAnalysisLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(parsedLimit)
      .lean();

    return successResponse(
      res,
      {
        count: logs.length,
        history: logs
      },
      'Profit intelligence analysis history retrieved'
    );
  } catch (err) {
    return handleV7Error(res, err, 'Failed to retrieve profit analysis history.');
  }
};

/**
 * @desc    Get single saved analysis snapshot (ownership protected)
 * @route   GET /api/profit-intelligence/history/:id
 * @access  Private (Owning Farmer, Admin)
 */
exports.getAnalysisHistoryById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return errorResponse(res, 'Invalid analysis record ID.', 400);
    }
    const record = await ProfitAnalysisLog.findById(req.params.id).lean();
    if (!record) {
      return errorResponse(res, 'Profit analysis record not found.', 404);
    }
    if (
      req.user.role !== 'admin' &&
      record.farmerId.toString() !== req.user._id.toString()
    ) {
      return errorResponse(
        res,
        'Access denied: You are not authorized to view another farmer\'s calculation.',
        403
      );
    }
    return successResponse(res, record, 'Profit analysis record retrieved');
  } catch (err) {
    return handleV7Error(res, err, 'Failed to retrieve profit analysis record.');
  }
};

/**
 * @desc    Delete saved analysis snapshot (ownership protected)
 * @route   DELETE /api/profit-intelligence/history/:id
 * @access  Private (Owning Farmer, Admin)
 */
exports.deleteAnalysisHistoryById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return errorResponse(res, 'Invalid analysis record ID.', 400);
    }
    const record = await ProfitAnalysisLog.findById(req.params.id);
    if (!record) {
      return errorResponse(res, 'Profit analysis record not found.', 404);
    }
    if (
      req.user.role !== 'admin' &&
      record.farmerId.toString() !== req.user._id.toString()
    ) {
      return errorResponse(
        res,
        'Access denied: You are not authorized to delete another farmer\'s calculation.',
        403
      );
    }
    await record.deleteOne();
    return successResponse(res, { deletedId: req.params.id }, 'Saved profit analysis deleted');
  } catch (err) {
    return handleV7Error(res, err, 'Failed to delete profit analysis record.');
  }
};
