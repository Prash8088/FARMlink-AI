/**
 * FARMlink AI - Version 3.5 Automated Test Suite
 * Blockchain-Based Tamper-Evident Order Audit & Verification
 */
const http = require('http');
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const app = require('../server');
const { Product } = require('../models/Product');
const { Order } = require('../models/Order');
const { OrderAudit } = require('../models/OrderAudit');
const { canonicalize, computeKeccak256 } = require('../utils/canonicalHash');
const orderAuditService = require('../services/orderAuditService');
const blockchainService = require('../services/blockchainService');

const TEST_PORT = 5066;
let server;

function makeRequest({ method, path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const dataString = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };

    if (dataString) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(dataString);
    }

    const options = {
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path,
      method,
      headers: reqHeaders
    };

    const req = http.request(options, (res) => {
      let responseBody = '';
      res.on('data', (chunk) => {
        responseBody += chunk;
      });
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(responseBody);
        } catch (e) {
          parsed = responseBody;
        }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          data: parsed
        });
      });
    });

    req.on('error', (err) => reject(err));

    if (dataString) {
      req.write(dataString);
    }
    req.end();
  });
}

async function loginUser(email, password) {
  const res = await makeRequest({
    method: 'POST',
    path: '/api/auth/login',
    body: { email, password }
  });
  const token = res.data?.token || res.data?.data?.token;
  const user = res.data?.user || res.data?.data?.user;
  if (res.status !== 200 || !token) {
    throw new Error(`Login failed for ${email}: ${JSON.stringify(res.data)}`);
  }
  return { token, user };
}

