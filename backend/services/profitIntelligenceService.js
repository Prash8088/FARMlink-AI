/**
 * FARMlink AI V7.0 – Smart Logistics Optimization & Farmer Profit Intelligence Service
 * Combines V4 logistics (TransporterProfile, TransportRequest, TransportQuotation, routingService)
 * and V6 crop price forecasting (pricePredictionService) with strict financial integrity.
 */

const { TransporterProfile } = require('../models/TransporterProfile');
const { TransportRequest } = require('../models/TransportRequest');
const { TransportQuotation } = require('../models/TransportQuotation');
const { Order } = require('../models/Order');
const { Product } = require('../models/Product');
const pricePredictionService = require('./pricePredictionService');
const { estimateStrictRoute } = require('./routingService');

const VALID_UNITS = ['kg', 'quintal', 'ton'];
const UNIT_TO_QUINTAL_FACTOR = {
  kg: 0.01,
  quintal: 1,
  ton: 10
};

const RELIABILITY_RANK = { High: 3, Moderate: 2, Low: 1 };
const DEFAULT_RATE_PER_KM_PER_QUINTAL = 0.35; // Aligned with V4 transportRequestController baseline
const DEFAULT_MIN_TRIP_CHARGE = 1200;

class ProfitIntelligenceError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Strictly validate and convert supported crop quantity to standardized quintals (100 kg).
 */
function normalizeQuantityToQuintals(quantity, unit = 'quintal') {
  const cleanUnit = String(unit || 'quintal').trim().toLowerCase();
  if (!VALID_UNITS.includes(cleanUnit)) {
    throw new ProfitIntelligenceError(
      `Unsupported quantity unit '${unit}'. Supported units: kg, quintal, ton.`,
      422
    );
  }

  const numQty = Number(quantity);
  if (quantity === null || quantity === undefined || quantity === '' || !Number.isFinite(numQty)) {
    throw new ProfitIntelligenceError('Crop quantity must be a valid finite number.', 422);
  }
  if (numQty <= 0) {
    throw new ProfitIntelligenceError('Crop quantity must be strictly greater than zero.', 422);
  }

  const normalizedQuintals = Number((numQty * UNIT_TO_QUINTAL_FACTOR[cleanUnit]).toFixed(4));
  if (normalizedQuintals <= 0) {
    throw new ProfitIntelligenceError('Normalized quantity in quintals must exceed zero.', 422);
  }

  return {
    quantity: numQty,
    unit: cleanUnit,
    quantityInQuintals: normalizedQuintals
  };
}

/**
 * Validate and normalize crop price into INR per quintal.
 */
function normalizePriceToPerQuintal(price, priceUnit = 'quintal') {
  const cleanUnit = String(priceUnit || 'quintal').trim().toLowerCase();
  if (!VALID_UNITS.includes(cleanUnit)) {
    throw new ProfitIntelligenceError(
      `Unsupported price unit '${priceUnit}'. Supported units: kg, quintal, ton.`,
      422
    );
  }

  const numPrice = Number(price);
  if (price === null || price === undefined || price === '' || !Number.isFinite(numPrice)) {
    throw new ProfitIntelligenceError('Selling price must be a valid finite number.', 422);
  }
  if (numPrice <= 0) {
    throw new ProfitIntelligenceError('Selling price must be strictly greater than zero.', 422);
  }

  // If price is per kg -> * 100 for quintal; if per ton -> / 10 for quintal
  const perQuintal =
    cleanUnit === 'kg'
      ? Number((numPrice * 100).toFixed(2))
      : cleanUnit === 'ton'
        ? Number((numPrice / 10).toFixed(2))
        : Number(numPrice.toFixed(2));

  return {
    rawPrice: numPrice,
    priceUnit: cleanUnit,
    pricePerQuintal: perQuintal
  };
}

/**
 * Parse non-negative optional expenses (loading, other). Rejects negative inputs.
 */
function parseOptionalExpense(val, label) {
  if (val === undefined || val === null || val === '') {
    return { provided: false, amount: 0 };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    throw new ProfitIntelligenceError(`${label} must be a non-negative number.`, 422);
  }
  return { provided: true, amount: Number(num.toFixed(2)) };
}

/**
 * Core Financial Calculation (Feature 1 – Farmer Profit Calculator)
 * Never treats missing (null/undefined) transport cost as zero.
 */
