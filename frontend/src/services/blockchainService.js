import api from './api';

export const blockchainService = {
  // Check health and connectivity of local/testnet blockchain
  async getHealth() {
    const response = await api.get('/blockchain/health');
    return response.data;
  },

  // Verify cryptographic integrity of an order's audit trail against on-chain commitments
  async verifyOrder(orderId) {
    const response = await api.get(`/blockchain/orders/${orderId}/verify`);
    return response.data;
  },

  // Get full audit event trail for an order
  async getOrderAuditTrail(orderId) {
    const response = await api.get(`/blockchain/orders/${orderId}/audit`);
    return response.data;
  }
};
