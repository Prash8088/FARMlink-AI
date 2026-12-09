const User = require('../models/User');
const { Product, PRODUCT_CATEGORIES } = require('../models/Product');
const { Order } = require('../models/Order');
const { BuyerPreference } = require('../models/BuyerPreference');
const { BuyerMatchLog } = require('../models/BuyerMatchLog');
const { resolveLocationCoordinates, calculateHaversineDistance } = require('./routingService');

const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const AI_SERVICE_API_KEY = (process.env.AI_SERVICE_API_KEY || '').trim();

const CATEGORY_ALIASES = {
  grains: 'Grains & Cereals',
  cereals: 'Grains & Cereals',
  pulses: 'Pulses & Lentils',
  lentils: 'Pulses & Lentils',
  oilseeds: 'Oilseeds',
  vegetables: 'Fresh Vegetables',
  fruits: 'Horticulture & Fruits',
  horticulture: 'Horticulture & Fruits',
  spices: 'Spices & Condiments',
  condiments: 'Spices & Condiments',
  'cash crops': 'Cash Crops'
};

/**
 * Normalize informal category text to canonical PRODUCT_CATEGORIES values
 */
function normalizeCategories(rawList = []) {
  const matched = new Set();
  for (const item of rawList) {
    if (!item || typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (PRODUCT_CATEGORIES.includes(trimmed)) {
      matched.add(trimmed);
      continue;
    }
    const lower = trimmed.toLowerCase();
    for (const [alias, canonical] of Object.entries(CATEGORY_ALIASES)) {
      if (lower.includes(alias)) {
        matched.add(canonical);
      }
    }
  }
  return Array.from(matched);
}

/**
 * Normalize product quantity and unit price to standardized quintals
 */
function normalizeProductToQuintals(product) {
  const qty = Number(product.quantity) || 0;
  const price = Number(product.pricePerUnit) || 0;
  const unit = (product.unit || 'quintal').toLowerCase();

  let quantityQuintals = qty;
  let pricePerUnitQuintal = price;

  if (unit === 'kg') {
    quantityQuintals = Number((qty / 100).toFixed(4));
    pricePerUnitQuintal = Number((price * 100).toFixed(2));
  } else if (unit === 'ton') {
    quantityQuintals = Number((qty * 10).toFixed(4));
    pricePerUnitQuintal = Number((price / 10).toFixed(2));
  }

  return {
    productId: product._id.toString(),
    cropName: product.cropName,
    category: product.category,
    qualityGrade: product.qualityGrade,
    quantityQuintals: Math.max(quantityQuintals, 0.01),
    pricePerUnitQuintal: Math.max(pricePerUnitQuintal, 1),
    state: product.state || '',
    district: product.district || '',
    village: product.village || '',
    harvestDate: product.harvestDate ? new Date(product.harvestDate).toISOString() : null
  };
}

/**
 * Compute fast regional road distance estimate using V4 routing geography
 */
function computeGeoMetrics(originLoc, destLoc) {
  const originCoords = resolveLocationCoordinates(originLoc);
  const destCoords = resolveLocationCoordinates(destLoc);

  const sameDistrict =
    Boolean(originLoc?.district && destLoc?.district) &&
    originLoc.district.trim().toLowerCase() === destLoc.district.trim().toLowerCase();
  const sameState =
    Boolean(originLoc?.state && destLoc?.state) &&
    originLoc.state.trim().toLowerCase() === destLoc.state.trim().toLowerCase();

  let distanceKm = 15;
  if (sameDistrict) {
    distanceKm = 25;
  } else {
    const straightKm = calculateHaversineDistance(
      originCoords.lat,
      originCoords.lng,
      destCoords.lat,
      destCoords.lng
    );
    distanceKm = Math.max(Number((straightKm * 1.28).toFixed(1)), sameState ? 65 : 120);
  }

  return {
    distanceKm,
    sameDistrict,
    sameState,
    distanceSource: 'geodesic_road_estimate'
  };
}

/**
 * Aggregate buyer historical order signals for ML feature vectors
 */
async function getBuyerHistoryMap(buyerIds, targetCategory = null) {
  const orders = await Order.find({ buyerId: { $in: buyerIds } })
    .populate('productId', 'category pricePerUnit')
    .select('buyerId productId status agreedPrice initialOfferPrice createdAt')
    .lean();

  const historyMap = {};
  for (const bId of buyerIds) {
    historyMap[bId.toString()] = {
      totalOrders: 0,
      completedOrders: 0,
      acceptedOrders: 0,
      rejectedOrCancelledOrders: 0,
      categoryOrdersCount: 0,
      priceRatios: [],
      latestDate: null
    };
  }

  for (const order of orders) {
    const key = order.buyerId.toString();
    const entry = historyMap[key];
    if (!entry) continue;

    entry.totalOrders += 1;
    if (order.status === 'COMPLETED') entry.completedOrders += 1;
    if (order.status === 'CONFIRMED' || order.status === 'ACCEPTED') entry.acceptedOrders += 1;
    if (order.status === 'REJECTED' || order.status === 'CANCELLED') entry.rejectedOrCancelledOrders += 1;

    if (targetCategory && order.productId?.category === targetCategory) {
      entry.categoryOrdersCount += 1;
    }

    const basePrice = Number(order.productId?.pricePerUnit);
    const refPrice = Number(order.agreedPrice || order.initialOfferPrice);
    if (basePrice > 0 && refPrice > 0) {
      entry.priceRatios.push(refPrice / basePrice);
    }

    const d = new Date(order.createdAt);
    if (!entry.latestDate || d > entry.latestDate) {
      entry.latestDate = d;
    }
  }

  const now = Date.now();
  const formatted = {};
  for (const [key, entry] of Object.entries(historyMap)) {
    const avgRatio =
      entry.priceRatios.length > 0
        ? entry.priceRatios.reduce((a, b) => a + b, 0) / entry.priceRatios.length
        : 1.0;

    formatted[key] = {
      totalOrders: entry.totalOrders,
      completedOrders: entry.completedOrders,
      acceptedOrders: entry.acceptedOrders,
      rejectedOrCancelledOrders: entry.rejectedOrCancelledOrders,
      categoryOrdersCount: entry.categoryOrdersCount,
      avgAgreedPriceRatio: Number(avgRatio.toFixed(3)),
      lastOrderDaysAgo: entry.latestDate
        ? Math.max(0, Math.round((now - entry.latestDate.getTime()) / (1000 * 60 * 60 * 24)))
        : null
    };
  }

  return formatted;
}

/**
 * Deterministic JS fallback scorer when Python FastAPI is unavailable
 */
function fallbackScoreBuyers(productPayload, candidates, topK = 10) {
  const prodCat = (productPayload.category || '').toLowerCase();
  const cropLower = (productPayload.cropName || '').toLowerCase();

  const matches = candidates.map((buyer) => {
    const prefs = buyer.preferences || {};
    const prefCats = (prefs.preferredCategories || []).map((c) => c.toLowerCase());
    const catMatch = prefCats.length === 0 ? 0.45 : prefCats.includes(prodCat) ? 1.0 : 0.0;

    const prefCrops = (prefs.preferredCrops || []).map((c) => c.toLowerCase());
    let cropSim = catMatch >= 0.99 ? 0.72 : 0.35;
    if (prefCrops.length > 0) {
      cropSim = prefCrops.some((pc) => cropLower.includes(pc) || pc.includes(cropLower)) ? 1.0 : 0.25;
    }

    let priceScore = 0.65;
    if (prefs.maxPricePerQuintal > 0) {
      priceScore =
        productPayload.pricePerUnitQuintal <= prefs.maxPricePerQuintal
          ? 0.95
          : Math.max(0.05, 1 - (productPayload.pricePerUnitQuintal - prefs.maxPricePerQuintal) / (0.35 * prefs.maxPricePerQuintal));
    }

    let qtyScore = 0.72;
    const minQ = prefs.minQuantityQuintals || 0;
    const maxQ = prefs.maxQuantityQuintals || Infinity;
    if (prefs.minQuantityQuintals || prefs.maxQuantityQuintals) {
      qtyScore = productPayload.quantityQuintals >= minQ && productPayload.quantityQuintals <= maxQ ? 1.0 : 0.45;
    }

    const gradeScore =
      !prefs.preferredGrades?.length || prefs.preferredGrades.includes(productPayload.qualityGrade) ? 0.95 : 0.4;

    const scale = Math.max(prefs.maxDistanceKm || 600, 150);
    const locScore = Math.min(1.0, Math.exp(-buyer.geo.distanceKm / scale) + (buyer.geo.sameDistrict ? 0.15 : buyer.geo.sameState ? 0.08 : 0));

    const hist = buyer.history || {};
    const reliability = (Number(hist.completedOrders || 0) + 1.8) / (Number(hist.totalOrders || 0) + 2.6);

    let blended =
      0.27 * catMatch +
      0.14 * cropSim +
      0.21 * priceScore +
      0.15 * qtyScore +
      0.08 * gradeScore +
      0.10 * locScore +
      0.05 * reliability;

    if (prefs.isActivelySourcing === false) blended *= 0.35;

    const matchScore = Math.round(Math.min(99.5, Math.max(0, blended * 100)) * 10) / 10;
    const tier =
      matchScore >= 78 ? 'TOP_MATCH' : matchScore >= 60 ? 'STRONG_FIT' : matchScore >= 42 ? 'MODERATE_FIT' : 'LOW_FIT';

    const reasons = [];
    if (catMatch >= 0.99) reasons.push(`Sources ${productPayload.category}`);
    if (prefs.maxPricePerQuintal && productPayload.pricePerUnitQuintal <= prefs.maxPricePerQuintal) {
      reasons.push(`Price fits buyer ceiling (₹${prefs.maxPricePerQuintal}/qtl)`);
    }
    if (buyer.geo.sameDistrict) reasons.push(`Same district (${buyer.district})`);
    else if (buyer.geo.sameState) reasons.push(`Intra-state corridor (${buyer.state})`);
    if (reasons.length === 0) reasons.push('Compatible regional agro buyer');

    return {
      buyerId: buyer.buyerId,
      businessName: buyer.businessName || buyer.fullName,
      businessType: buyer.businessType || 'Commercial Agro Buyer',
      state: buyer.state,
      district: buyer.district,
      isVerified: buyer.isVerified,
      matchScore,
      confidence: 0.65,
      predictedConversionProb: Number((matchScore / 100).toFixed(4)),
      tier,
      estimatedDistanceKm: buyer.geo.distanceKm,
      compatibilityBreakdown: {
        cropScore: Math.round((0.6 * catMatch + 0.4 * cropSim) * 1000) / 10,
        priceScore: Math.round(priceScore * 1000) / 10,
        quantityScore: Math.round(qtyScore * 1000) / 10,
        qualityScore: Math.round(gradeScore * 1000) / 10,
        locationScore: Math.round(locScore * 1000) / 10,
        reliabilityScore: Math.round(reliability * 1000) / 10
      },
      matchReasons: reasons
    };
  });

  matches.sort((a, b) => b.matchScore - a.matchScore);
  return {
    modelVersion: 'node-heuristic-v5.0',
    scoringMode: 'node_heuristic_fallback',
    totalCandidates: candidates.length,
    matches: matches.slice(0, topK)
  };
}

/**
 * Call Python FastAPI service with graceful fallback
 */
async function callAiService(endpointPath, bodyPayload) {
  const headers = { 'Content-Type': 'application/json' };
  if (AI_SERVICE_API_KEY) {
    headers['X-AI-Service-Key'] = AI_SERVICE_API_KEY;
  }

  const response = await fetch(`${AI_SERVICE_URL}${endpointPath}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(bodyPayload),
    signal: AbortSignal.timeout(4000)
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI service responded with ${response.status}: ${errText}`);
  }

  return await response.json();
}

