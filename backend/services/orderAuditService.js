const { ethers } = require('ethers');
const { OrderAudit } = require('../models/OrderAudit');
const blockchainService = require('./blockchainService');
const { canonicalize, computeKeccak256, sanitizeAuditData } = require('../utils/canonicalHash');

class OrderAuditService {
  /**
   * Records a tamper-evident order lifecycle event in MongoDB and commits its cryptographic hash to the blockchain.
   *
   * Outbox / Resilient Pattern:
   * - Saves MongoDB audit record first.
   * - Attempts immediate on-chain submission.
   * - If blockchain RPC is temporarily offline, the audit record remains PENDING with error logged,
   *   and the main order business operation succeeds without interruption.
   *
   * @param {Object} params
   * @param {Object} params.order Complete Mongoose Order document
   * @param {string} params.eventType Standard event type enum
   * @param {Object} params.eventData Specific contextual details for this event
   * @param {string} [params.actorRole] Role of the user initiating the action
   * @param {string} [params.actorId] ID of the user initiating the action
   * @returns {Promise<Object>} The created OrderAudit document
   */
  async recordOrderEvent({ order, eventType, eventData = {}, actorRole = '', actorId = '' }) {
    if (!order || !order._id) {
      throw new Error('Valid order document is required to record audit event');
    }

    const orderIdStr = order._id.toString();

    // 1. Determine next sequence number and previous event hash
    const latestAudit = await OrderAudit.findOne({ orderId: order._id }).sort({ sequence: -1 });

    const sequence = latestAudit ? latestAudit.sequence + 1 : 1;
    const previousEventHash = latestAudit ? latestAudit.eventHash : ethers.ZeroHash;

    // 2. Build clean, sanitized, and deterministic payload
    const sanitizedContext = sanitizeAuditData(eventData);

    const rawPayload = {
      orderId: orderIdStr,
      orderNumber: order.orderNumber,
      eventType,
      sequence,
      previousEventHash,
      timestamp: new Date().toISOString(),
      orderState: {
        status: order.status,
        negotiationStatus: order.negotiationStatus,
        requestedQuantity: order.requestedQuantity,
        agreedQuantity: order.agreedQuantity || null,
        agreedPrice: order.agreedPrice || null,
        totalAmount: order.totalAmount || null,
        unit: order.unit
      },
      actor: {
        role: actorRole || 'system',
        id: actorId ? actorId.toString() : null
      },
      details: sanitizedContext
    };

    // 3. Compute deterministic RFC 8785 canonical string & Keccak-256 hash
    const canonicalPayload = canonicalize(rawPayload);
    const eventHash = computeKeccak256(canonicalPayload);

    // 4. Create MongoDB audit record
    const auditRecord = await OrderAudit.create({
      orderId: order._id,
      orderNumber: order.orderNumber,
      sequence,
      eventType,
      eventPayload: rawPayload,
      canonicalPayload,
      eventHash,
      previousEventHash,
      transactionStatus: 'PENDING'
    });

    // 5. Attempt immediate blockchain submission (non-blocking for caller)
    try {
      const txResult = await blockchainService.recordEventOnChain({
        orderId: orderIdStr,
        sequence,
        eventType,
        eventHash,
        previousEventHash
      });

      if (txResult && txResult.success) {
        auditRecord.transactionStatus = 'CONFIRMED';
        auditRecord.transactionHash = txResult.transactionHash;
        auditRecord.blockNumber = txResult.blockNumber;
        auditRecord.blockchainNetwork = txResult.network;
        auditRecord.recordedOnChainAt = new Date();
        await auditRecord.save();
      }
    } catch (chainErr) {
      // Blockchain RPC is temporarily unavailable or reverted:
      // Keep MongoDB audit record in PENDING state with lastError recorded
      console.warn(
        `[Blockchain Audit] Notice: On-chain event commitment for Order ${order.orderNumber} (Seq ${sequence}) queued as PENDING:`,
        chainErr.message
      );
      auditRecord.lastError = chainErr.message;
      auditRecord.retryCount = (auditRecord.retryCount || 0) + 1;
      await auditRecord.save();
    }

    return auditRecord;
  }