function calculateProfit(input = {}) {
  const {
    crop = '',
    quantity,
    quantityUnit = 'quintal',
    pickupLocation = {},
    selectedMarket = '',
    sellingPrice,
    priceUnit = 'quintal',
    priceSource = 'USER_CONFIRMED',
    priceUnitConfirmed = true,
    transportCost,
    transportCostSource = 'MANUAL_INPUT',
    loadingCost,
    otherExpenses
  } = input;

  if (!crop || !String(crop).trim()) {
    throw new ProfitIntelligenceError('Crop name is required.', 422);
  }

  if (priceUnitConfirmed === false) {
    throw new ProfitIntelligenceError(
      'Price unit alignment must be explicitly confirmed before calculating profit estimates.',
      422
    );
  }

  const qtyNorm = normalizeQuantityToQuintals(quantity, quantityUnit);
  const priceNorm = normalizePriceToPerQuintal(sellingPrice, priceUnit);

  const loadingParsed = parseOptionalExpense(loadingCost, 'Loading/unloading expense');
  const otherParsed = parseOptionalExpense(otherExpenses, 'Other recorded expenses');

  const transportProvided =
    transportCost !== undefined && transportCost !== null && transportCost !== '';
  let parsedTransport = null;
  if (transportProvided) {
    const tNum = Number(transportCost);
    if (!Number.isFinite(tNum) || tNum < 0) {
      throw new ProfitIntelligenceError('Transportation expense cannot be negative.', 422);
    }
    parsedTransport = Number(tNum.toFixed(2));
  }

  const grossRevenue = Number((qtyNorm.quantityInQuintals * priceNorm.pricePerQuintal).toFixed(2));
  const recordedNonTransportExpenses = Number((loadingParsed.amount + otherParsed.amount).toFixed(2));
  const totalExpenses = transportProvided
    ? Number((parsedTransport + recordedNonTransportExpenses).toFixed(2))
    : null;

  const estimatedNetProfit = transportProvided
    ? Number((grossRevenue - totalExpenses).toFixed(2))
    : null;

  const preTransportMargin = Number((grossRevenue - recordedNonTransportExpenses).toFixed(2));

  // Prevent division by zero
  const profitPerQuintal =
    transportProvided && qtyNorm.quantityInQuintals > 0
      ? Number((estimatedNetProfit / qtyNorm.quantityInQuintals).toFixed(2))
      : null;

  const expenseBreakdown = {
    transportationExpense: parsedTransport,
    transportCostMissing: !transportProvided,
    transportCostSource: transportProvided ? transportCostSource : 'MISSING',
    loadingExpense: loadingParsed.amount,
    loadingProvided: loadingParsed.provided,
    otherExpenses: otherParsed.amount,
    otherProvided: otherParsed.provided,
    recordedNonTransportExpenses,
    totalExpenses,
    sharesPct:
      transportProvided && totalExpenses > 0
        ? {
            transportation: Number(((parsedTransport / totalExpenses) * 100).toFixed(1)),
            loading: Number(((loadingParsed.amount / totalExpenses) * 100).toFixed(1)),
            other: Number(((otherParsed.amount / totalExpenses) * 100).toFixed(1))
          }
        : null
  };

  const warnings = [
    'Results are planning estimates only and depend on final realized mandi prices and actual freight/mandi expenses.'
  ];
  if (!transportProvided) {
    warnings.unshift(
      'Transportation cost was not provided and is NOT assumed to be ₹0. Net profit cannot be finalized until a valid freight quote or estimate is entered.'
    );
  }
  if (priceSource === 'ML_PREDICTED') {
    warnings.push('Revenue uses an advisory ML price forecast rather than a locked contract price.');
  }

  return {
    crop: String(crop).trim(),
    pickupLocation,
    selectedMarket: selectedMarket ? String(selectedMarket).trim() : '',
    quantityInput: qtyNorm.quantity,
    quantityUnit: qtyNorm.unit,
    normalizedQuantityQuintals: qtyNorm.quantityInQuintals,
    sellingPricePerQuintal: priceNorm.pricePerQuintal,
    inputPriceRaw: priceNorm.rawPrice,
    inputPriceUnit: priceNorm.priceUnit,
    priceSource,
    priceUnitConfirmed: Boolean(priceUnitConfirmed),
    grossRevenue,
    preTransportMargin,
    totalExpenses,
    estimatedNetProfit,
    profitPerQuintal,
    netMarginPct:
      transportProvided && grossRevenue > 0
        ? Number(((estimatedNetProfit / grossRevenue) * 100).toFixed(2))
        : null,
    hasCompleteExpenses: transportProvided,
    expenseBreakdown,
    warnings
  };
}

/**
 * Estimate benchmark freight expense using V4 baseline rate (₹0.35 / quintal / km, min ₹1200)
 * when a verified road distance is available and no actual binding quotation exists yet.
 */
function calculateV4BaselineFreight(distanceKm, quantityQuintals, ratePerKmPerQuintal = DEFAULT_RATE_PER_KM_PER_QUINTAL) {
  if (!Number.isFinite(distanceKm) || distanceKm < 0 || !Number.isFinite(quantityQuintals) || quantityQuintals <= 0) {
    return null;
  }
  return Math.round(Math.max(distanceKm * ratePerKmPerQuintal * quantityQuintals, DEFAULT_MIN_TRIP_CHARGE));
}

/**
 * Helper: Load actual V4 quotations mapped by destination district (case-insensitive) for an order/request
 */
async function loadActualOrderQuotationsMap(farmerId, orderId, requestId) {
  const quoteMap = new Map();
  if (!orderId && !requestId) return { quoteMap, linkedRequest: null };

  const reqQuery = requestId
    ? { _id: requestId }
    : { orderId, status: { $nin: ['CANCELLED'] } };

  const linkedRequest = await TransportRequest.findOne(reqQuery).lean();
  if (!linkedRequest) return { quoteMap, linkedRequest: null };

  // Ensure requester/farmer owns order if orderId resolved
  if (orderId) {
    const order = await Order.findById(orderId).select('farmerId buyerId').lean();
    if (order && order.farmerId?.toString() !== farmerId?.toString()) {
      throw new ProfitIntelligenceError('Access denied: You can only optimize logistics for your own orders.', 403);
    }
  }

  const quotes = await TransportQuotation.find({
    requestId: linkedRequest._id,
    status: { $in: ['PENDING', 'ACCEPTED'] }
  })
    .populate('transporterId', 'fullName phone email')
    .populate('transporterProfileId')
    .sort({ totalPrice: 1 })
    .lean();

  const destDistKey = (linkedRequest.deliveryLocation?.district || '').trim().toLowerCase();
  if (destDistKey && quotes.length > 0) {
    quoteMap.set(destDistKey, quotes);
  }
  return { quoteMap, linkedRequest };
}

/**
 * Core Comparison (Feature 2 – Intelligent Market Comparison)
 */