/**
 * Check FastAPI microservice health
 */
async function checkAiHealth() {
  try {
    const response = await fetch(`${AI_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(2000)
    });
    if (!response.ok) {
      return { available: false, status: response.status };
    }
    const data = await response.json();
    return { available: true, ...data };
  } catch (err) {
    return { available: false, error: err.message };
  }
}

/**
 * Build candidate DTO for a Buyer user + BuyerPreference + Order history
 */
function buildBuyerCandidateDto(userDoc, prefDoc, productLoc, historyEntry) {
  const rawCats = prefDoc?.preferredCategories?.length
    ? prefDoc.preferredCategories
    : normalizeCategories(userDoc.buyerDetails?.requiredCategories || []);

  const geo = productLoc
    ? computeGeoMetrics(productLoc, {
        state: userDoc.state,
        district: userDoc.district,
        address: userDoc.address
      })
    : { distanceKm: 300, sameDistrict: false, sameState: false, distanceSource: 'default' };

  return {
    buyerId: userDoc._id.toString(),
    fullName: userDoc.fullName,
    businessName: userDoc.buyerDetails?.businessName || userDoc.fullName,
    businessType: userDoc.buyerDetails?.businessType || 'Wholesale Buyer',
    state: userDoc.state,
    district: userDoc.district,
    isVerified: Boolean(userDoc.isVerified),
    preferences: {
      preferredCategories: rawCats,
      preferredCrops: prefDoc?.preferredCrops || [],
      preferredGrades: prefDoc?.preferredGrades || [],
      minQuantityQuintals: prefDoc?.minQuantityQuintals ?? null,
      maxQuantityQuintals: prefDoc?.maxQuantityQuintals ?? null,
      maxPricePerQuintal: prefDoc?.maxPricePerQuintal ?? null,
      preferredStates: prefDoc?.preferredStates || [],
      preferredDistricts: prefDoc?.preferredDistricts || [],
      maxDistanceKm: prefDoc?.maxDistanceKm ?? 600,
      isActivelySourcing: prefDoc ? prefDoc.isActivelySourcing : true
    },
    geo,
    history: historyEntry || {
      totalOrders: 0,
      completedOrders: 0,
      acceptedOrders: 0,
      rejectedOrCancelledOrders: 0,
      categoryOrdersCount: 0,
      avgAgreedPriceRatio: 1.0,
      lastOrderDaysAgo: null
    }
  };
}

/**
 * Find and rank matching buyers for a specific farmer Product listing
 */
async function matchBuyersForProduct(product, topK = 10) {
  const buyers = await User.find({ role: 'buyer', isActive: true })
    .select('fullName state district address village isVerified buyerDetails')
    .lean();

  if (!buyers || buyers.length === 0) {
    return {
      modelVersion: 'v5.0-gbrt',
      scoringMode: 'hybrid_ml',
      totalCandidates: 0,
      matches: []
    };
  }

  const buyerIds = buyers.map((b) => b._id);
  const [prefsList, historyMap] = await Promise.all([
    BuyerPreference.find({ buyerId: { $in: buyerIds } }).lean(),
    getBuyerHistoryMap(buyerIds, product.category)
  ]);

  const prefMap = {};
  for (const p of prefsList) {
    prefMap[p.buyerId.toString()] = p;
  }

  const productPayload = normalizeProductToQuintals(product);
  const candidates = buyers.map((buyer) =>
    buildBuyerCandidateDto(
      buyer,
      prefMap[buyer._id.toString()],
      { state: product.state, district: product.district, village: product.village },
      historyMap[buyer._id.toString()]
    )
  );

  let matchResult;
  try {
    matchResult = await callAiService('/api/v1/match/buyers', {
      product: productPayload,
      candidates,
      topK
    });
  } catch (err) {
    console.warn('[MatchingService] FastAPI unavailable, using Node fallback:', err.message);
    matchResult = fallbackScoreBuyers(productPayload, candidates, topK);
  }

  // Enrich with farmer-safe business metadata & recent feedback action
  const feedbackLogs = await BuyerMatchLog.find({
    productId: product._id,
    action: { $in: ['SHORTLISTED', 'INVITED', 'DISMISSED', 'ORDER_CREATED'] }
  }).lean();
  const feedbackByBuyer = {};
  for (const log of feedbackLogs) {
    feedbackByBuyer[log.buyerId.toString()] = log.action;
  }

  const buyerLookup = {};
  for (const b of buyers) {
    buyerLookup[b._id.toString()] = b;
  }

  matchResult.matches = (matchResult.matches || []).map((m) => {
    const bUser = buyerLookup[m.buyerId];
    return {
      ...m,
      businessLocation: bUser?.buyerDetails?.businessLocation || `${m.district}, ${m.state}`,
      requiredCategories: bUser?.buyerDetails?.requiredCategories || [],
      feedbackAction: feedbackByBuyer[m.buyerId] || null
    };
  });

  return matchResult;
}

/**
 * Find and rank matching active produce listings for a specific Buyer
 */
async function matchProductsForBuyer(buyerUser, topK = 10) {
  const [prefDoc, activeProducts, historyMap] = await Promise.all([
    BuyerPreference.findOne({ buyerId: buyerUser._id }).lean(),
    Product.find({ isActive: true, status: 'available', quantity: { $gt: 0 } })
      .populate('farmerId', 'fullName state district village isVerified farmerDetails')
      .lean(),
    getBuyerHistoryMap([buyerUser._id])
  ]);

  if (!activeProducts || activeProducts.length === 0) {
    return {
      modelVersion: 'v5.0-gbrt',
      scoringMode: 'hybrid_ml',
      totalCandidates: 0,
      matches: []
    };
  }

  const buyerDto = buildBuyerCandidateDto(
    buyerUser,
    prefDoc,
    null,
    historyMap[buyerUser._id.toString()]
  );

  const productItems = activeProducts.map((p) => {
    const geo = computeGeoMetrics(
      { state: p.state, district: p.district, village: p.village },
      { state: buyerUser.state, district: buyerUser.district, address: buyerUser.address }
    );
    return {
      product: normalizeProductToQuintals(p),
      farmerName: p.farmerId?.fullName || 'Verified Farmer',
      geo
    };
  });

  let matchResult;
  try {
    matchResult = await callAiService('/api/v1/match/products', {
      buyer: buyerDto,
      products: productItems,
      topK
    });
  } catch (err) {
    console.warn('[MatchingService] FastAPI unavailable for product matching, using fallback:', err.message);
    // Fallback reuse: score each product individually via fallbackScoreBuyers
    const scored = productItems.map((item) => {
      const buyerWithGeo = { ...buyerDto, geo: item.geo };
      const single = fallbackScoreBuyers(item.product, [buyerWithGeo], 1).matches[0];
      return {
        productId: item.product.productId,
        cropName: item.product.cropName,
        category: item.product.category,
        farmerName: item.farmerName,
        state: item.product.state,
        district: item.product.district,
        quantityQuintals: item.product.quantityQuintals,
        pricePerUnitQuintal: item.product.pricePerUnitQuintal,
        qualityGrade: item.product.qualityGrade,
        matchScore: single.matchScore,
        confidence: single.confidence,
        predictedConversionProb: single.predictedConversionProb,
        tier: single.tier,
        estimatedDistanceKm: item.geo.distanceKm,
        compatibilityBreakdown: single.compatibilityBreakdown,
        matchReasons: single.matchReasons
      };
    });
    scored.sort((a, b) => b.matchScore - a.matchScore);
    matchResult = {
      modelVersion: 'node-heuristic-v5.0',
      scoringMode: 'node_heuristic_fallback',
      totalCandidates: productItems.length,
      matches: scored.slice(0, topK)
    };
  }

  const productLookup = {};
  for (const p of activeProducts) {
    productLookup[p._id.toString()] = p;
  }

  matchResult.matches = (matchResult.matches || []).map((m) => {
    const prod = productLookup[m.productId];
    return {
      ...m,
      originalQuantity: prod?.quantity,
      originalUnit: prod?.unit,
      originalPricePerUnit: prod?.pricePerUnit,
      coverImage: prod?.images?.[0] || ''
    };
  });

  return matchResult;
}

module.exports = {
  normalizeCategories,
  normalizeProductToQuintals,
  computeGeoMetrics,
  checkAiHealth,
  callAiService,
  matchBuyersForProduct,
  matchProductsForBuyer,
  getBuyerHistoryMap,
  buildBuyerCandidateDto
};
