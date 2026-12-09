import api from './api';

export const logisticsService = {
  // Transporter Fleet Profile
  getMyTransporterProfile: async () => {
    const response = await api.get('/transporters/profile');
    return response.data;
  },

  updateTransporterProfile: async (profileData) => {
    const response = await api.post('/transporters/profile', profileData);
    return response.data;
  },

  toggleAvailability: async (isAvailable) => {
    const response = await api.patch('/transporters/availability', { isAvailable });
    return response.data;
  },

  getTransporterById: async (userId) => {
    const response = await api.get(`/transporters/${userId}`);
    return response.data;
  },

  listTransporters: async (params = {}) => {
    const response = await api.get('/transporters', { params });
    return response.data;
  },

  // Transport Requests
  createTransportRequest: async (requestData) => {
    const response = await api.post('/transport/requests', requestData);
    return response.data;
  },

  getTransportRequests: async (params = {}) => {
    const response = await api.get('/transport/requests', { params });
    return response.data;
  },

  getTransportRequestById: async (id) => {
    const response = await api.get(`/transport/requests/${id}`);
    return response.data;
  },

  getMatchingTransporters: async (requestId) => {
    const response = await api.get(`/transport/requests/${requestId}/matching-transporters`);
    return response.data;
  },

  cancelTransportRequest: async (requestId, reason = '') => {
    const response = await api.patch(`/transport/requests/${requestId}/cancel`, { reason });
    return response.data;
  },

  // Quotations
  submitQuotation: async (requestId, quotationData) => {
    const response = await api.post(`/transport/requests/${requestId}/quotations`, quotationData);
    return response.data;
  },

  getQuotationsForRequest: async (requestId) => {
    const response = await api.get(`/transport/requests/${requestId}/quotations`);
    return response.data;
  },

  acceptQuotation: async (quotationId) => {
    const response = await api.patch(`/transport/quotations/${quotationId}/accept`);
    return response.data;
  },

  rejectQuotation: async (quotationId) => {
    const response = await api.patch(`/transport/quotations/${quotationId}/reject`);
    return response.data;
  },

  withdrawQuotation: async (quotationId) => {
    const response = await api.patch(`/transport/quotations/${quotationId}/withdraw`);
    return response.data;
  },

  // Deliveries
  getDeliveries: async (params = {}) => {
    const response = await api.get('/deliveries', { params });
    return response.data;
  },

  getDeliveryById: async (id) => {
    const response = await api.get(`/deliveries/${id}`);
    return response.data;
  },

  updateDeliveryStatus: async (id, statusData) => {
    const response = await api.patch(`/deliveries/${id}/status`, statusData);
    return response.data;
  },

  getDeliveryTimeline: async (id) => {
    const response = await api.get(`/deliveries/${id}/timeline`);
    return response.data;
  },

  // Routing
  estimateRoute: async (params) => {
    const response = await api.get('/transport/routes/estimate', { params });
    return response.data;
  }
};

export default logisticsService;