async function compareMarketsForProfit({
  farmerId = null,
  crop,
  quantity,
  quantityUnit = 'quintal',
  pickupLocation = {},
  horizonDays = 7,
  loadingCost = 0,
  otherExpenses = 0,
  customRatePerKmPerQuintal = DEFAULT_RATE_PER_KM_PER_QUINTAL,
  allowV4FreightEstimate = true,
  manualMarketCandidates = null,
  orderId = null,
  requestId = null,
  limit = 20
}) {
  if (!crop || !String(crop).trim()) {
    throw new ProfitIntelligenceError('Crop name is required for market comparison.', 422);
  }

  const qtyNorm = normalizeQuantityToQuintals(quantity, quantityUnit);
  const loadingParsed = parseOptionalExpense(loadingCost, 'Loading/unloading expense');
  const otherParsed = parseOptionalExpense(otherExpenses, 'Other expenses');
  const rateNum = Number(customRatePerKmPerQuintal);
  if (!Number.isFinite(rateNum) || rateNum <= 0) {
    throw new ProfitIntelligenceError('Freight estimation rate per km per quintal must be positive.', 422);
  }

  const { quoteMap, linkedRequest } = await loadActualOrderQuotationsMap(farmerId, orderId, requestId);

  let aiForecastAvailable = false;
  let aiStatusNote = '';
  let rawMarkets = [];
  let priceUnit = 'INR/quintal (AGMARKNET convention)';
  let priceUnitConfirmedInDatasetSchema = false;

  if (Array.isArray(manualMarketCandidates) && manualMarketCandidates.length > 0) {
    rawMarkets = manualMarketCandidates.map((m) => ({
      crop: String(crop).trim(),
      district: m.district || m.market || '',
      market: m.market,
      lastObservedPrice: m.historicalPrice ?? m.sellingPrice ?? null,
      lastObservationDate: m.lastObservationDate || null,
      predictedPrice: m.predictedPrice ?? m.sellingPrice ?? null,
      lowerEstimate: m.lowerEstimate ?? null,
      upperEstimate: m.upperEstimate ?? null,
      meanTargetGapDays: m.meanTargetGapDays ?? 8.7,
      reliabilityCategory: m.reliabilityCategory || (m.predictedPrice != null ? 'Moderate' : 'Low'),
      dataFreshnessWarning: m.dataFreshnessWarning || 'User/backend-supplied market price candidate.',
      supportsPrediction: m.supportsPrediction !== undefined ? Boolean(m.supportsPrediction) : m.predictedPrice != null,
      manualTransportCost: m.transportCost !== undefined ? m.transportCost : undefined,
      priceType: m.priceType || (m.predictedPrice != null ? 'ML_PREDICTED' : 'USER_SUPPLIED')
    }));
    aiStatusNote = 'Evaluated using explicitly supplied market candidates.';
  } else {
    try {
      const cmp = await pricePredictionService.compareMarkets({
        crop: String(crop).trim(),
        horizonDays: Number(horizonDays),
        limit
      });
      aiForecastAvailable = true;
      rawMarkets = cmp.markets || [];
      priceUnit = cmp.priceUnit || priceUnit;
      priceUnitConfirmedInDatasetSchema = Boolean(cmp.priceUnitConfirmedInDatasetSchema);
      aiStatusNote = 'Connected to V6 ML Crop Price Prediction Engine.';
    } catch (err) {
      aiForecastAvailable = false;
      aiStatusNote = `V6 Price Prediction service unavailable (${err.message}).`;
    }
  }

  if (rawMarkets.length === 0) {
    return {
      success: false,
      insufficientData: true,
      crop: String(crop).trim(),
      quantityInput: qtyNorm.quantity,
      quantityUnit: qtyNorm.unit,
      normalizedQuantityQuintals: qtyNorm.quantityInQuintals,
      aiForecastAvailable,
      message: `${aiStatusNote} No eligible market price records or candidate markets are available to compare.`,
      comparableMarkets: [],
      excludedMarkets: [],
      recommendedMarket: null
    };
  }

  const originLoc = {
    state: pickupLocation?.state || 'Karnataka',
    district: pickupLocation?.district || '',
    village: pickupLocation?.village || '',
    coordinates: pickupLocation?.coordinates
  };

  const comparableMarkets = [];
  const excludedMarkets = [];

  for (const mkt of rawMarkets) {
    // 1. Validate forecast/price eligibility (never guess missing forecast)
    const effectivePrice = mkt.supportsPrediction && Number(mkt.predictedPrice) > 0
      ? Number(mkt.predictedPrice)
      : null;

    if (effectivePrice === null) {
      excludedMarkets.push({
        market: mkt.market,
        district: mkt.district,
        lastObservedPrice: mkt.lastObservedPrice,
        lastObservationDate: mkt.lastObservationDate,
        exclusionReason: 'Missing or unsupported price prediction for selected horizon.'
      });
      continue;
    }

    // 2. Route distance & transport cost resolution (NO fabricated distances, NO silent ₹0 transport!)
    const destLoc = {
      state: 'Karnataka',
      district: mkt.district,
      market: mkt.market
    };
    const route = await estimateStrictRoute({ origin: originLoc, destination: destLoc, allowOsrm: false });

    const distKey = String(mkt.district || '').trim().toLowerCase();
    const matchingQuotes = quoteMap.get(distKey) || [];
    const lowestQuote = matchingQuotes.length > 0 ? matchingQuotes[0] : null;

    let transportCost = null;
    let transportCostType = 'UNAVAILABLE';
    let transportDetail = 'No route distance or transporter quotation available.';

    if (mkt.manualTransportCost !== undefined && mkt.manualTransportCost !== null && mkt.manualTransportCost !== '') {
      const mCost = Number(mkt.manualTransportCost);
      if (!Number.isFinite(mCost) || mCost < 0) {
        excludedMarkets.push({
          market: mkt.market,
          district: mkt.district,
          exclusionReason: 'Invalid non-numeric or negative supplied transport cost.'
        });
        continue;
      }
      transportCost = Number(mCost.toFixed(2));
      transportCostType = 'USER_SUPPLIED';
      transportDetail = 'Explicitly supplied freight cost.';
    } else if (lowestQuote) {
      transportCost = Number(lowestQuote.totalPrice);
      transportCostType = 'ACTUAL_TRANSPORTER_QUOTATION';
      transportDetail = `Actual V4 Quote ${lowestQuote.quotationNumber} (${lowestQuote.vehicleDetails?.vehicleType})`;
    } else if (route.available && allowV4FreightEstimate) {
      transportCost = calculateV4BaselineFreight(route.distanceKm, qtyNorm.quantityInQuintals, rateNum);
      transportCostType = 'ESTIMATED_V4_FREIGHT_MODEL';
      transportDetail = `Estimated at ₹${rateNum}/qtl/km (min ₹${DEFAULT_MIN_TRIP_CHARGE}) over ${route.distanceKm} km`;
    }

    if (transportCost === null) {
      excludedMarkets.push({
        market: mkt.market,
        district: mkt.district,
        predictedPrice: effectivePrice,
        lastObservedPrice: mkt.lastObservedPrice,
        lastObservationDate: mkt.lastObservationDate,
        reliabilityCategory: mkt.reliabilityCategory || 'Low',
        exclusionReason:
          route.unavailableReason ||
          'Route distance and freight quotation are both unavailable; missing transport cost is not treated as ₹0.'
      });
      continue;
    }

    const profitCalc = calculateProfit({
      crop,
      quantity: qtyNorm.quantity,
      quantityUnit: qtyNorm.unit,
      pickupLocation: originLoc,
      selectedMarket: mkt.market,
      sellingPrice: effectivePrice,
      priceUnit: 'quintal',
      priceSource: mkt.priceType || 'ML_PREDICTED',
      priceUnitConfirmed: true,
      transportCost,
      transportCostSource: transportCostType,
      loadingCost: loadingParsed.amount,
      otherExpenses: otherParsed.amount
    });

    const historicalGrossRevenue =
      Number(mkt.lastObservedPrice) > 0
        ? Number((qtyNorm.quantityInQuintals * Number(mkt.lastObservedPrice)).toFixed(2))
        : null;
    const historicalNetProfit =
      historicalGrossRevenue !== null
        ? Number((historicalGrossRevenue - profitCalc.totalExpenses).toFixed(2))
        : null;

    comparableMarkets.push({
      crop: String(crop).trim(),
      market: mkt.market,
      district: mkt.district,
      lastObservedPrice: mkt.lastObservedPrice,
      lastObservationDate: mkt.lastObservationDate,
      predictedPrice: effectivePrice,
      lowerEstimate: mkt.lowerEstimate,
      upperEstimate: mkt.upperEstimate,
      horizonDays: Number(horizonDays),
      meanTargetGapDays: mkt.meanTargetGapDays,
      reliabilityCategory: mkt.reliabilityCategory || 'Moderate',
      dataFreshnessWarning: mkt.dataFreshnessWarning,
      distanceKm: route.available ? route.distanceKm : null,
      durationText: route.available ? route.durationText : null,
      routeSource: route.available ? route.source : null,
      routeAvailable: Boolean(route.available),
      transportCost,
      transportCostType,
      transportDetail,
      loadingExpense: loadingParsed.amount,
      otherExpenses: otherParsed.amount,
      totalExpenses: profitCalc.totalExpenses,
      historicalGrossRevenue,
      historicalNetProfit,
      predictedGrossRevenue: profitCalc.grossRevenue,
      estimatedNetProfit: profitCalc.estimatedNetProfit,
      profitPerQuintal: profitCalc.profitPerQuintal
    });
  }

  // Sort strictly by Estimated Net Profit DESC (deterministic tie-break: higher reliability, shorter distance, market name)
  comparableMarkets.sort((a, b) => {
    if (b.estimatedNetProfit !== a.estimatedNetProfit) {
      return b.estimatedNetProfit - a.estimatedNetProfit;
    }
    const relDiff = (RELIABILITY_RANK[b.reliabilityCategory] || 0) - (RELIABILITY_RANK[a.reliabilityCategory] || 0);
    if (relDiff !== 0) return relDiff;
    const distA = a.distanceKm ?? Number.MAX_SAFE_INTEGER;
    const distB = b.distanceKm ?? Number.MAX_SAFE_INTEGER;
    if (distA !== distB) return distA - distB;
    return a.market.localeCompare(b.market);
  });

  // Assign ranks & check whether highest net-profit market differs from highest raw price market!
  comparableMarkets.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  const highestRawPriceMarket = [...comparableMarkets].sort((a, b) => b.predictedPrice - a.predictedPrice)[0] || null;
  const recommendedMarket = comparableMarkets[0] || null;
  const hasTie =
    comparableMarkets.length > 1 &&
    comparableMarkets[0].estimatedNetProfit === comparableMarkets[1].estimatedNetProfit;

  let recommendationExplanation = 'Insufficient eligible markets with complete forecast and transport cost data.';
  if (recommendedMarket) {
    recommendationExplanation =
      `${recommendedMarket.market} (${recommendedMarket.district}) ranks #1 with an estimated net profit of ₹${recommendedMarket.estimatedNetProfit.toLocaleString('en-IN')} ` +
      `(₹${recommendedMarket.profitPerQuintal}/qtl) after ₹${recommendedMarket.transportCost.toLocaleString('en-IN')} freight` +
      (recommendedMarket.distanceKm ? ` (${recommendedMarket.distanceKm} km)` : '') +
      ` and ₹${(loadingParsed.amount + otherParsed.amount).toLocaleString('en-IN')} recorded handling/other costs.`;
    if (highestRawPriceMarket && highestRawPriceMarket.market !== recommendedMarket.market) {
      recommendationExplanation += ` Note: ${highestRawPriceMarket.market} has a higher raw predicted selling price (₹${highestRawPriceMarket.predictedPrice}/qtl), but higher freight reduces its net profit.`;
    }
    if (hasTie) {
      recommendationExplanation += ` Note: Top options produced equal net profit and were tie-broken by reliability and shorter route distance.`;
    }
  }

  return {
    success: true,
    insufficientData: comparableMarkets.length === 0,
    crop: String(crop).trim(),
    quantityInput: qtyNorm.quantity,
    quantityUnit: qtyNorm.unit,
    normalizedQuantityQuintals: qtyNorm.quantityInQuintals,
    horizonDays: Number(horizonDays),
    priceUnit,
    priceUnitConfirmedInDatasetSchema,
    aiForecastAvailable,
    aiStatusNote,
    linkedTransportRequestNumber: linkedRequest?.requestNumber || null,
    comparableCount: comparableMarkets.length,
    excludedCount: excludedMarkets.length,
    recommendedMarket,
    highestRawPriceMarket,
    priceVsProfitDiffered: Boolean(
      recommendedMarket && highestRawPriceMarket && recommendedMarket.market !== highestRawPriceMarket.market
    ),
    recommendationExplanation,
    comparableMarkets,
    excludedMarkets
  };
}

