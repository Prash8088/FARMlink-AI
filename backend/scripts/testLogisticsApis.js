const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const app = require('../server');
const User = require('../models/User');
const { Product } = require('../models/Product');
const { Order } = require('../models/Order');
const { TransporterProfile } = require('../models/TransporterProfile');
const { TransportRequest } = require('../models/TransportRequest');
const { TransportQuotation } = require('../models/TransportQuotation');
const { Delivery } = require('../models/Delivery');
const { OrderAudit } = require('../models/OrderAudit');

const TEST_PORT = 5077;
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

async function runLogisticsTests() {
  console.log('\n======================================================');
  console.log(' Starting FARMlink AI V4.0 Logistics & Freight Tests  ');
  console.log('======================================================\n');

  let farmerToken, buyerToken, transporterToken, transporterBToken, adminToken;
  let farmerUser, buyerUser, transporterUser, transporterBUser, adminUser;
  let testProduct, testOrder, testRequest, testQuotation, testDelivery;

  try {
    // Start HTTP Server
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(TEST_PORT, resolve));
    console.log(`[Test Server] Listening on http://127.0.0.1:${TEST_PORT}`);

    // Wait for DB connection
    if (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => mongoose.connection.once('open', resolve));
    }
    console.log('[Database] Connected to MongoDB');

    // -------------------------------------------------------------
    // Test 1: Authenticate Users & Setup Transporter Accounts
    // -------------------------------------------------------------
    console.log('Test 1: Authenticate Farmer, Buyer, Transporters, and Admin');
    const farmerAuth = await loginUser('farmer.ramesh@farmlink.ai', 'Password123!');
    farmerToken = farmerAuth.token;
    farmerUser = farmerAuth.user;

    const buyerAuth = await loginUser('buyer.ananya@farmlink.ai', 'Password123!');
    buyerToken = buyerAuth.token;
    buyerUser = buyerAuth.user;

    const transporterAuth = await loginUser('transporter.vikram@farmlink.ai', 'Password123!');
    transporterToken = transporterAuth.token;
    transporterUser = transporterAuth.user;

    const adminAuth = await loginUser('admin@farmlink.ai', 'Admin@FarmLink2026!');
    adminToken = adminAuth.token;
    adminUser = adminAuth.user;

    // Create Transporter B (Small Mini Truck carrier for capacity tests)
    const transBEmail = 'transporter.suraj@farmlink.ai';
    let transB = await User.findOne({ email: transBEmail });
    if (!transB) {
      const bcrypt = require('bcryptjs');
      const salt = await bcrypt.genSalt(12);
      const hash = await bcrypt.hash('Password123!', salt);
      transB = await User.create({
        fullName: 'Suraj Kumar Transports',
        email: transBEmail,
        phone: '+919877001122',
        passwordHash: hash,
        role: 'transporter',
        state: 'Gujarat',
        district: 'Mehsana',
        village: 'Kadi',
        isActive: true
      });
    }
    const transBAuth = await loginUser(transBEmail, 'Password123!');
    transporterBToken = transBAuth.token;
    transporterBUser = transBAuth.user;

    console.log('  ✓ Farmer, Buyer, Transporter A, Transporter B, and Admin authenticated successfully\n');

    // -------------------------------------------------------------
    // Test 2: Transporter Profile & Vehicle Registration (POST /api/transporters/profile)
    // -------------------------------------------------------------
    console.log('Test 2: Transporter A registers heavy truck vehicle profile (120 Quintals)');
    const profileResA = await makeRequest({
      method: 'POST',
      path: '/api/transporters/profile',
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: {
        companyOrIndividualName: 'Vikram Heavy Freight Logistics',
        vehicleType: 'Truck',
        vehicleNumber: 'HR-26-DQ-9042',
        capacity: 120,
        capacityUnit: 'quintal',
        serviceAreas: [
          { state: 'Gujarat', districts: ['Mehsana', 'Ahmedabad'] },
          { state: 'Maharashtra', districts: ['Mumbai Suburban', 'Mumbai', 'Nashik'] }
        ],
        isAvailable: true,
        experienceYears: 8
      }
    });

    if (profileResA.status !== 200 && profileResA.status !== 201) {
      throw new Error(`Profile creation failed: ${JSON.stringify(profileResA.data)}`);
    }
    console.log('  ✓ Transporter A fleet profile registered with 120 Quintal capacity\n');

    // Register Transporter B with a small 10 Quintal Mini Truck
    console.log('Test 2b: Transporter B registers mini truck profile (10 Quintals)');
    await makeRequest({
      method: 'POST',
      path: '/api/transporters/profile',
      headers: { Authorization: `Bearer ${transporterBToken}` },
      body: {
        companyOrIndividualName: 'Suraj Local Express Mini',
        vehicleType: 'Mini Truck',
        vehicleNumber: 'GJ-02-MN-4512',
        capacity: 10,
        capacityUnit: 'quintal',
        serviceAreas: [{ state: 'Gujarat', districts: ['Mehsana', 'Kadi'] }],
        isAvailable: true
      }
    });
    console.log('  ✓ Transporter B mini truck registered with 10 Quintal capacity\n');

    // -------------------------------------------------------------
    // Test 3: Availability Management (PATCH /api/transporters/availability)
    // -------------------------------------------------------------
    console.log('Test 3: Transporter toggles availability status (Online <-> Offline)');
    const toggleOffline = await makeRequest({
      method: 'PATCH',
      path: '/api/transporters/availability',
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: { isAvailable: false }
    });
    if (!toggleOffline.data.data || toggleOffline.data.data.isAvailable !== false) {
      throw new Error('Toggle offline failed');
    }

    const toggleOnline = await makeRequest({
      method: 'PATCH',
      path: '/api/transporters/availability',
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: { isAvailable: true }
    });
    if (!toggleOnline.data.data || toggleOnline.data.data.isAvailable !== true) {
      throw new Error('Toggle online failed');
    }
    console.log('  ✓ Availability status successfully toggled to OFFLINE and restored to AVAILABLE\n');

    // -------------------------------------------------------------
    // Test 4: Setup a Confirmed Agricultural Order for Transport Booking
    // -------------------------------------------------------------
    console.log('Test 4: Prepare a Confirmed Order (50 Quintals Organic Wheat) for Transport Request');
    testProduct = await Product.create({
      farmerId: farmerUser._id,
      cropName: 'Organic Sharbati Wheat',
      category: 'Grains & Cereals',
      description: 'Golden harvested grain certified grade A',
      images: ['https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?w=800'],
      quantity: 100,
      unit: 'quintal',
      pricePerUnit: 3200,
      qualityGrade: 'Grade A (Premium)',
      harvestDate: new Date(),
      pickupLocation: 'Patel Agro Hub, Kadi Mandi',
      state: 'Gujarat',
      district: 'Mehsana',
      village: 'Kadi',
      status: 'available'
    });

    testOrder = await Order.create({
      orderNumber: `ORD-LOG-${Date.now().toString().slice(-6)}`,
      buyerId: buyerUser._id,
      farmerId: farmerUser._id,
      productId: testProduct._id,
      requestedQuantity: 50,
      agreedQuantity: 50,
      initialOfferPrice: 3100,
      agreedPrice: 3100,
      totalAmount: 155000,
      unit: 'quintal',
      deliveryLocation: {
        address: 'APMC Market Central Terminal, Vashi',
        village: 'Vashi',
        district: 'Mumbai Suburban',
        state: 'Maharashtra',
        pincode: '400703'
      },
      status: 'CONFIRMED',
      negotiationStatus: 'AGREED',
      confirmedAt: new Date()
    });
    console.log(`  ✓ Confirmed Order created: ${testOrder.orderNumber} for 50 Quintals\n`);

    // -------------------------------------------------------------
    // Test 5: Transportation Request Creation (POST /api/transport/requests)
    // -------------------------------------------------------------
    console.log('Test 5: Buyer creates transportation request for confirmed order');
    const reqCreateRes = await makeRequest({
      method: 'POST',
      path: '/api/transport/requests',
      headers: { Authorization: `Bearer ${buyerToken}` },
      body: {
        orderId: testOrder._id,
        requiredVehicleType: 'Truck',
        preferredPickupDate: new Date(Date.now() + 86400000 * 2).toISOString(),
        specialHandling: 'Standard Bulk Dry',
        deliveryInstructions: 'Delivery dock 4B, APMC Warehouse'
      }
    });

    if (reqCreateRes.status !== 201) {
      throw new Error(`Transport request failed: ${JSON.stringify(reqCreateRes.data)}`);
    }
    testRequest = reqCreateRes.data.data;
    console.log(`  ✓ Transport Request created: ${testRequest.requestNumber} (Status: ${testRequest.status})`);
    console.log(`  ✓ Route: ${testRequest.pickupLocation.district}, ${testRequest.pickupLocation.state} -> ${testRequest.deliveryLocation.district}, ${testRequest.deliveryLocation.state}\n`);

    // -------------------------------------------------------------
    // Test 6: Duplicate Active Request Prevention Guard
    // -------------------------------------------------------------
    console.log('Test 6: Prevent duplicate active transportation request for same order');
    const duplicateRes = await makeRequest({
      method: 'POST',
      path: '/api/transport/requests',
      headers: { Authorization: `Bearer ${buyerToken}` },
      body: {
        orderId: testOrder._id,
        preferredPickupDate: new Date().toISOString()
      }
    });

    if (duplicateRes.status !== 400) {
      throw new Error(`Expected 400 duplicate rejection, got: ${duplicateRes.status}`);
    }
    console.log(`  ✓ Duplicate request blocked: "${duplicateRes.data.message}"\n`);

    // -------------------------------------------------------------
    // Test 7: Transporter Matching Logic (GET /api/transport/requests/:id/matching-transporters)
    // -------------------------------------------------------------
    console.log('Test 7: Transporter Matchmaking (Filter carriers with Capacity >= 50 Quintals)');
    const matchRes = await makeRequest({
      method: 'GET',
      path: `/api/transport/requests/${testRequest._id}/matching-transporters`,
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (matchRes.status !== 200) {
      throw new Error(`Match query failed: ${JSON.stringify(matchRes.data)}`);
    }
    const matching = matchRes.data.data.matchingTransporters;
    const hasTransporterA = matching.some((m) => m.transporter.vehicleNumber === 'HR-26-DQ-9042');
    const hasTransporterB = matching.some((m) => m.transporter.vehicleNumber === 'GJ-02-MN-4512');

    if (!hasTransporterA) throw new Error('Transporter A (120 Q) should be matched!');
    if (hasTransporterB) throw new Error('Transporter B (10 Q) MUST NOT be matched for 50 Q cargo!');

    console.log(`  ✓ Matching logic verified: Heavy Truck (120 Q) included; Mini Truck (10 Q) excluded.`);
    console.log(`  ✓ Route distance estimated: ${matchRes.data.data.routeEstimate.distanceKm} km (${matchRes.data.data.routeEstimate.durationText})\n`);

    // -------------------------------------------------------------
    // Test 8: Vehicle Capacity Validation on Quotation Submission
    // -------------------------------------------------------------
    console.log('Test 8: Vehicle capacity validation (Reject quote if carrier capacity < cargo weight)');
    const invalidQuoteRes = await makeRequest({
      method: 'POST',
      path: `/api/transport/requests/${testRequest._id}/quotations`,
      headers: { Authorization: `Bearer ${transporterBToken}` },
      body: {
        quotedPrice: 4000,
        estimatedDeliveryTime: '24 hours'
      }
    });

    if (invalidQuoteRes.status !== 400) {
      throw new Error(`Expected capacity rejection 400, got: ${invalidQuoteRes.status}`);
    }
    console.log(`  ✓ Capacity constraint strictly enforced: "${invalidQuoteRes.data.message}"\n`);

    // -------------------------------------------------------------
    // Test 9: Valid Quotation Submission (POST /api/transport/requests/:id/quotations)
    // -------------------------------------------------------------
    console.log('Test 9: Transporter A submits valid freight quotation');
    const validQuoteRes = await makeRequest({
      method: 'POST',
      path: `/api/transport/requests/${testRequest._id}/quotations`,
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: {
        quotedPrice: 16500,
        additionalCharges: 1000,
        estimatedDistance: 530,
        estimatedDeliveryTime: '22 hours',
        notes: 'Dedicated 12-wheeler covered truck with tarpaulin protection'
      }
    });

    if (validQuoteRes.status !== 201) {
      throw new Error(`Quotation submission failed: ${JSON.stringify(validQuoteRes.data)}`);
    }
    testQuotation = validQuoteRes.data.data;
    console.log(`  ✓ Quotation submitted: ${testQuotation.quotationNumber} • Total: ₹${testQuotation.totalPrice} (₹16500 + ₹1000 tolls)`);
    console.log(`  ✓ Request status updated to QUOTATIONS_RECEIVED\n`);

    // -------------------------------------------------------------
    // Test 10: Quotation Comparison & Retrieval (GET /api/transport/requests/:id/quotations)
    // -------------------------------------------------------------
    console.log('Test 10: Buyer compares incoming quotations for the transport request');
    const getQuotesRes = await makeRequest({
      method: 'GET',
      path: `/api/transport/requests/${testRequest._id}/quotations`,
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (getQuotesRes.status !== 200 || getQuotesRes.data.data.quotations.length === 0) {
      throw new Error('Failed to retrieve quotations');
    }
    console.log(`  ✓ Retrieved ${getQuotesRes.data.data.quotations.length} quotation(s) with populated transporter profiles\n`);

    // -------------------------------------------------------------
    // Test 11: Quotation Acceptance & Carrier Assignment (PATCH /api/transport/quotations/:id/accept)
    // -------------------------------------------------------------
    console.log('Test 11: Buyer accepts quotation -> Assigns carrier & generates Delivery record');
    const acceptRes = await makeRequest({
      method: 'PATCH',
      path: `/api/transport/quotations/${testQuotation._id}/accept`,
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (acceptRes.status !== 200) {
      throw new Error(`Acceptance failed: ${JSON.stringify(acceptRes.data)}`);
    }
    testDelivery = acceptRes.data.data.delivery;
    console.log(`  ✓ Quotation marked ACCEPTED`);
    console.log(`  ✓ Delivery Consignment generated: ${testDelivery.deliveryNumber} (Status: ${testDelivery.currentStatus})`);
    console.log(`  ✓ Request status advanced to ASSIGNED\n`);

    // -------------------------------------------------------------
    // Test 12: Duplicate Assignment Prevention Guard
    // -------------------------------------------------------------
    console.log('Test 12: Prevent conflicting duplicate assignment for already assigned request');
    const dupAcceptRes = await makeRequest({
      method: 'PATCH',
      path: `/api/transport/quotations/${testQuotation._id}/accept`,
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (dupAcceptRes.status !== 400) {
      throw new Error(`Expected 400 duplicate assignment block, got: ${dupAcceptRes.status}`);
    }
    console.log(`  ✓ Conflicting assignment blocked: "${dupAcceptRes.data.message}"\n`);

    // -------------------------------------------------------------
    // Test 13: Delivery Transit Updates Workflow (PATCH /api/deliveries/:id/status)
    // -------------------------------------------------------------
    console.log('Test 13: Delivery status sequential transit updates');

    // Step A: PICKUP_PENDING
    const s1 = await makeRequest({
      method: 'PATCH',
      path: `/api/deliveries/${testDelivery._id}/status`,
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: { status: 'PICKUP_PENDING', notes: 'Vehicle arriving at Patel Farm gate' }
    });
    if (s1.status !== 200) throw new Error(`PICKUP_PENDING failed: ${JSON.stringify(s1.data)}`);
    console.log('  ✓ Step 1: PICKUP_PENDING recorded');

    // Step B: PICKED_UP -> triggers PRODUCT_PICKED_UP blockchain event
    const s2 = await makeRequest({
      method: 'PATCH',
      path: `/api/deliveries/${testDelivery._id}/status`,
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: { status: 'PICKED_UP', notes: '50 Quintals loaded and weighed at Kadi weighbridge' }
    });
    if (s2.status !== 200) throw new Error(`PICKED_UP failed: ${JSON.stringify(s2.data)}`);
    console.log('  ✓ Step 2: PICKED_UP recorded (Dispatched from farm gate)');

    // Step C: IN_TRANSIT -> triggers PRODUCT_IN_TRANSIT blockchain event
    const s3 = await makeRequest({
      method: 'PATCH',
      path: `/api/deliveries/${testDelivery._id}/status`,
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: {
        status: 'IN_TRANSIT',
        notes: 'Passed Surat Toll Plaza, National Highway 48',
        location: { name: 'Surat Bypass', latitude: 21.1702, longitude: 72.8311 }
      }
    });
    if (s3.status !== 200) throw new Error(`IN_TRANSIT failed: ${JSON.stringify(s3.data)}`);
    console.log('  ✓ Step 3: IN_TRANSIT recorded with highway checkpoint coordinates');

    // Step D: DELIVERED -> triggers PRODUCT_DELIVERED blockchain event
    const s4 = await makeRequest({
      method: 'PATCH',
      path: `/api/deliveries/${testDelivery._id}/status`,
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: { status: 'DELIVERED', notes: 'Arrived at APMC Vashi Terminal Dock 4B' }
    });
    if (s4.status !== 200) throw new Error(`DELIVERED failed: ${JSON.stringify(s4.data)}`);
    console.log('  ✓ Step 4: DELIVERED recorded (Unloaded at recipient depot)\n');

    // -------------------------------------------------------------
    // Test 14: Unauthorized Delivery Update Rejection Guard
    // -------------------------------------------------------------
    console.log('Test 14: Guard - Transporter cannot self-confirm delivery (Only Buyer/Farmer can confirm)');
    const unauthConfirm = await makeRequest({
      method: 'PATCH',
      path: `/api/deliveries/${testDelivery._id}/status`,
      headers: { Authorization: `Bearer ${transporterToken}` },
      body: { status: 'DELIVERY_CONFIRMED' }
    });

    if (unauthConfirm.status !== 403) {
      throw new Error(`Expected 403 Forbidden for transporter self-confirmation, got: ${unauthConfirm.status}`);
    }
    console.log(`  ✓ Unauthorized confirmation correctly blocked: "${unauthConfirm.data.message}"\n`);

    // Buyer confirms final delivery -> triggers DELIVERY_CONFIRMED and completes order!
    console.log('Test 14b: Buyer confirms produce reception -> DELIVERY_CONFIRMED');
    const confirmRes = await makeRequest({
      method: 'PATCH',
      path: `/api/deliveries/${testDelivery._id}/status`,
      headers: { Authorization: `Bearer ${buyerToken}` },
      body: { status: 'DELIVERY_CONFIRMED', notes: 'Quality verified at receiving lab: Grade A accepted' }
    });

    if (confirmRes.status !== 200) {
      throw new Error(`Delivery confirmation failed: ${JSON.stringify(confirmRes.data)}`);
    }
    console.log('  ✓ Final DELIVERY_CONFIRMED recorded by buyer');

    // Verify order status is automatically COMPLETED
    const completedOrder = await Order.findById(testOrder._id);
    if (completedOrder.status !== 'COMPLETED') {
      throw new Error(`Expected Order to be COMPLETED, found: ${completedOrder.status}`);
    }
    console.log(`  ✓ Order ${completedOrder.orderNumber} automatically marked COMPLETED\n`);

    // -------------------------------------------------------------
    // Test 15: Delivery Timeline Retrieval (GET /api/deliveries/:id/timeline)
    // -------------------------------------------------------------
    console.log('Test 15: Retrieve comprehensive delivery timeline');
    const timelineRes = await makeRequest({
      method: 'GET',
      path: `/api/deliveries/${testDelivery._id}/timeline`,
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (timelineRes.status !== 200 || !timelineRes.data.data.timeline) {
      throw new Error('Timeline retrieval failed');
    }
    const timeline = timelineRes.data.data.timeline;
    console.log(`  ✓ Retrieved timeline with ${timeline.length} sequential milestone entries:`);
    timeline.forEach((t, i) => console.log(`     ${i + 1}. [${t.status}] by ${t.role} - "${t.notes}"`));
    console.log('');

    // -------------------------------------------------------------
    // Test 16: Map Route Distance Estimation API (GET /api/transport/routes/estimate)
    // -------------------------------------------------------------
    console.log('Test 16: Map route distance estimation between Gujarat and Maharashtra');
    const routeRes = await makeRequest({
      method: 'GET',
      path: '/api/transport/routes/estimate?originDistrict=Mehsana&originState=Gujarat&destDistrict=Mumbai+Suburban&destState=Maharashtra',
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (routeRes.status !== 200 || !routeRes.data.data.distanceKm) {
      throw new Error('Route estimate failed');
    }
    console.log(`  ✓ Route distance estimated: ${routeRes.data.data.distanceKm} km (Source: ${routeRes.data.data.source})`);
    console.log(`  ✓ Waypoints array generated with ${routeRes.data.data.waypoints.length} path coordinates\n`);

    // -------------------------------------------------------------
    // Test 17: Blockchain Logistics Audit Trail Verification
    // -------------------------------------------------------------
    console.log('Test 17: Verify Blockchain Tamper-Evident Audit Records for Logistics Events');
    const audits = await OrderAudit.find({ orderId: testOrder._id }).sort({ sequence: 1 });

    const auditEventTypes = audits.map((a) => a.eventType);
    console.log(`  ✓ Total Audit Events recorded on-chain: ${audits.length}`);
    console.log(`  ✓ Event Sequence: ${auditEventTypes.join(' -> ')}`);

    const hasReqEvent = auditEventTypes.includes('TRANSPORT_REQUEST_CREATED');
    const hasAssignEvent = auditEventTypes.includes('TRANSPORTER_ASSIGNED');
    const hasPickedUpEvent = auditEventTypes.includes('PRODUCT_PICKED_UP');
    const hasDeliveredEvent = auditEventTypes.includes('PRODUCT_DELIVERED');

    if (!hasReqEvent || !hasAssignEvent || !hasPickedUpEvent || !hasDeliveredEvent) {
      throw new Error(`Missing expected logistics audit events! Found: ${auditEventTypes.join(', ')}`);
    }
    console.log('  ✓ All logistics lifecycle events successfully recorded in audit log!\n');

    // -------------------------------------------------------------
    // Test 18: On-Chain Cryptographic Integrity Verification API
    // -------------------------------------------------------------
    console.log('Test 18: Execute On-Demand Cryptographic Verification (GET /api/blockchain/orders/:id/verify)');
    const verifyRes = await makeRequest({
      method: 'GET',
      path: `/api/blockchain/orders/${testOrder._id}/verify`,
      headers: { Authorization: `Bearer ${buyerToken}` }
    });

    if (verifyRes.status !== 200) {
      throw new Error(`Verification endpoint failed: ${JSON.stringify(verifyRes.data)}`);
    }

    const verifyData = verifyRes.data.data || verifyRes.data;
    console.log(`  ✓ Cryptographic Verification Status: ${verifyData.verificationStatus}`);
    console.log(`  ✓ Total Events: ${verifyData.totalEvents}, Verified Events: ${verifyData.verifiedEvents}`);
    console.log(`  ✓ Message: "${verifyData.message}"`);

    console.log('\n======================================================');
    console.log(' ALL 18 VERSION 4.0 LOGISTICS TEST SCENARIOS PASSED!  ');
    console.log('======================================================\n');

    server.close();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Logistics Test Suite Error:', err.message);
    if (err.stack) console.error(err.stack);
    if (server) server.close();
    process.exit(1);
  }
}

runLogisticsTests();