  /**
   * Retries committing pending audit events to the blockchain.
   */
  async retryPendingAudits(limit = 10) {
    const pending = await OrderAudit.find({
      transactionStatus: 'PENDING',
      retryCount: { $lt: 8 }
    })
      .sort({ orderId: 1, sequence: 1 })
      .limit(limit);

    const results = [];

    for (const record of pending) {
      try {
        const txResult = await blockchainService.recordEventOnChain({
          orderId: record.orderId.toString(),
          sequence: record.sequence,
          eventType: record.eventType,
          eventHash: record.eventHash,
          previousEventHash: record.previousEventHash
        });

        if (txResult && txResult.success) {
          record.transactionStatus = 'CONFIRMED';
          record.transactionHash = txResult.transactionHash;
          record.blockNumber = txResult.blockNumber;
          record.blockchainNetwork = txResult.network;
          record.recordedOnChainAt = new Date();
          record.lastError = null;
          await record.save();
          results.push({ id: record._id, status: 'CONFIRMED', txHash: txResult.transactionHash });
        }
      } catch (err) {
        record.retryCount += 1;
        record.lastError = err.message;
        await record.save();
        results.push({ id: record._id, status: 'PENDING', error: err.message });
      }
    }

    return results;
  }

  /**
   * Verifies the cryptographic integrity of an order's entire audit trail against MongoDB & on-chain commitments.
   *
   * Checks:
   * 1. Deterministic canonical hash recalculation (detects database row tampering)
   * 2. Sequence continuity & previousEventHash chain integrity (detects reordered or deleted entries)
   * 3. On-chain comparison with smart contract state (detects discrepancy against blockchain commitment)
   *
   * @param {string} orderId MongoDB Order ID
   * @returns {Promise<Object>} Verification analysis report
   */
  async verifyOrderIntegrity(orderId) {
    const audits = await OrderAudit.find({ orderId }).sort({ sequence: 1 }).lean();

    if (!audits || audits.length === 0) {
      return {
        success: true,
        orderId,
        verificationStatus: 'PENDING',
        totalEvents: 0,
        verifiedEvents: 0,
        tamperedEvents: [],
        missingEvents: [],
        uncommittedEvents: [],
        message: 'No audit records have been generated for this order yet.'
      };
    }

    const tamperedEvents = [];
    const missingEvents = [];
    const uncommittedEvents = [];
    let expectedSequence = 1;
    let expectedPreviousHash = ethers.ZeroHash;

    // Phase A: Local Cryptographic Integrity Verification
    for (const audit of audits) {
      // 1. Check sequence continuity
      if (audit.sequence !== expectedSequence) {
        tamperedEvents.push({
          sequence: audit.sequence,
          expectedSequence,
          reason: `Sequence gap detected: expected ${expectedSequence}, found ${audit.sequence}`,
          eventType: audit.eventType
        });
      }

      // 2. Check previous hash chain link
      if (audit.previousEventHash !== expectedPreviousHash) {
        tamperedEvents.push({
          sequence: audit.sequence,
          reason: 'Cryptographic hash chain broken: previousEventHash does not match preceding eventHash',
          recordedPreviousHash: audit.previousEventHash,
          expectedPreviousHash,
          eventType: audit.eventType
        });
      }

      // 3. Recalculate event hash from canonical payload
      try {
        const recomputedHash = computeKeccak256(audit.canonicalPayload);
        if (recomputedHash.toLowerCase() !== audit.eventHash.toLowerCase()) {
          tamperedEvents.push({
            sequence: audit.sequence,
            reason: 'Payload hash mismatch: canonical payload re-computation does not match stored eventHash (Record Tampered in Database!)',
            storedHash: audit.eventHash,
            recomputedHash,
            eventType: audit.eventType
          });
        }
      } catch (e) {
        tamperedEvents.push({
          sequence: audit.sequence,
          reason: `Payload canonicalization failed: ${e.message}`,
          eventType: audit.eventType
        });
      }

      expectedPreviousHash = audit.eventHash;
      expectedSequence++;
    }

    // Phase B: Blockchain On-Chain Verification
    const health = await blockchainService.isAvailable();
    if (!health.available) {
      return {
        success: true,
        orderId,
        verificationStatus: 'VERIFICATION_UNAVAILABLE',
        totalEvents: audits.length,
        verifiedEvents: 0,
        tamperedEvents,
        missingEvents,
        uncommittedEvents: audits.map((a) => ({ sequence: a.sequence, eventType: a.eventType })),
        blockchainError: health.error,
        message: `Local integrity verified, but blockchain network is currently unreachable (${health.error}). Tamper verification against on-chain commitments is paused.`
      };
    }

    let onChainEvents = [];
    try {
      onChainEvents = await blockchainService.getAllEvents(orderId.toString());
    } catch (e) {
      return {
        success: true,
        orderId,
        verificationStatus: 'VERIFICATION_UNAVAILABLE',
        totalEvents: audits.length,
        verifiedEvents: 0,
        tamperedEvents,
        missingEvents,
        blockchainError: e.message,
        message: `Failed to query smart contract: ${e.message}`
      };
    }

    // Map on-chain events by sequence
    const onChainBySeq = new Map();
    for (const ev of onChainEvents) {
      onChainBySeq.set(ev.sequence, ev);
    }

    let verifiedCount = 0;

    for (const audit of audits) {
      const onChain = onChainBySeq.get(audit.sequence);
      if (!onChain) {
        uncommittedEvents.push({
          sequence: audit.sequence,
          eventType: audit.eventType,
          reason: 'Event recorded in database but not yet committed on-chain'
        });
        continue;
      }

      // Compare on-chain hash with database hash
      if (onChain.eventHash.toLowerCase() !== audit.eventHash.toLowerCase()) {
        tamperedEvents.push({
          sequence: audit.sequence,
          reason: 'On-chain commitment discrepancy: Database eventHash does not match immutable smart contract record!',
          databaseHash: audit.eventHash,
          onChainHash: onChain.eventHash,
          eventType: audit.eventType
        });
      } else {
        verifiedCount++;
      }
    }

    // Check if blockchain has events that are missing in MongoDB
    for (const onChain of onChainEvents) {
      const foundInDb = audits.some((a) => a.sequence === onChain.sequence);
      if (!foundInDb) {
        missingEvents.push({
          sequence: onChain.sequence,
          eventType: onChain.eventType,
          onChainHash: onChain.eventHash,
          reason: 'Event exists on blockchain but has been deleted or missing from MongoDB database!'
        });
      }
    }

    // Determine final status
    let verificationStatus = 'VERIFIED';
    let message = 'Order audit history successfully verified against on-chain cryptographic commitments.';

    if (tamperedEvents.length > 0) {
      verificationStatus = 'TAMPERED';
      message = 'TAMPERING DETECTED! Database records or hash chains do not match immutable blockchain commitments.';
    } else if (missingEvents.length > 0) {
      verificationStatus = 'INCOMPLETE';
      message = 'Incomplete audit history: Records exist on-chain that are missing from the database.';
    } else if (uncommittedEvents.length > 0) {
      verificationStatus = 'PENDING';
      message = 'Some audit records are pending on-chain confirmation.';
    }

    return {
      success: true,
      orderId,
      verificationStatus,
      totalEvents: audits.length,
      verifiedEvents: verifiedCount,
      tamperedEvents,
      missingEvents,
      uncommittedEvents,
      blockchainNetwork: health.network,
      contractAddress: health.contractAddress,
      blockNumber: health.blockNumber,
      message
    };
  }
}

module.exports = new OrderAuditService();
