const { ethers } = require('ethers');
const path = require('path');
const fs = require('fs');

class BlockchainService {
  constructor() {
    this.abi = null;
    this.deployment = null;
    this.provider = null;
    this.wallet = null;
    this.contract = null;
    this.initialized = false;
    this._loadConfig();
  }

  _loadConfig() {
    try {
      // 1. Load Contract ABI
      const abiPath = path.join(__dirname, '..', 'config', 'FarmLinkOrderRegistryABI.json');
      if (fs.existsSync(abiPath)) {
        this.abi = JSON.parse(fs.readFileSync(abiPath, 'utf8'));
      }

      // 2. Load Deployment info if present
      const deploymentPath = path.join(__dirname, '..', 'config', 'blockchainDeployment.json');
      if (fs.existsSync(deploymentPath)) {
        this.deployment = JSON.parse(fs.readFileSync(deploymentPath, 'utf8'));
      }
    } catch (err) {
      console.warn('[Blockchain] Notice: Could not read local config files:', err.message);
    }

    this.enabled = String(process.env.BLOCKCHAIN_ENABLED || 'true').toLowerCase() !== 'false';
    this.rpcUrl = process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:8545';
    this.networkName =
      process.env.BLOCKCHAIN_NETWORK || (this.deployment ? this.deployment.network : 'hardhat');
    this.chainId =
      parseInt(process.env.BLOCKCHAIN_CHAIN_ID, 10) ||
      (this.deployment && this.deployment.chainId ? Number(this.deployment.chainId) : 31337);

    // Only allow Hardhat local dev fallback key outside production
    const localDevFallbackKey =
      process.env.NODE_ENV !== 'production' && ['hardhat', 'localhost'].includes(this.networkName)
        ? '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
        : '';
    this.privateKey = (process.env.BLOCKCHAIN_PRIVATE_KEY || localDevFallbackKey).trim();
    this.contractAddress =
      process.env.BLOCKCHAIN_CONTRACT_ADDRESS ||
      (this.deployment ? this.deployment.contractAddress : '0x5FbDB2315678afecb367f032d93F642f64180aa3');
  }

  _getContract() {
    if (!this.enabled) {
      return null;
    }
    if (!this.provider) {
      const network = ethers.Network.from({
        name: this.networkName || 'hardhat',
        chainId: this.chainId
      });
      this.provider = new ethers.JsonRpcProvider(this.rpcUrl, network, { staticNetwork: network });
    }
    if (!this.wallet && this.privateKey) {
      this.wallet = new ethers.Wallet(this.privateKey, this.provider);
    }
    if (!this.contract && this.abi && this.contractAddress) {
      const runner = this.wallet || this.provider;
      this.contract = new ethers.Contract(this.contractAddress, this.abi, runner);
    }
    return this.contract;
  }

  /**
   * Health-check: Checks if the blockchain node and smart contract are reachable.
   * @returns {Promise<{ available: boolean, blockNumber?: number, network?: string, error?: string }>}
   */
  async isAvailable() {
    if (!this.enabled) {
      return {
        available: false,
        enabled: false,
        network: this.networkName,
        chainId: this.chainId,
        error: 'Blockchain integration is disabled via configuration.'
      };
    }

    try {
      const network = ethers.Network.from({
        name: this.networkName || 'hardhat',
        chainId: this.chainId
      });
      const provider = new ethers.JsonRpcProvider(this.rpcUrl, network, { staticNetwork: network });

      // Fast probe to check if port is reachable
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('RPC request timed out')), 2000)
      );

      const blockNumber = await Promise.race([provider.getBlockNumber(), timeoutPromise]);
      const code = await Promise.race([provider.getCode(this.contractAddress), timeoutPromise]);
      const contractDeployed = code && code !== '0x';

      return {
        available: true,
        enabled: true,
        writerConfigured: Boolean(this.privateKey),
        blockNumber,
        network: this.networkName,
        chainId: this.chainId,
        contractAddress: this.contractAddress,
        contractDeployed
      };
    } catch (err) {
      return {
        available: false,
        error: err.message || 'Blockchain RPC unreachable'
      };
    }
  }

  /**
   * Submits an immutable order event commitment to the smart contract.
   * @param {Object} params
   * @param {string} params.orderId
   * @param {number} params.sequence
   * @param {string} params.eventType
   * @param {string} params.eventHash (0x-prefixed 32-byte hex)
   * @param {string} params.previousEventHash (0x-prefixed 32-byte hex)
   * @returns {Promise<{ success: boolean, transactionHash: string, blockNumber: number, network: string }>}
   */
  async recordEventOnChain({ orderId, sequence, eventType, eventHash, previousEventHash }) {
    if (!this.enabled) {
      throw new Error('Blockchain recording is disabled in configuration');
    }
    if (!this.privateKey) {
      throw new Error('BLOCKCHAIN_PRIVATE_KEY is not configured for on-chain writes');
    }
    const contract = this._getContract();
    if (!contract) {
      throw new Error('Smart contract instance or ABI not initialized');
    }

    const tx = await contract.recordOrderEvent(
      orderId,
      sequence,
      eventType,
      eventHash,
      previousEventHash
    );

    const receipt = await tx.wait(1);

    return {
      success: true,
      transactionHash: tx.hash,
      blockNumber: receipt.blockNumber,
      network: this.networkName
    };
  }

  /**
   * Retrieves all on-chain events recorded for an order.
   * @param {string} orderId
   * @returns {Promise<Array<{ sequence: number, eventType: string, eventHash: string, previousEventHash: string, timestamp: number }>>}
   */
  async getAllEvents(orderId) {
    const contract = this._getContract();
    if (!contract) throw new Error('Smart contract not initialized');

    const rawEvents = await contract.getAllEvents(orderId);
    return rawEvents.map((ev) => ({
      sequence: Number(ev.sequence),
      eventType: ev.eventType,
      eventHash: ev.eventHash,
      previousEventHash: ev.previousEventHash,
      timestamp: Number(ev.timestamp)
    }));
  }

  /**
   * Retrieves an on-chain event by sequence.
   * @param {string} orderId
   * @param {number} sequence
   */
  async getOrderEventBySequence(orderId, sequence) {
    const contract = this._getContract();
    if (!contract) throw new Error('Smart contract not initialized');

    const ev = await contract.getOrderEventBySequence(orderId, sequence);
    return {
      sequence: Number(ev.sequence),
      eventType: ev.eventType,
      eventHash: ev.eventHash,
      previousEventHash: ev.previousEventHash,
      timestamp: Number(ev.timestamp)
    };
  }

  /**
   * Verifies if a given hash matches on-chain commitment at a sequence.
   */
  async verifyEventHash(orderId, sequence, expectedHash) {
    const contract = this._getContract();
    if (!contract) throw new Error('Smart contract not initialized');

    return await contract.verifyEventHash(orderId, sequence, expectedHash);
  }
}

module.exports = new BlockchainService();
