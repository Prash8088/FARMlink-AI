import api from './api';

export const pricePredictionService = {
  getHealth: async () => {
    const res = await api.get('/price-prediction/health');
    return res.data;
  },

  getMarkets: async ({ crop, district } = {}) => {
    const res = await api.get('/price-prediction/markets', {
      params: {
        ...(crop ? { crop } : {}),
        ...(district ? { district } : {})
      }
    });
    return res.data;
  },

  getHistory: async ({ crop, market, district, startDate, endDate, limit = 104 }) => {
    const res = await api.get('/price-prediction/history', {
      params: {
        crop,
        ...(market ? { market } : {}),
        ...(district ? { district } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
        limit
      }
    });
    return res.data;
  },

  predictPrice: async ({ crop, market, district, horizonDays = 7 }) => {
    const res = await api.post('/price-prediction/predict', {
      crop,
      ...(market ? { market } : {}),
      ...(district ? { district } : {}),
      horizonDays
    });
    return res.data;
  },

  compareMarkets: async ({ crop, district, horizonDays = 7, limit = 25 }) => {
    const res = await api.get('/price-prediction/compare-markets', {
      params: {
        crop,
        ...(district ? { district } : {}),
        horizonDays,
        limit
      }
    });
    return res.data;
  },

  getMetrics: async () => {
    const res = await api.get('/price-prediction/metrics');
    return res.data;
  },

  retrainModels: async () => {
    const res = await api.post('/price-prediction/admin/retrain');
    return res.data;
  }
};

export default pricePredictionService;