/**
 * Core Comparison (Feature 3 – Smart Transporter Selection)
 * Reuses V4 TransportQuotation bids + TransporterProfile directory + routingService.
 */
async function compareTransportersForLogistics({
  farmerId = null,
  quantity,
  quantityUnit = 'quintal',
  origin = {},
  destination = {},
  requiredVehicleType = 'Any',
  specialHandling = 'Standard Bulk Dry',
  requestId = null,
  orderId = null
}) {
  const qtyNorm = normalizeQuantityToQuintals(quantity, quantityUnit);
  const reqQuintals = qtyNorm.quantityInQuintals;

  let pickupLoc = origin;
  let deliveryLoc = destination;
  let actualQuotes = [];
  let linkedRequest = null;

  if (requestId || orderId) {
    const reqQuery = requestId ? { _id: requestId } : { orderId, status: { $nin: ['CANCELLED'] } };
    linkedRequest = await TransportRequest.findOne(reqQuery).populate('orderId', 'farmerId buyerId orderNumber').lean();
    if (linkedRequest) {
      if (
        farmerId &&
        linkedRequest.orderId?.farmerId &&
        linkedRequest.orderId.farmerId.toString() !== farmerId.toString() &&
        linkedRequest.requestedBy?.toString() !== farmerId.toString()
      ) {
        throw new ProfitIntelligenceError('Access denied: You are not authorized to inspect this transport request.', 403);
      }
      pickupLoc = linkedRequest.pickupLocation || pickupLoc;
      deliveryLoc = linkedRequest.deliveryLocation || deliveryLoc;
      actualQuotes = await TransportQuotation.find({
        requestId: linkedRequest._id
      })
        .populate('transporterId', 'fullName phone email state district')
        .populate('transporterProfileId')
        .lean();
    }
  }

  // Strict route estimate for origin -> destination (uses OSRM/verified coords; unavailable if unresolved)
  const route = await estimateStrictRoute({ origin: pickupLoc, destination: deliveryLoc, allowOsrm: true });

  const eligibleOptions = [];
  const ineligibleOptions = [];

  // 1. Evaluate Actual V4 Quotations when available
  if (actualQuotes.length > 0) {
    for (const q of actualQuotes) {
      const capQ = Number(q.vehicleDetails?.capacityInQuintals || q.transporterProfileId?.capacityInQuintals || 0);
      const isAvail = q.transporterProfileId ? Boolean(q.transporterProfileId.isAvailable) : true;
      const vType = q.vehicleDetails?.vehicleType || q.transporterProfileId?.vehicleType || 'Truck';
      const hasRefrig = Boolean(q.transporterProfileId?.hasRefrigeration || vType === 'Refrigerated Truck');

      const rejectionReasons = [];
      if (!['PENDING', 'ACCEPTED'].includes(q.status)) {
        rejectionReasons.push(`Quotation status is ${q.status}`);
      }
      if (!isAvail) {
        rejectionReasons.push('Transporter is currently marked unavailable');
      }
      if (capQ < reqQuintals) {
        rejectionReasons.push(`Capacity (${capQ} qtl) is below shipment weight (${reqQuintals} qtl)`);
      }
      if (requiredVehicleType && requiredVehicleType !== 'Any' && vType !== requiredVehicleType) {
        rejectionReasons.push(`Vehicle type '${vType}' does not match required '${requiredVehicleType}'`);
      }
      if (specialHandling === 'Refrigeration Required' && !hasRefrig) {
        rejectionReasons.push('Consignment requires refrigeration');
      }

      const option = {
        sourceType: 'ACTUAL_QUOTATION',
        quotationId: q._id.toString(),
        quotationNumber: q.quotationNumber,
        quoteStatus: q.status,
        transporterId: q.transporterId?._id?.toString() || q.transporterId?.toString(),
        transporterName: q.transporterProfileId?.companyOrIndividualName || q.transporterId?.fullName || 'Carrier',
        vehicleType: vType,
        vehicleNumber: q.vehicleDetails?.vehicleNumber || '',
        capacityInQuintals: capQ,
        isAvailable: isAvail,
        pickupLocation: pickupLoc,
        deliveryLocation: deliveryLoc,
        estimatedDistanceKm: q.estimatedDistance || (route.available ? route.distanceKm : null),
        estimatedDeliveryTime: q.estimatedDeliveryTime || (route.available ? route.durationText : null),
        quotedPrice: Number(q.quotedPrice),
        additionalCharges: Number(q.additionalCharges || 0),
        totalCost: Number(q.totalPrice),
        costIsBindingQuote: true,
        eligible: rejectionReasons.length === 0,
        ineligibleReasons: rejectionReasons
      };

      if (option.eligible) eligibleOptions.push(option);
      else ineligibleOptions.push(option);
    }
  }

  // 2. Evaluate Registered TransporterProfile Fleet Directory (excluding transporters already represented by an active quote)
  const quotedTransporterIds = new Set(eligibleOptions.concat(ineligibleOptions).map((o) => o.transporterId));
  const fleetProfiles = await TransporterProfile.find({})
    .populate('userId', 'fullName phone email state district')
    .lean();

  const originStateLow = String(pickupLoc?.state || '').trim().toLowerCase();
  const originDistLow = String(pickupLoc?.district || '').trim().toLowerCase();
  const destStateLow = String(deliveryLoc?.state || '').trim().toLowerCase();
  const destDistLow = String(deliveryLoc?.district || '').trim().toLowerCase();

  for (const tp of fleetProfiles) {
    const tid = tp.userId?._id?.toString() || tp.userId?.toString();
    if (quotedTransporterIds.has(tid)) continue;

    const capQ = Number(tp.capacityInQuintals || 0);
    const servesPickup =
      !originStateLow ||
      (tp.serviceAreas || []).some(
        (sa) =>
          String(sa.state || '').toLowerCase() === originStateLow ||
          (sa.districts || []).some((d) => String(d).toLowerCase() === originDistLow)
      );
    const servesDelivery =
      !destStateLow ||
      (tp.serviceAreas || []).some(
        (sa) =>
          String(sa.state || '').toLowerCase() === destStateLow ||
          (sa.districts || []).some((d) => String(d).toLowerCase() === destDistLow)
      );

    const rejectionReasons = [];
    if (!tp.isAvailable) {
      rejectionReasons.push('Transporter fleet is currently OFFLINE / unavailable');
    }
    if (capQ < reqQuintals) {
      rejectionReasons.push(`Vehicle capacity (${capQ} qtl) cannot carry required ${reqQuintals} qtl`);
    }
    if (requiredVehicleType && requiredVehicleType !== 'Any' && tp.vehicleType !== requiredVehicleType) {
      rejectionReasons.push(`Vehicle type '${tp.vehicleType}' does not match required '${requiredVehicleType}'`);
    }
    if (specialHandling === 'Refrigeration Required' && !tp.hasRefrigeration) {
      rejectionReasons.push('Refrigerated vehicle required');
    }
    if (!route.available) {
      rejectionReasons.push(route.unavailableReason || 'Route distance unavailable');
    }

    const estCost = route.available ? calculateV4BaselineFreight(route.distanceKm, reqQuintals) : null;
    if (estCost === null && rejectionReasons.length === 0) {
      rejectionReasons.push('No valid transport cost estimate or quotation available');
    }

    const option = {
      sourceType: 'FLEET_ESTIMATE',
      quotationId: null,
      quotationNumber: null,
      quoteStatus: 'FLEET_DIRECTORY_ESTIMATE',
      transporterId: tid,
      transporterProfileId: tp._id.toString(),
      transporterName: tp.companyOrIndividualName || tp.userId?.fullName || 'Carrier',
      vehicleType: tp.vehicleType,
      vehicleNumber: tp.vehicleNumber,
      capacityInQuintals: capQ,
      isAvailable: Boolean(tp.isAvailable),
      servesOrigin: servesPickup,
      servesDestination: servesDelivery,
      servesCorridor: servesPickup || servesDelivery,
      pickupLocation: pickupLoc,
      deliveryLocation: deliveryLoc,
      estimatedDistanceKm: route.available ? route.distanceKm : null,
      estimatedDeliveryTime: route.available ? route.durationText : null,
      quotedPrice: estCost,
      additionalCharges: 0,
      totalCost: estCost,
      costIsBindingQuote: false,
      eligible: rejectionReasons.length === 0,
      ineligibleReasons: rejectionReasons
    };

    if (option.eligible) eligibleOptions.push(option);
    else ineligibleOptions.push(option);
  }

  // Deterministic ranking of eligible transporters:
  // 1) Actual V4 quotations before fleet estimates (if cost is comparable/valid)
  // 2) Lowest valid transport cost
  // 3) Shortest supported route distance
  // 4) Serves corridor preference
  // 5) Closest right-sized capacity utilization (avoid wasting huge trucks unnecessarily if equal cost)
  eligibleOptions.sort((a, b) => {
    if (a.costIsBindingQuote !== b.costIsBindingQuote) {
      return a.costIsBindingQuote ? -1 : 1;
    }
    if (a.totalCost !== b.totalCost) {
      return (a.totalCost ?? Number.MAX_SAFE_INTEGER) - (b.totalCost ?? Number.MAX_SAFE_INTEGER);
    }
    const distA = a.estimatedDistanceKm ?? Number.MAX_SAFE_INTEGER;
    const distB = b.estimatedDistanceKm ?? Number.MAX_SAFE_INTEGER;
    if (distA !== distB) return distA - distB;
    if (Boolean(a.servesCorridor) !== Boolean(b.servesCorridor)) {
      return a.servesCorridor ? -1 : 1;
    }
    return a.capacityInQuintals - b.capacityInQuintals;
  });

  eligibleOptions.forEach((opt, i) => {
    opt.rank = i + 1;
  });

  const recommendedTransporter = eligibleOptions[0] || null;
  let selectionExplanation = 'No eligible transporter satisfies capacity, availability, and route requirements.';
  if (recommendedTransporter) {
    selectionExplanation =
      `${recommendedTransporter.transporterName} (${recommendedTransporter.vehicleType}, ${recommendedTransporter.capacityInQuintals} qtl capacity) ` +
      `is recommended because it handles the ${reqQuintals} qtl shipment cleanly, is available, ` +
      `and offers the lowest valid ${recommendedTransporter.costIsBindingQuote ? 'binding quotation' : 'estimated freight'} ` +
      `at ₹${recommendedTransporter.totalCost.toLocaleString('en-IN')}` +
      (recommendedTransporter.estimatedDistanceKm ? ` over ${recommendedTransporter.estimatedDistanceKm} km.` : '.');
  }

  return {
    success: true,
    requiredQuantityQuintals: reqQuintals,
    linkedTransportRequestId: linkedRequest?._id?.toString() || null,
    route,
    eligibleCount: eligibleOptions.length,
    ineligibleCount: ineligibleOptions.length,
    recommendedTransporter,
    selectionExplanation,
    eligibleOptions,
    ineligibleOptions
  };
}

