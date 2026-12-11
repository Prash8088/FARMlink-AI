const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const AI_SERVICE_API_KEY = (process.env.AI_SERVICE_API_KEY || '').trim();
const DEFAULT_TIMEOUT_MS = Number(process.env.PRICE_PREDICTION_TIMEOUT_MS || 12000);
const RETRAIN_TIMEOUT_MS = Number(process.env.PRICE_RETRAIN_TIMEOUT_MS || 240000);

// Lightweight in-memory TTL cache for static catalog & metrics summaries (invalidated on retrain)
const cacheStore = {
  metrics: { value: null, expiresAt: 0 },
  markets: new Map()
};
const CACHE_TTL_MS = 60 * 1000;

class PricePredictionClientError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function requestFastApi(endpointPath, { method = 'GET', body = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const headers = { Accept: 'application/json' };
  if (AI_SERVICE_API_KEY) {
    headers['x-ai-service-key'] = AI_SERVICE_API_KEY;
  }
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(`${AI_SERVICE_URL}${endpointPath}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    const isTimeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    throw new PricePredictionClientError(
      isTimeout
        ? 'Crop price prediction AI service timed out. Please try again shortly.'
        : 'Crop price prediction AI service is currently unavailable.',
      503
    );
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg || 'Validation error').join('; ')
          : data?.message || 'Price prediction request failed.';
    const safeStatus = response.status >= 400 && response.status < 600 ? response.status : 502;
    throw new PricePredictionClientError(detail, safeStatus);
  }

  return data;
}

function clearCache() {
  cacheStore.metrics = { value: null, expiresAt: 0 };
  cacheStore.markets.clear();
}

async function checkHealth() {
  try {
    const data = await requestFastApi('/api/v1/price-prediction/health', { timeoutMs: 3500 });
    return { available: true, ...data };
  } catch (err) {
    return {
      available: false,
      status: 'unavailable',
      modelLoaded: false,
      message: err.message
    };
  }
}

async function getMarkets({ crop, district } = {}) {
  const key = `${crop || ''}|${district || ''}`;
  const cached = cacheStore.markets.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const params = new URLSearchParams();
  if (crop) params.set('crop', crop);
  if (district) params.set('district', district);
  const qs = params.toString() ? `?${params.toString()}` : '';

  const data = await requestFastApi(`/api/v1/price-prediction/markets${qs}`);
  cacheStore.markets.set(key, { value: data, expiresAt: Date.now() + CACHE_TTL_MS });
  return data;
}

async function getHistory({ crop, market, district, startDate, endDate, limit = 104 }) {
  const params = new URLSearchParams();
  params.set('crop', crop);
  if (market) params.set('market', market);
  if (district) params.set('district', district);
  if (startDate) params.set('startDate', startDate);
  if (endDate) params.set('endDate', endDate);
  if (limit) params.set('limit', String(limit));

  return requestFastApi(`/api/v1/price-prediction/history?${params.toString()}`);
}

async function predictPrice({ crop, market, district, horizonDays = 7 }) {
  return requestFastApi('/api/v1/price-prediction/predict', {
    method: 'POST',
    body: {
      crop,
      market: market || null,
      district: district || null,
      horizonDays: Number(horizonDays)
    }
  });
}

async function compareMarkets({ crop, district, horizonDays = 7, limit = 25 }) {
  const params = new URLSearchParams();
  params.set('crop', crop);
  if (district) params.set('district', district);
  if (horizonDays) params.set('horizonDays', String(horizonDays));
  if (limit) params.set('limit', String(limit));

  return requestFastApi(`/api/v1/price-prediction/compare-markets?${params.toString()}`);
}

async function getMetrics() {
  if (cacheStore.metrics.value && cacheStore.metrics.expiresAt > Date.now()) {
    return cacheStore.metrics.value;
  }
  const data = await requestFastApi('/api/v1/price-prediction/metrics');
  cacheStore.metrics = { value: data, expiresAt: Date.now() + CACHE_TTL_MS };
  return data;
}

async function retrainModels() {
  clearCache();
  return requestFastApi('/api/v1/price-prediction/retrain', {
    method: 'POST',
    body: {},
    timeoutMs: RETRAIN_TIMEOUT_MS
  });
}

module.exports = {
  PricePredictionClientError,
  checkHealth,
  getMarkets,
  getHistory,
  predictPrice,
  compareMarkets,
  getMetrics,
  retrainModels,
  clearCache
};
