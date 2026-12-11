import api from './api';

export const profitIntelligenceService = {
  getHealth: async () => {
    const res = await api.get('/profit-intelligence/health');
    return res.data;
  },

  getContext: async () => {
    const res = await api.get('/profit-intelligence/context');
    return res.data;
  },

  calculateProfit: async (payload) => {
    const res = await api.post('/profit-intelligence/calculate', payload);
    return res.data;
  },

  compareMarkets: async (payload) => {
    const res = await api.post('/profit-intelligence/compare-markets', payload);
    return res.data;
  },

  compareTransporters: async (payload) => {
    const res = await api.post('/profit-intelligence/compare-transporters', payload);
    return res.data;
  },

  optimize: async (payload) => {
    const res = await api.post('/profit-intelligence/optimize', payload);
    return res.data;
  },

  getHistory: async (params = {}) => {
    const res = await api.get('/profit-intelligence/history', { params });
    return res.data;
  },

  getHistoryById: async (id) => {
    const res = await api.get(`/profit-intelligence/history/${id}`);
    return res.data;
  },

  deleteHistory: async (id) => {
    const res = await api.delete(`/profit-intelligence/history/${id}`);
    return res.data;
  }
};

export default profitIntelligenceService;
