import api from './api';

export const matchingService = {
  getHealth: async () => {
    const response = await api.get('/matching/health');
    return response.data;
  },

  getMyPreferences: async () => {
    const response = await api.get('/matching/preferences');
    return response.data;
  },

  updateMyPreferences: async (prefsData) => {
    const response = await api.put('/matching/preferences', prefsData);
    return response.data;
  },

  getMatchedBuyersForProduct: async (productId, topK = 10) => {
    const response = await api.get(`/matching/buyers/for-product/${productId}`, {
      params: { topK }
    });
    return response.data;
  },

  getMatchedProductsForBuyer: async (topK = 8) => {
    const response = await api.get('/matching/products/for-buyer', {
      params: { topK }
    });
    return response.data;
  },

  recordFeedback: async (feedbackData) => {
    const response = await api.post('/matching/feedback', feedbackData);
    return response.data;
  },

  retrainModel: async () => {
    const response = await api.post('/matching/admin/retrain');
    return response.data;
  }
};

export default matchingService;