async function runTests() {
  console.log('\n================================================================');
  console.log(' Starting FARMlink AI Version 3.5 Blockchain Audit Test Suite');
  console.log('================================================================\n');

  try {
    await new Promise((resolve) => {
      server = app.listen(TEST_PORT, () => resolve());
    });

    // 1. Authenticate users
    console.log('Test 1: Authenticate Buyer Ananya, Farmer Ramesh, Farmer Kavita, and Admin');
    const buyer = await loginUser('buyer.ananya@farmlink.ai', 'Password123!');
    const farmerA = await loginUser('farmer.ramesh@farmlink.ai', 'Password123!');
    const farmerB = await loginUser('farmer.kavita@farmlink.ai', 'Password123!');
    const admin = await loginUser('admin@farmlink.ai', 'Admin@FarmLink2026!');
    console.log('  ✓ Users authenticated successfully\n');

    // 2. Canonicalization & Deterministic Keccak-256 Hashing Tests
    console.log('Test 2: RFC 8785 Canonicalization & Deterministic Hashing');
    const objA = { z: 1, a: 'test', m: { b: 2, a: 1 } };
    const objB = { a: 'test', m: { a: 1, b: 2 }, z: 1 }; // same content, inverted key order

    const canonA = canonicalize(objA);
    const canonB = canonicalize(objB);
    const hashA = computeKeccak256(canonA);
    const hashB = computeKeccak256(canonB);

    if (canonA !== canonB) {
      throw new Error(`Canonical strings do not match: ${canonA} vs ${canonB}`);
    }
    if (hashA !== hashB) {
      throw new Error(`Hashes do not match for identical canonical data: ${hashA} vs ${hashB}`);
    }
    console.log('  ✓ Canonical string:', canonA);
    console.log('  ✓ Keccak-256 Hash:', hashA);
    console.log('  ✓ Canonicalization guarantees 100% deterministic cryptographic equivalence regardless of key ordering\n');

    // 3. Check Blockchain RPC Health
    console.log('Test 3: Query Blockchain Health (GET /api/blockchain/health)');
    const healthRes = await makeRequest({
      method: 'GET',
      path: '/api/blockchain/health'
    });
    console.log(`  ✓ Health response status: ${healthRes.status}`);
    console.log(`  ✓ Blockchain network info:`, healthRes.data.blockchain);

    // 4. Create an Agricultural Product for the Order
    console.log('\nTest 4: Farmer Ramesh lists produce for blockchain order audit test');
    const productRes = await makeRequest({
      method: 'POST',
      path: '/api/products',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: {
        cropName: 'Certified Organic Basmati Rice Lot #9',
        category: 'Grains & Cereals',
        description: 'Heritage organic paddy from certified NPOP farm.',
        images: ['https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&q=80&w=800'],
        quantity: 100,
        unit: 'quintal',
        pricePerUnit: 5400,
        qualityGrade: 'Grade A (Premium)',
        harvestDate: new Date().toISOString(),
        pickupLocation: 'Paddy Mandi Gate 1',
        state: 'Gujarat',
        district: 'Mehsana',
        village: 'Kadi'
      }
    });
    const testProduct = productRes.data.product || productRes.data.data;
    console.log(`  ✓ Product created with ID: ${testProduct._id}\n`);

    // 5. Buyer creates Purchase Request -> Triggers ORDER_CREATED audit
    console.log('Test 5: Buyer submits purchase request -> triggers ORDER_CREATED audit event');
    const createOrderRes = await makeRequest({
      method: 'POST',
      path: '/api/orders',
      headers: { Authorization: `Bearer ${buyer.token}` },
      body: {
        productId: testProduct._id,
        requestedQuantity: 25,
        initialOfferPrice: 5200,
        buyerMessage: 'Direct delivery to Ahmedabad distribution center.',
        deliveryLocation: {
          address: 'Warehouse Block C, Sarkhej APMC',
          district: 'Ahmedabad',
          state: 'Gujarat',
          pincode: '382210'
        }
      }
    });

    if (createOrderRes.status !== 201) {
      throw new Error(`Order creation failed: ${JSON.stringify(createOrderRes.data)}`);
    }

    const testOrder = createOrderRes.data.order;
    const orderId = testOrder._id;
    console.log(`  ✓ Order created with ID: ${orderId}, orderNumber: ${testOrder.orderNumber}`);

    // Allow background on-chain transaction confirmation
    await new Promise((r) => setTimeout(r, 600));

    // Verify first audit record exists in MongoDB
    const audit1 = await OrderAudit.findOne({ orderId, sequence: 1 });
    if (!audit1) {
      throw new Error('Expected OrderAudit for sequence 1 not found in database');
    }
    if (audit1.eventType !== 'ORDER_CREATED') {
      throw new Error(`Expected eventType ORDER_CREATED, got: ${audit1.eventType}`);
    }
    if (audit1.previousEventHash !== ethers.ZeroHash) {
      throw new Error(`Expected previousEventHash for seq 1 to be ZeroHash, got: ${audit1.previousEventHash}`);
    }
    console.log(`  ✓ Sequence 1 (ORDER_CREATED) recorded. Event Hash: ${audit1.eventHash.slice(0, 18)}...`);
    console.log(`  ✓ Transaction Status: ${audit1.transactionStatus}\n`);

    // 6. Farmer submits counter-offer -> Triggers FARMER_COUNTER_OFFERED audit
    console.log('Test 6: Farmer submits counter-offer -> triggers FARMER_COUNTER_OFFERED audit event');
    const counterRes = await makeRequest({
      method: 'POST',
      path: `/api/orders/${orderId}/offers`,
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: {
        offeredPrice: 5300,
        offeredQuantity: 25,
        message: 'Can supply at Rs 5300/qtl for premium certified lot.'
      }
    });
    if (counterRes.status !== 200) {
      throw new Error(`Counter-offer failed: ${JSON.stringify(counterRes.data)}`);
    }

    await new Promise((r) => setTimeout(r, 600));

    const audit2 = await OrderAudit.findOne({ orderId, sequence: 2 });
    if (!audit2 || audit2.eventType !== 'FARMER_COUNTER_OFFERED') {
      throw new Error(`Expected FARMER_COUNTER_OFFERED for seq 2, got: ${audit2?.eventType}`);
    }
    if (audit2.previousEventHash !== audit1.eventHash) {
      throw new Error(`Hash chain broken! Seq 2 previousEventHash (${audit2.previousEventHash}) !== Seq 1 eventHash (${audit1.eventHash})`);
    }
    console.log(`  ✓ Sequence 2 (FARMER_COUNTER_OFFERED) recorded.`);
    console.log(`  ✓ Previous hash link verified: ${audit2.previousEventHash.slice(0, 18)}... === ${audit1.eventHash.slice(0, 18)}...\n`);

    // 7. Buyer accepts farmer offer -> Triggers PRICE_AGREED audit
    console.log('Test 7: Buyer accepts farmer counter-offer -> triggers PRICE_AGREED audit event');
    const farmerOfferId = counterRes.data.order.offers[counterRes.data.order.offers.length - 1]._id;
    const acceptRes = await makeRequest({
      method: 'PATCH',
      path: `/api/orders/${orderId}/offers/${farmerOfferId}/respond`,
      headers: { Authorization: `Bearer ${buyer.token}` },
      body: { action: 'accept' }
    });
    if (acceptRes.status !== 200) {
      throw new Error(`Accept failed: ${JSON.stringify(acceptRes.data)}`);
    }

    await new Promise((r) => setTimeout(r, 600));

    const audit3 = await OrderAudit.findOne({ orderId, sequence: 3 });
    if (!audit3 || audit3.eventType !== 'PRICE_AGREED') {
      throw new Error(`Expected PRICE_AGREED for seq 3, got: ${audit3?.eventType}`);
    }
    if (audit3.previousEventHash !== audit2.eventHash) {
      throw new Error('Hash chain broken between sequence 2 and 3');
    }
    console.log(`  ✓ Sequence 3 (PRICE_AGREED) recorded with verified hash link.\n`);

    // 8. Buyer confirms order contract -> Triggers ORDER_CONFIRMED audit
    console.log('Test 8: Buyer confirms order contract -> triggers ORDER_CONFIRMED audit event');
    const confirmRes = await makeRequest({
      method: 'PATCH',
      path: `/api/orders/${orderId}/confirm`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });
    if (confirmRes.status !== 200) {
      throw new Error(`Confirm failed: ${JSON.stringify(confirmRes.data)}`);
    }

    await new Promise((r) => setTimeout(r, 600));

    const audit4 = await OrderAudit.findOne({ orderId, sequence: 4 });
    if (!audit4 || audit4.eventType !== 'ORDER_CONFIRMED') {
      throw new Error(`Expected ORDER_CONFIRMED for seq 4, got: ${audit4?.eventType}`);
    }
    console.log(`  ✓ Sequence 4 (ORDER_CONFIRMED) recorded.\n`);

    // 9. Query Order Audit Trail Endpoint
    console.log('Test 9: Query Order Audit Trail (GET /api/blockchain/orders/:orderId/audit)');
    const auditTrailRes = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${orderId}/audit`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });
    if (auditTrailRes.status !== 200 || auditTrailRes.data.count < 4) {
      throw new Error(`Audit trail response invalid: ${JSON.stringify(auditTrailRes.data)}`);
    }
    console.log(`  ✓ Retrieved ${auditTrailRes.data.count} sequential audit records for order ${testOrder.orderNumber}\n`);

    // 10. Security Guard: Unauthorized third party cannot audit order
    console.log('Test 10: Security Guard - Unauthorized user (Farmer B) receives 403 Forbidden');
    const unauthVerify = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${orderId}/verify`,
      headers: { Authorization: `Bearer ${farmerB.token}` }
    });
    if (unauthVerify.status !== 403) {
      throw new Error(`Expected 403 for unauthorized audit verify, got: ${unauthVerify.status}`);
    }
    console.log('  ✓ 403 Forbidden properly enforced for non-participating accounts\n');

    // 11. Run Verification API on Untampered Order
    console.log('Test 11: Run Verification API on Untampered Order (GET /api/blockchain/orders/:orderId/verify)');
    const verifyRes = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${orderId}/verify`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });
    if (verifyRes.status !== 200) {
      throw new Error(`Verify failed: ${JSON.stringify(verifyRes.data)}`);
    }
    console.log(`  ✓ Verification Status: ${verifyRes.data.verificationStatus}`);
    console.log(`  ✓ Total Events: ${verifyRes.data.totalEvents}`);
    console.log(`  ✓ Verified Events: ${verifyRes.data.verifiedEvents}`);
    console.log(`  ✓ Message: "${verifyRes.data.message}"\n`);

    // 12. Tamper Detection Test 1: Modify canonical payload in MongoDB
    console.log('Test 12: Tamper Detection 1 - Manually tamper with an audit payload in MongoDB');
    // Save original payload to restore later
    const originalPayload = audit3.canonicalPayload;
    // Alter agreed price inside MongoDB row without updating cryptographic eventHash
    const tamperedPayload = originalPayload.replace('"agreedPrice":5300', '"agreedPrice":4000');
    await OrderAudit.findByIdAndUpdate(audit3._id, { canonicalPayload: tamperedPayload });

    const tamperedVerifyRes = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${orderId}/verify`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });

    if (tamperedVerifyRes.data.verificationStatus !== 'TAMPERED') {
      throw new Error(`Expected TAMPERED verificationStatus, got: ${tamperedVerifyRes.data.verificationStatus}`);
    }
    if (tamperedVerifyRes.data.tamperedEvents.length === 0) {
      throw new Error('Expected tamperedEvents array to contain detected mismatch');
    }
    console.log('  ✓ TAMPERING DETECTED IMMEDIATELY!');
    console.log(`  ✓ Verification status: ${tamperedVerifyRes.data.verificationStatus}`);
    console.log(`  ✓ Tamper reason: "${tamperedVerifyRes.data.tamperedEvents[0].reason}"\n`);

    // Restore original payload
    await OrderAudit.findByIdAndUpdate(audit3._id, { canonicalPayload: originalPayload });

    // 13. Tamper Detection Test 2: Modify stored eventHash in MongoDB
    console.log('Test 13: Tamper Detection 2 - Manually corrupt stored eventHash in MongoDB');
    const originalHash = audit2.eventHash;
    const fakeHash = '0x111122223333444455556666777788889999aaaabbbbccccddddeeeeffff0000';
    await OrderAudit.findByIdAndUpdate(audit2._id, { eventHash: fakeHash });

    const tamperedHashVerifyRes = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${orderId}/verify`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });

    if (tamperedHashVerifyRes.data.verificationStatus !== 'TAMPERED') {
      throw new Error(`Expected TAMPERED status for fake hash, got: ${tamperedHashVerifyRes.data.verificationStatus}`);
    }
    console.log('  ✓ TAMPERING DETECTED: Hash manipulation caught against recomputed payload and previousEventHash link!\n');

    // Restore original hash
    await OrderAudit.findByIdAndUpdate(audit2._id, { eventHash: originalHash });

    // 14. Missing Event Detection Test: Delete intermediate event from MongoDB
    console.log('Test 14: Tamper Detection 3 - Simulate malicious deletion of database audit record');
    // Remove sequence 2 temporarily
    await OrderAudit.findByIdAndDelete(audit2._id);

    const deletedRecordVerifyRes = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${orderId}/verify`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });

    if (
      deletedRecordVerifyRes.data.verificationStatus !== 'TAMPERED' &&
      deletedRecordVerifyRes.data.verificationStatus !== 'INCOMPLETE'
    ) {
      throw new Error(`Expected TAMPERED/INCOMPLETE for deleted record, got: ${deletedRecordVerifyRes.data.verificationStatus}`);
    }
    console.log('  ✓ DELETION DETECTED: Missing sequence gap detected and flagged!\n');

    // Clean up test order, products, audits
    await OrderAudit.deleteMany({ orderId });
    await Order.findByIdAndDelete(orderId);
    await Product.findByIdAndDelete(testProduct._id);

    console.log('================================================================');
    console.log(' ALL 14 VERSION 3.5 BLOCKCHAIN AUDIT TESTS PASSED SUCCESSFULLY! ');
    console.log('================================================================\n');
  } catch (error) {
    console.error('\n❌ Blockchain Audit Test failed:', error);
    process.exitCode = 1;
  } finally {
    if (server) {
      server.close();
    }
    await mongoose.connection.close();
  }
}

runTests();
