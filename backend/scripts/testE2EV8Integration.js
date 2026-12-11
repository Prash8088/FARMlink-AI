const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const { Product } = require('../models/Product');
const { Order } = require('../models/Order');
const { OrderAudit } = require('../models/OrderAudit');
const { TransportRequest } = require('../models/TransportRequest');
const { TransportQuotation } = require('../models/TransportQuotation');
const { Delivery } = require('../models/Delivery');
const { ProfitAnalysisLog } = require('../models/ProfitAnalysisLog');
const { TransporterProfile } = require('../models/TransporterProfile');

const TEST_PORT = 5091;
let server;

function makeRequest({ method, reqPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const dataString = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (dataString !== null) {
      reqHeaders['Content-Type'] = 'application/json';
      reqHeaders['Content-Length'] = Buffer.byteLength(dataString);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: TEST_PORT,
        path: reqPath,
        method,
        headers: reqHeaders
      },
      (res) => {
        let responseBody = '';
        res.on('data', (chunk) => {
          responseBody += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(responseBody);
          } catch {
            parsed = responseBody;
          }
          resolve({ status: res.statusCode, data: parsed, headers: res.headers });
        });
      }
    );

    req.on('error', reject);
    if (dataString !== null) req.write(dataString);
    req.end();
  });
}

async function loginUser(email, password) {
  const res = await makeRequest({
    method: 'POST',
    reqPath: '/api/auth/login',
    body: { email, password }
  });
  const token = res.data?.token || res.data?.data?.token;
  const user = res.data?.user || res.data?.data?.user;
  assert.equal(res.status, 200, `Expected 200 login for ${email}, got ${res.status}`);
  assert.ok(token, `Missing token for ${email}`);
  assert.equal(user.passwordHash, undefined, 'passwordHash must never be returned');
  return { token, user };
}