/**
 * Core Engine (Feature 4 – Logistics Optimization Engine)
 * Evaluates Market × Eligible Transporter combinations by Estimated Net Profit.
 */
async function optimizeLogisticsAndProfit({
  farmerId = null,
  crop,
  quantity,
  quantityUnit = 'quintal',
  pickupLocation = {},
  horizonDays = 7,
  requiredVehicleType = 'Any',
  specialHandling = 'Standard Bulk Dry',
  loadingCost = 0,
  otherExpenses = 0,
  customRatePerKmPerQuintal = DEFAULT_RATE_PER_KM_PER_QUINTAL,
  manualMarketCandidates = null,
  orderId = null,
  requestId = null,
  maxMarketsToEvaluate = 10
}) {
  if (!crop || !String(crop).trim()) {
    throw new ProfitIntelligenceError('Crop name is required for logistics optimization.', 422);
  }

  const qtyNorm = normalizeQuantityToQuintals(quantity, quantityUnit);
  const loadingParsed = parseOptionalExpense(loadingCost, 'Loading/unloading expense');
  const otherParsed = parseOptionalExpense(otherExpenses, 'Other recorded expenses');

  const marketComp = await compareMarketsForProfit({
    farmerId,
    crop,
    quantity: qtyNorm.quantity,
    quantityUnit: qtyNorm.unit,
    pickupLocation,
    horizonDays,
    loadingCost: loadingParsed.amount,
    otherExpenses: otherParsed.amount,
    customRatePerKmPerQuintal,
    allowV4FreightEstimate: true,
    manualMarketCandidates,
    orderId,
    requestId,
    limit: maxMarketsToEvaluate
  });

  if (marketComp.insufficientData || marketComp.comparableMarkets.length === 0) {
    return {
      success: false,
      insufficientData: true,
      crop: String(crop).trim(),
      normalizedQuantityQuintals: qtyNorm.quantityInQuintals,
      aiForecastAvailable: marketComp.aiForecastAvailable,
      message: marketComp.message || 'No eligible markets with both valid prices and route/transport data.',
      bestOption: null,
      rankedCombinations: [],
      excludedMarkets: marketComp.excludedMarkets || []
    };
  }

  // Evaluate each top comparable market against transporter options cleanly
  const topMarkets = marketComp.comparableMarkets.slice(0, maxMarketsToEvaluate);
  const { quoteMap } = await loadActualOrderQuotationsMap(farmerId, orderId, requestId);

  const fleetProfiles = await TransporterProfile.find({
    isAvailable: true,
    capacityInQuintals: { $gte: qtyNorm.quantityInQuintals },
    ...(requiredVehicleType && requiredVehicleType !== 'Any' ? { vehicleType: requiredVehicleType } : {}),
    ...(specialHandling === 'Refrigeration Required' ? { hasRefrigeration: true } : {})
  })
    .populate('userId', 'fullName phone')
    .lean();

  const combinations = [];
  const originLoc = {
    state: pickupLocation?.state || 'Karnataka',
    district: pickupLocation?.district || '',
    village: pickupLocation?.village || '',
    coordinates: pickupLocation?.coordinates
  };

  for (const mkt of topMarkets) {
    const destDistKey = String(mkt.district || '').trim().toLowerCase();
    const actualQuotesForMkt = (quoteMap.get(destDistKey) || []).filter((q) => {
      const cap = Number(q.vehicleDetails?.capacityInQuintals || q.transporterProfileId?.capacityInQuintals || 0);
      const isAvail = q.transporterProfileId ? Boolean(q.transporterProfileId.isAvailable) : true;
      const vType = q.vehicleDetails?.vehicleType || 'Truck';
      return (
        cap >= qtyNorm.quantityInQuintals &&
        isAvail &&
        (requiredVehicleType === 'Any' || vType === requiredVehicleType)
      );
    });

    const candidateTransports = [];

    for (const q of actualQuotesForMkt) {
      candidateTransports.push({
        sourceType: 'ACTUAL_QUOTATION',
        costIsBindingQuote: true,
        quotationId: q._id.toString(),
        quotationNumber: q.quotationNumber,
        transporterId: q.transporterId?._id?.toString() || q.transporterId?.toString(),
        transporterName: q.transporterProfileId?.companyOrIndividualName || q.transporterId?.fullName || 'Carrier',
        vehicleType: q.vehicleDetails?.vehicleType || 'Truck',
        vehicleNumber: q.vehicleDetails?.vehicleNumber || '',
        capacityInQuintals: Number(q.vehicleDetails?.capacityInQuintals || 0),
        transportCost: Number(q.totalPrice),
        distanceKm: q.estimatedDistance || mkt.distanceKm,
        durationText: q.estimatedDeliveryTime || mkt.durationText
      });
    }

    // Include best matching fleet carrier estimate if route is available
    for (const tp of fleetProfiles.slice(0, 5)) {
      const tid = tp.userId?._id?.toString() || tp.userId?.toString();
      if (actualQuotesForMkt.some((q) => (q.transporterId?._id?.toString() || q.transporterId?.toString()) === tid)) {
        continue;
      }
      if (!mkt.routeAvailable || mkt.transportCost === null) continue;
      candidateTransports.push({
        sourceType: 'FLEET_ESTIMATE',
        costIsBindingQuote: false,
        quotationId: null,
        quotationNumber: null,
        transporterId: tid,
        transporterName: tp.companyOrIndividualName || tp.userId?.fullName || 'Registered Carrier',
        vehicleType: tp.vehicleType,
        vehicleNumber: tp.vehicleNumber,
        capacityInQuintals: Number(tp.capacityInQuintals),
        transportCost: mkt.transportCost,
        distanceKm: mkt.distanceKm,
        durationText: mkt.durationText
      });
    }

    // If no registered carrier matched capacity in DB yet, still allow explicit market route benchmark when transportCost is explicitly provided/estimated cleanly
    if (candidateTransports.length === 0 && mkt.transportCost !== null) {
      candidateTransports.push({
        sourceType: mkt.transportCostType,
        costIsBindingQuote: false,
        quotationId: null,
        quotationNumber: null,
        transporterId: null,
        transporterName: 'No matched fleet carrier — Regional V4 Route Benchmark',
        vehicleType: requiredVehicleType !== 'Any' ? requiredVehicleType : 'Standard Bulk Carrier',
        vehicleNumber: 'Benchmark Rate',
        capacityInQuintals: qtyNorm.quantityInQuintals,
        transportCost: mkt.transportCost,
        distanceKm: mkt.distanceKm,
        durationText: mkt.durationText
      });
    }

    for (const tr of candidateTransports) {
      const calc = calculateProfit({
        crop,
        quantity: qtyNorm.quantity,
        quantityUnit: qtyNorm.unit,
        pickupLocation: originLoc,
        selectedMarket: mkt.market,
        sellingPrice: mkt.predictedPrice,
        priceUnit: 'quintal',
        priceSource: 'ML_PREDICTED',
        priceUnitConfirmed: true,
        transportCost: tr.transportCost,
        transportCostSource: tr.sourceType,
        loadingCost: loadingParsed.amount,
        otherExpenses: otherParsed.amount
      });

      combinations.push({
        crop: String(crop).trim(),
        market: mkt.market,
        district: mkt.district,
        lastObservedPrice: mkt.lastObservedPrice,
        lastObservationDate: mkt.lastObservationDate,
        predictedPrice: mkt.predictedPrice,
        lowerEstimate: mkt.lowerEstimate,
        upperEstimate: mkt.upperEstimate,
        horizonDays: Number(horizonDays),
        meanTargetGapDays: mkt.meanTargetGapDays,
        reliabilityCategory: mkt.reliabilityCategory,
        dataFreshnessWarning: mkt.dataFreshnessWarning,
        transporterId: tr.transporterId,
        transporterName: tr.transporterName,
        vehicleType: tr.vehicleType,
        vehicleNumber: tr.vehicleNumber,
        capacityInQuintals: tr.capacityInQuintals,
        quotationId: tr.quotationId,
        quotationNumber: tr.quotationNumber,
        transportCostSource: tr.sourceType,
        costIsBindingQuote: tr.costIsBindingQuote,
        distanceKm: tr.distanceKm,
        durationText: tr.durationText,
        grossRevenue: calc.grossRevenue,
        transportExpense: tr.transportCost,
        loadingExpense: loadingParsed.amount,
        otherExpenses: otherParsed.amount,
        totalExpenses: calc.totalExpenses,
        estimatedNetProfit: calc.estimatedNetProfit,
        profitPerQuintal: calc.profitPerQuintal
      });
    }
  }

  if (combinations.length === 0) {
    return {
      success: false,
      insufficientData: true,
      crop: String(crop).trim(),
      normalizedQuantityQuintals: qtyNorm.quantityInQuintals,
      message: 'No valid Market + Transporter combinations satisfied capacity, availability, and route requirements.',
      bestOption: null,
      rankedCombinations: [],
      excludedMarkets: marketComp.excludedMarkets
    };
  }

  // Deterministic net-profit ranking with explicit tie-breakers
  combinations.sort((a, b) => {
    if (b.estimatedNetProfit !== a.estimatedNetProfit) {
      return b.estimatedNetProfit - a.estimatedNetProfit;
    }
    if (a.costIsBindingQuote !== b.costIsBindingQuote) {
      return a.costIsBindingQuote ? -1 : 1;
    }
    const relDiff = (RELIABILITY_RANK[b.reliabilityCategory] || 0) - (RELIABILITY_RANK[a.reliabilityCategory] || 0);
    if (relDiff !== 0) return relDiff;
    const distA = a.distanceKm ?? Number.MAX_SAFE_INTEGER;
    const distB = b.distanceKm ?? Number.MAX_SAFE_INTEGER;
    if (distA !== distB) return distA - distB;
    const mktCmp = a.market.localeCompare(b.market);
    if (mktCmp !== 0) return mktCmp;
    return a.transporterName.localeCompare(b.transporterName);
  });

  combinations.forEach((c, idx) => {
    c.rank = idx + 1;
  });

  const bestOption = combinations[0];
  // Compute full Leaflet route geometry (with OSRM attempt) ONLY for the winning best market!
  const bestRouteInfo = await estimateStrictRoute({
    origin: originLoc,
    destination: { state: 'Karnataka', district: bestOption.district, market: bestOption.market },
    allowOsrm: true
  });

  const equalProfitTie =
    combinations.length > 1 && combinations[0].estimatedNetProfit === combinations[1].estimatedNetProfit;

  const explanation =
    `${bestOption.market} (${bestOption.district}) paired with ${bestOption.transporterName} (${bestOption.vehicleType}) ` +
    `delivers the highest estimated net profit of ₹${bestOption.estimatedNetProfit.toLocaleString('en-IN')} ` +
    `(₹${bestOption.profitPerQuintal}/qtl): ₹${bestOption.grossRevenue.toLocaleString('en-IN')} projected revenue minus ` +
    `₹${bestOption.transportExpense.toLocaleString('en-IN')} freight` +
    `${bestOption.loadingExpense + bestOption.otherExpenses > 0 ? ` and ₹${(bestOption.loadingExpense + bestOption.otherExpenses).toLocaleString('en-IN')} loading/other costs` : ''}.` +
    (equalProfitTie
      ? ' Note: Multiple options yielded equal estimated net profit; tie-broken deterministically by binding quote priority, forecast reliability, and shortest route distance.'
      : '');

  const dataLimitations = [
    'Selling prices from V6.1 are historical/ML estimates through 2025-11-03 (full daily dataset through 2026-04-18) and are NOT live mandi feeds.',
    bestOption.costIsBindingQuote
      ? 'Transportation cost reflects an active V4 transporter quotation.'
      : 'Transportation cost uses the V4 baseline regional freight benchmark unless linked to an active V4 TransportRequest quotation.',
    'Unrecorded mandi commission, weighment, packaging, and spoilage losses are not deducted unless entered under Other Expenses.',
    'Profit estimates are advisory decision-support only and are not guaranteed.'
  ];

  return {
    success: true,
    insufficientData: false,
    crop: String(crop).trim(),
    quantityInput: qtyNorm.quantity,
    quantityUnit: qtyNorm.unit,
    normalizedQuantityQuintals: qtyNorm.quantityInQuintals,
    horizonDays: Number(horizonDays),
    aiForecastAvailable: marketComp.aiForecastAvailable,
    aiStatusNote: marketComp.aiStatusNote,
    bestOption,
    bestRouteInfo,
    explanation,
    equalProfitTie,
    dataLimitations,
    totalCombinationsEvaluated: combinations.length,
    rankedCombinations: combinations.slice(0, 15),
    excludedMarkets: marketComp.excludedMarkets
  };
}

module.exports = {
  ProfitIntelligenceError,
  normalizeQuantityToQuintals,
  normalizePriceToPerQuintal,
  calculateProfit,
  calculateV4BaselineFreight,
  compareMarketsForProfit,
  compareTransportersForLogistics,
  optimizeLogisticsAndProfit
};
