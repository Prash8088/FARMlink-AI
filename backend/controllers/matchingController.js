const { Product, PRODUCT_CATEGORIES, QUALITY_GRADES } = require('../models/Product');
const User = require('../models/User');
const { Order } = require('../models/Order');
const { BuyerPreference } = require('../models/BuyerPreference');
const { BuyerMatchLog, MATCH_ACTIONS } = require('../models/BuyerMatchLog');
const matchingService = require('../services/matchingService');
const { successResponse, errorResponse } = require('../utils/apiResponse');

/**
 * @desc    Check AI Buyer Matching microservice & fallback readiness
 * @route   GET /api/matching/health
 * @access  Private (Authenticated users)
 */
exports.getMatchingHealth = async (req, res, next) => {
  try {
    const aiHealth = await matchingService.checkAiHealth();
    return successResponse(
      res,
      {
        nodeOrchestrator: 'healthy',
        fallbackAvailable: true,
        aiService: aiHealth
      },
      'AI Matching engine status retrieved'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get current buyer's sourcing preferences (auto-initializes from User.buyerDetails if empty)
 * @route   GET /api/matching/preferences
 * @access  Private (Buyer only)
 */
exports.getMyPreferences = async (req, res, next) => {
  try {
    let pref = await BuyerPreference.findOne({ buyerId: req.user._id });

    if (!pref) {
      const normalizedCats = matchingService.normalizeCategories(
        req.user.buyerDetails?.requiredCategories || []
      );
      pref = await BuyerPreference.create({
        buyerId: req.user._id,
        preferredCategories: normalizedCats,
        preferredCrops: [],
        preferredGrades: ['Grade A (Premium)', 'Grade B (Standard)'],
        preferredUnit: 'quintal',
        preferredStates: req.user.state ? [req.user.state] : [],
        preferredDistricts: req.user.district ? [req.user.district] : [],
        maxDistanceKm: 600,
        isActivelySourcing: true
      });
    }

    return successResponse(res, pref, 'Buyer sourcing preferences retrieved');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Create or update current buyer's sourcing preferences
 * @route   PUT /api/matching/preferences
 * @access  Private (Buyer only)
 */
exports.updateMyPreferences = async (req, res, next) => {
  try {
    const {
      preferredCategories,
      preferredCrops,
      preferredGrades,
      preferredUnit = 'quintal',
      minQuantity,
      maxQuantity,
      maxPricePerUnit,
      preferredStates,
      preferredDistricts,
      maxDistanceKm,
      isActivelySourcing,
      notes
    } = req.body;

    // Normalize category strings if provided
    let cleanCategories = [];
    if (Array.isArray(preferredCategories)) {
      cleanCategories = matchingService.normalizeCategories(preferredCategories);
    }

    const cleanGrades = Array.isArray(preferredGrades)
      ? preferredGrades.filter((g) => QUALITY_GRADES.includes(g))
      : ['Grade A (Premium)', 'Grade B (Standard)'];

    const prefPayload = {
      buyerId: req.user._id,
      preferredCategories: cleanCategories,
      preferredCrops: Array.isArray(preferredCrops)
        ? preferredCrops.map((c) => String(c).trim()).filter(Boolean)
        : [],
      preferredGrades: cleanGrades,
      preferredUnit: ['kg', 'quintal', 'ton'].includes(preferredUnit) ? preferredUnit : 'quintal',
      minQuantity: minQuantity !== undefined && minQuantity !== '' && minQuantity !== null ? Number(minQuantity) : null,
      maxQuantity: maxQuantity !== undefined && maxQuantity !== '' && maxQuantity !== null ? Number(maxQuantity) : null,
      maxPricePerUnit:
        maxPricePerUnit !== undefined && maxPricePerUnit !== '' && maxPricePerUnit !== null
          ? Number(maxPricePerUnit)
          : null,
      preferredStates: Array.isArray(preferredStates)
        ? preferredStates.map((s) => String(s).trim()).filter(Boolean)
        : [],
      preferredDistricts: Array.isArray(preferredDistricts)
        ? preferredDistricts.map((d) => String(d).trim()).filter(Boolean)
        : [],
      maxDistanceKm: maxDistanceKm !== undefined && maxDistanceKm !== '' ? Number(maxDistanceKm) : 600,
      isActivelySourcing: isActivelySourcing !== undefined ? Boolean(isActivelySourcing) : true,
      notes: notes ? String(notes).trim() : ''
    };

    let pref = await BuyerPreference.findOne({ buyerId: req.user._id });
    if (pref) {
      Object.assign(pref, prefPayload);
      await pref.save();
    } else {
      pref = await BuyerPreference.create(prefPayload);
    }

    // Backward-compatible sync with User.buyerDetails.requiredCategories
    if (cleanCategories.length > 0) {
      await User.findByIdAndUpdate(req.user._id, {
        $set: { 'buyerDetails.requiredCategories': cleanCategories }
      });
    }

    return successResponse(res, pref, 'Buyer sourcing preferences updated successfully');
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Identify and rank suitable buyers for a farmer's crop listing
 * @route   GET /api/matching/buyers/for-product/:productId
 * @access  Private (Farmer owning product, or Admin)
 */
exports.getMatchedBuyersForProduct = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.productId);
    if (!product) {
      return errorResponse(res, 'Product listing not found', 404);
    }

    const isOwner = product.farmerId.toString() === req.user._id.toString();
    const isAdmin = req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return errorResponse(
        res,
        'Access denied: You can only view AI buyer recommendations for your own crop listings.',
        403
      );
    }

    const topK = Math.min(30, Math.max(1, parseInt(req.query.topK, 10) || 10));
    const matchResult = await matchingService.matchBuyersForProduct(product, topK);

    return successResponse(
      res,
      {
        productId: product._id,
        cropName: product.cropName,
        category: product.category,
        ...matchResult
      },
      'AI matched buyers ranked successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Identify and rank suitable crop listings for the authenticated buyer
 * @route   GET /api/matching/products/for-buyer
 * @access  Private (Buyer only)
 */
exports.getMatchedProductsForBuyer = async (req, res, next) => {
  try {
    const topK = Math.min(30, Math.max(1, parseInt(req.query.topK, 10) || 10));
    const matchResult = await matchingService.matchProductsForBuyer(req.user, topK);

    return successResponse(
      res,
      {
        buyerId: req.user._id,
        ...matchResult
      },
      'AI recommended produce listings ranked successfully'
    );
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Record explicit farmer or buyer feedback on an AI recommendation
 * @route   POST /api/matching/feedback
 * @access  Private (Farmer, Buyer, Admin)
 */
exports.recordMatchFeedback = async (req, res, next) => {
  try {
    const {
      productId,
      buyerId,
      action,
      matchScore = 0,
      predictedConversionProb = 0,
      scoringMode = 'hybrid_ml',
      notes = ''
    } = req.body;

    if (!productId || !buyerId || !action) {
      return errorResponse(res, 'productId, buyerId, and action are required', 422);
    }

    if (!MATCH_ACTIONS.includes(action)) {
      return errorResponse(res, `Invalid action. Allowed: ${MATCH_ACTIONS.join(', ')}`, 422);
    }

    const product = await Product.findById(productId);
    if (!product) {
      return errorResponse(res, 'Product not found', 404);
    }

    const buyer = await User.findOne({ _id: buyerId, role: 'buyer' });
    if (!buyer) {
      return errorResponse(res, 'Target buyer not found', 404);
    }

    const userIdStr = req.user._id.toString();
    if (req.user.role === 'farmer' && product.farmerId.toString() !== userIdStr) {
      return errorResponse(res, 'Access denied: Product does not belong to you.', 403);
    }
    if (req.user.role === 'buyer' && buyerId.toString() !== userIdStr) {
      return errorResponse(res, 'Access denied: Cannot record feedback on behalf of another buyer.', 403);
    }

    const log = await BuyerMatchLog.create({
      productId: product._id,
      farmerId: product.farmerId,
      buyerId: buyer._id,
      matchScore: Math.min(100, Math.max(0, Number(matchScore) || 0)),
      predictedConversionProb: Number(predictedConversionProb) || 0,
      scoringMode,
      action,
      actionByRole: req.user.role,
      notes
    });

    return successResponse(res, log, 'Match feedback recorded', 201);
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Retrain Scikit-learn matching model using live Order & MatchLog interactions
 * @route   POST /api/matching/admin/retrain
 * @access  Private (Admin only)
 */
exports.retrainMatchingModel = async (req, res, next) => {
  try {
    const orders = await Order.find({
      status: { $in: ['ACCEPTED', 'CONFIRMED', 'COMPLETED', 'REJECTED', 'CANCELLED'] }
    })
      .populate('productId')
      .populate('buyerId')
      .lean();

    const interactions = [];
    for (const o of orders) {
      if (!o.productId || !o.buyerId) continue;
      const prefDoc = await BuyerPreference.findOne({ buyerId: o.buyerId._id }).lean();
      const productDto = matchingService.normalizeProductToQuintals(o.productId);
      const buyerDto = matchingService.buildBuyerCandidateDto(
        o.buyerId,
        prefDoc,
        { state: o.productId.state, district: o.productId.district, village: o.productId.village },
        null
      );
      const label = ['ACCEPTED', 'CONFIRMED', 'COMPLETED'].includes(o.status) ? 1 : 0;
      interactions.push({ product: productDto, buyer: buyerDto, label });
    }

    const result = await matchingService.callAiService('/api/v1/model/retrain', {
      interactions
    });

    return successResponse(
      res,
      {
        realOrdersUsed: interactions.length,
        aiServiceResponse: result
      },
      'AI buyer matching model retrained successfully'
    );
  } catch (error) {
    if (error.message && error.message.includes('fetch')) {
      return errorResponse(res, 'Python AI FastAPI service is currently unreachable for retraining.', 503);
    }
    next(error);
  }
};