async function runE2EV8Suite() {
  console.log('\n======================================================================');
  console.log(' Starting FARMlink AI V8.0 End-to-End Integration & Security Tests    ');
  console.log('======================================================================\n');

  const cleanupIds = {
    productId: null,
    orderId: null,
    requestId: null,
    quotationId: null,
    deliveryId: null,
    profitLogId: null
  };

  try {
    // -----------------------------------------------------------------
    // TEST 1: Deep System Health Check & Security Surface Probe
    // -----------------------------------------------------------------
    console.log('Test 1: Deep System Health Probe (GET /api/health?deep=true)');
    const healthRes = await makeRequest({ method: 'GET', reqPath: '/api/health?deep=true' });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.version, '8.0.0');
    assert.equal(healthRes.data.database, 'connected');
    assert.equal(healthRes.data.subsystems?.mongodb?.connected, true);
    assert.equal(healthRes.data.subsystems?.aiService?.available, true);
    assert.equal(healthRes.data.subsystems?.blockchain?.available, true);
    assert.equal(JSON.stringify(healthRes.data).includes('JWT_SECRET'), false);
    console.log('  ✓ Health probe verified V8.0.0 + MongoDB + FastAPI AI + Hardhat Blockchain\n');

    // -----------------------------------------------------------------
    // TEST 2: Authentication, Authorization & Input Hardening Guards
    // -----------------------------------------------------------------
    console.log('Test 2: Security & Injection Hardening Guards');
    const unauthRes = await makeRequest({ method: 'GET', reqPath: '/api/profit-intelligence/context' });
    assert.equal(unauthRes.status, 401);

    const adminRegAttempt = await makeRequest({
      method: 'POST',
      reqPath: '/api/auth/register',
      body: {
        fullName: 'Rogue Admin',
        email: `rogue.admin.${Date.now()}@farmlink.ai`,
        phone: '+919900112233',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        role: 'admin',
        state: 'Karnataka',
        district: 'Kolar',
        village: 'Kolar'
      }
    });
    assert.equal(adminRegAttempt.status, 422);

    const nosqlLoginAttempt = await makeRequest({
      method: 'POST',
      reqPath: '/api/auth/login',
      body: {
        email: { $ne: null },
        password: { $gt: '' }
      }
    });
    assert.equal(nosqlLoginAttempt.status, 422);
    console.log('  ✓ Unauthenticated access (401), admin signup (422), and NoSQL object injection (422) blocked\n');

    // Authenticate all 4 stakeholder roles
    const farmer = await loginUser('farmer.ramesh@farmlink.ai', 'Password123!');
    const buyer = await loginUser('buyer.ananya@farmlink.ai', 'Password123!');
    const transporter = await loginUser('transporter.vikram@farmlink.ai', 'Password123!');
    const admin = await loginUser('admin@farmlink.ai', 'Admin@FarmLink2026!');

    // ReDoS / unescaped Regex search check
    const regexSearchRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/marketplace/products?search=' + encodeURIComponent('Tomato+(Grade+[A.*'),
      headers: { Authorization: `Bearer ${buyer.token}` }
    });
    assert.equal(regexSearchRes.status, 200, 'Special regex chars in search must not throw 500');

    // RBAC cross-role access checks
    const buyerProfitBlock = await makeRequest({
      method: 'GET',
      reqPath: '/api/profit-intelligence/context',
      headers: { Authorization: `Bearer ${buyer.token}` }
    });
    assert.equal(buyerProfitBlock.status, 403);

    const farmerAdminBlock = await makeRequest({
      method: 'GET',
      reqPath: '/api/admin/dashboard',
      headers: { Authorization: `Bearer ${farmer.token}` }
    });
    assert.equal(farmerAdminBlock.status, 403);
    console.log('  ✓ ReDoS-safe search & 403 cross-role RBAC enforcement passed\n');

    // -----------------------------------------------------------------
    // TEST 3: Farmer Journey (V2 Listing + V5 Matching + V6 Forecast + V7 Optimizer)
    // -----------------------------------------------------------------
    console.log('Test 3: Farmer Creates Tomato Listing, Runs V5 Match, V6 Forecast & V7 Profit Optimizer');
    const prodRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/products',
      headers: { Authorization: `Bearer ${farmer.token}` },
      body: {
        cropName: 'Fresh Kolar Tomato',
        category: 'Fresh Vegetables',
        description: 'V8 E2E verified Grade A hybrid tomatoes ready for interstate mandi dispatch.',
        images: ['https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=800'],
        quantity: 25,
        unit: 'quintal',
        pricePerUnit: 2100,
        qualityGrade: 'Grade A (Premium)',
        harvestDate: new Date().toISOString(),
        pickupLocation: 'APMC Farm Gate, Kolar',
        state: 'Karnataka',
        district: 'Kolar',
        village: 'Kolar'
      }
    });
    assert.equal(prodRes.status, 201, `Product create failed: ${JSON.stringify(prodRes.data)}`);
    const product = prodRes.data.data;
    cleanupIds.productId = product._id;

    // V5 Buyer Matching for Farmer
    const buyerMatchRes = await makeRequest({
      method: 'GET',
      reqPath: `/api/matching/buyers/for-product/${product._id}?topK=5`,
      headers: { Authorization: `Bearer ${farmer.token}` }
    });
    assert.equal(buyerMatchRes.status, 200);
    const matchPayload = buyerMatchRes.data.data || buyerMatchRes.data;
    assert.ok(Array.isArray(matchPayload.matches));

    // V6 Crop Price Forecast
    const forecastRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/price-prediction/predict',
      headers: { Authorization: `Bearer ${farmer.token}` },
      body: { crop: 'Tomato', district: 'Kolar', market: 'Kolar', horizonDays: 7 }
    });
    assert.equal(forecastRes.status, 200);
    assert.ok(forecastRes.data.data.predictedPrice > 0);

    // V7 Joint Profit & Logistics Optimization (saveToHistory=true)
    const optimizeRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/optimize',
      headers: { Authorization: `Bearer ${farmer.token}` },
      body: {
        crop: 'Tomato',
        quantity: 20,
        quantityUnit: 'quintal',
        pickupLocation: { state: 'Karnataka', district: 'Kolar', village: 'Kolar' },
        horizonDays: 7,
        loadingExpense: 400,
        otherExpenses: 250,
        saveToHistory: true
      }
    });
    assert.equal(optimizeRes.status, 200);
    assert.ok(optimizeRes.data.data.bestOption?.market);
    if (optimizeRes.data.data.savedAnalysisId) {
      cleanupIds.profitLogId = optimizeRes.data.data.savedAnalysisId;
    }
    console.log(
      `  ✓ Listed ${product.cropName}, V6 Kolar Tomato forecast ₹${forecastRes.data.data.predictedPrice}/qtl, V7 recommended market: ${optimizeRes.data.data.bestOption.market}\n`
    );

    // -----------------------------------------------------------------
    // TEST 4: Buyer Discovery, Counter-Offer Negotiation & Atomic Order Confirmation (V3)
    // -----------------------------------------------------------------
    console.log('Test 4: Buyer Places Bid, Negotiates Price, and Confirms Order Atomically');
    const orderCreateRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/orders',
      headers: { Authorization: `Bearer ${buyer.token}` },
      body: {
        productId: product._id,
        requestedQuantity: 20,
        initialOfferPrice: 1950,
        buyerMessage: 'E2E procurement bid for 20 quintals',
        deliveryLocation: {
          address: 'Yeshwanthpur APMC Terminal Dock 2',
          district: 'Bengaluru Urban',
          state: 'Karnataka',
          pincode: '560022'
        }
      }
    });
    assert.equal(orderCreateRes.status, 201);
    const order = orderCreateRes.data.order;
    cleanupIds.orderId = order._id;

    // Farmer sends counter-offer
    const counterRes = await makeRequest({
      method: 'POST',
      reqPath: `/api/orders/${order._id}/offers`,
      headers: { Authorization: `Bearer ${farmer.token}` },
      body: {
        offeredPrice: 2050,
        offeredQuantity: 20,
        message: 'Confirmed Grade A sorting; ₹2050/qtl works.'
      }
    });
    assert.equal(counterRes.status, 200);
    const latestOffer = counterRes.data.order.offers[counterRes.data.order.offers.length - 1];

    // Buyer accepts counter-offer -> ACCEPTED
    const acceptOfferRes = await makeRequest({
      method: 'PATCH',
      reqPath: `/api/orders/${order._id}/offers/${latestOffer._id}/respond`,
      headers: { Authorization: `Bearer ${buyer.token}` },
      body: { action: 'accept' }
    });
    assert.equal(acceptOfferRes.status, 200);
    assert.equal(acceptOfferRes.data.order.status, 'ACCEPTED');

    // Buyer confirms order -> CONFIRMED & stock deducted from 25 to 5
    const confirmOrderRes = await makeRequest({
      method: 'PATCH',
      reqPath: `/api/orders/${order._id}/confirm`,
      headers: { Authorization: `Bearer ${buyer.token}` }
    });
    assert.equal(confirmOrderRes.status, 200);
    assert.equal(confirmOrderRes.data.order.status, 'CONFIRMED');

    const updatedProd = await Product.findById(product._id);
    assert.equal(updatedProd.quantity, 5, 'Expected atomic stock deduction from 25 to 5');
    console.log(`  ✓ Order ${order.orderNumber} negotiated & CONFIRMED; product stock safely reserved (25 -> 5 qtl)\n`);

    // -----------------------------------------------------------------
    // TEST 5: Integrated V4 Logistics Request, Quote Bidding & Delivery Lifecycle
    // -----------------------------------------------------------------
    console.log('Test 5: Farmer Requests Freight, Transporter Quotes & Delivers Produce');
    // Ensure Transporter has sufficient Karnataka-compatible capacity profile
    await makeRequest({
      method: 'POST',
      reqPath: '/api/transporters/profile',
      headers: { Authorization: `Bearer ${transporter.token}` },
      body: {
        companyOrIndividualName: 'Vikram Express Freight',
        vehicleType: 'Truck',
        vehicleNumber: 'KA-01-VR-8800',
        capacity: 120,
        capacityUnit: 'quintal',
        serviceAreas: [
          { state: 'Karnataka', districts: ['Kolar', 'Bengaluru Urban', 'Mysore'] },
          { state: 'Gujarat', districts: ['Mehsana', 'Ahmedabad'] }
        ],
        isAvailable: true
      }
    });

    const trReqRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/transport/requests',
      headers: { Authorization: `Bearer ${farmer.token}` },
      body: {
        orderId: order._id,
        requiredVehicleType: 'Truck',
        preferredPickupDate: new Date(Date.now() + 86400000).toISOString(),
        specialHandling: 'Standard Bulk Dry',
        deliveryInstructions: 'Deliver before 8 AM at APMC gate'
      }
    });
    assert.equal(trReqRes.status, 201);
    const transportReq = trReqRes.data.data;
    cleanupIds.requestId = transportReq._id;

    // Transporter submits quotation
    const quoteRes = await makeRequest({
      method: 'POST',
      reqPath: `/api/transport/requests/${transportReq._id}/quotations`,
      headers: { Authorization: `Bearer ${transporter.token}` },
      body: {
        quotedPrice: 2800,
        additionalCharges: 200,
        estimatedDistance: 72,
        estimatedDeliveryTime: '3 hours',
        notes: 'Direct Kolar-Bengaluru NH-75 corridor dispatch'
      }
    });
    assert.equal(quoteRes.status, 201);
    const quotation = quoteRes.data.data;
    cleanupIds.quotationId = quotation._id;

    // Farmer accepts quotation
    const acceptQuoteRes = await makeRequest({
      method: 'PATCH',
      reqPath: `/api/transport/quotations/${quotation._id}/accept`,
      headers: { Authorization: `Bearer ${farmer.token}` }
    });
    assert.equal(acceptQuoteRes.status, 200);
    const delivery = acceptQuoteRes.data.data.delivery;
    cleanupIds.deliveryId = delivery._id;

    // Transporter updates statuses sequentially
    for (const step of [
      { status: 'PICKUP_PENDING', notes: 'En route to Kolar farm gate' },
      { status: 'PICKED_UP', notes: '20 quintals tomatoes loaded cleanly' },
      { status: 'IN_TRANSIT', notes: 'Cruising on NH-75 toward Bengaluru' },
      { status: 'DELIVERED', notes: 'Unloaded at Yeshwanthpur Terminal' }
    ]) {
      const stepRes = await makeRequest({
        method: 'PATCH',
        reqPath: `/api/deliveries/${delivery._id}/status`,
        headers: { Authorization: `Bearer ${transporter.token}` },
        body: step
      });
      assert.equal(stepRes.status, 200, `Failed status ${step.status}`);
    }

    // Buyer confirms final delivery
    const finalConfirmRes = await makeRequest({
      method: 'PATCH',
      reqPath: `/api/deliveries/${delivery._id}/status`,
      headers: { Authorization: `Bearer ${buyer.token}` },
      body: { status: 'DELIVERY_CONFIRMED', notes: 'Produce received in fresh condition' }
    });
    assert.equal(finalConfirmRes.status, 200);
    const completedOrder = await Order.findById(order._id);
    assert.equal(completedOrder.status, 'COMPLETED');
    console.log(`  ✓ Full delivery workflow completed (${delivery.deliveryNumber}); Order auto-marked COMPLETED\n`);

    // -----------------------------------------------------------------
    // TEST 6: Blockchain Tamper-Evident Verification & Admin Audit (V3.5 + V1)
    // -----------------------------------------------------------------
    console.log('Test 6: Verify Full On-Chain Blockchain Audit Trail & Admin Oversight');
    const auditRes = await makeRequest({
      method: 'GET',
      reqPath: `/api/blockchain/orders/${order._id}/audit`,
      headers: { Authorization: `Bearer ${admin.token}` }
    });
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.data.count >= 8, `Expected >=8 audit events, got ${auditRes.data.count}`);

    const verifyRes = await makeRequest({
      method: 'GET',
      reqPath: `/api/blockchain/orders/${order._id}/verify`,
      headers: { Authorization: `Bearer ${farmer.token}` }
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.verificationStatus, 'VERIFIED');
    assert.equal(verifyRes.data.verifiedEvents, verifyRes.data.totalEvents);
    assert.equal(verifyRes.data.tamperedEvents.length, 0);

    const adminDashRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/admin/dashboard',
      headers: { Authorization: `Bearer ${admin.token}` }
    });
    assert.equal(adminDashRes.status, 200);
    assert.ok(adminDashRes.data.data.totalUsers >= 4);
    console.log(
      `  ✓ Blockchain verificationStatus=VERIFIED across all ${verifyRes.data.verifiedEvents} order + logistics events!\n`
    );

    console.log('======================================================================');
    console.log(' ALL 6 VERSION 8.0 END-TO-END INTEGRATION & SECURITY SUITES PASSED!   ');
    console.log('======================================================================\n');
  } finally {
    // Cleanup temporary test artifacts created during E2E verification
    if (cleanupIds.profitLogId) await ProfitAnalysisLog.findByIdAndDelete(cleanupIds.profitLogId);
    if (cleanupIds.deliveryId) await Delivery.findByIdAndDelete(cleanupIds.deliveryId);
    if (cleanupIds.quotationId) await TransportQuotation.findByIdAndDelete(cleanupIds.quotationId);
    if (cleanupIds.requestId) await TransportRequest.findByIdAndDelete(cleanupIds.requestId);
    if (cleanupIds.orderId) {
      await OrderAudit.deleteMany({ orderId: cleanupIds.orderId });
      await Order.findByIdAndDelete(cleanupIds.orderId);
    }
    if (cleanupIds.productId) await Product.findByIdAndDelete(cleanupIds.productId);

    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.close();
  }
}

server = app.listen(TEST_PORT, async () => {
  try {
    if (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => mongoose.connection.once('open', resolve));
    }
    await runE2EV8Suite();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ V8.0 E2E Integration Test Failed:', err);
    if (server) server.close();
    await mongoose.connection.close();
    process.exit(1);
  }
});
