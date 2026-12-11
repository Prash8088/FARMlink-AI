const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const app = require('../server');
const profitService = require('../services/profitIntelligenceService');
const { ProfitAnalysisLog } = require('../models/ProfitAnalysisLog');
const { TransporterProfile } = require('../models/TransporterProfile');
const { estimateStrictRoute } = require('../services/routingService');

const TEST_PORT = 5090;
let server;

function makeRequest({ method, reqPath, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const dataString = body ? JSON.stringify(body) : null;
    const reqHeaders = { ...headers };
    if (dataString) {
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
          resolve({ status: res.statusCode, data: parsed });
        });
      }
    );

    req.on('error', reject);
    if (dataString) req.write(dataString);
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
  if (res.status !== 200 || !token) {
    throw new Error(`Login failed for ${email}: ${JSON.stringify(res.data)}`);
  }
  return { token, user };
}

async function runV7Tests() {
  console.log('\n====================================================================');
  console.log(' Starting FARMlink AI V7.0 Logistics Optimization & Profit Tests      ');
  console.log('====================================================================\n');

  const createdLogIds = [];

  try {
    // -----------------------------------------------------------------
    // PART A: Pure Unit Tests (Calculation, Units, Guards, Ties, Route)
    // -----------------------------------------------------------------
    console.log('Unit Test 1: Profit calculation with quintals, kg, and tons');
    const c1 = profitService.calculateProfit({
      crop: 'Tomato',
      quantity: 20,
      quantityUnit: 'quintal',
      selectedMarket: 'Kolar',
      sellingPrice: 1500,
      priceUnit: 'quintal',
      priceUnitConfirmed: true,
      transportCost: 3000,
      loadingCost: 500,
      otherExpenses: 500
    });
    assert.equal(c1.grossRevenue, 30000);
    assert.equal(c1.totalExpenses, 4000);
    assert.equal(c1.estimatedNetProfit, 26000);
    assert.equal(c1.profitPerQuintal, 1300);
    assert.equal(c1.hasCompleteExpenses, true);

    // 500 kg = 5 quintals; ₹20/kg = ₹2000/qtl => Gross ₹10,000
    const cKg = profitService.calculateProfit({
      crop: 'Onion',
      quantity: 500,
      quantityUnit: 'kg',
      sellingPrice: 20,
      priceUnit: 'kg',
      priceUnitConfirmed: true,
      transportCost: 1200
    });
    assert.equal(cKg.normalizedQuantityQuintals, 5);
    assert.equal(cKg.sellingPricePerQuintal, 2000);
    assert.equal(cKg.grossRevenue, 10000);
    assert.equal(cKg.totalExpenses, 1200);
    assert.equal(cKg.estimatedNetProfit, 8800);
    assert.equal(cKg.profitPerQuintal, 1760);

    // 2 tons = 20 quintals
    const cTon = profitService.calculateProfit({
      crop: 'Potato',
      quantity: 2,
      quantityUnit: 'ton',
      sellingPrice: 1200,
      priceUnit: 'quintal',
      priceUnitConfirmed: true,
      transportCost: 2000
    });
    assert.equal(cTon.normalizedQuantityQuintals, 20);
    assert.equal(cTon.grossRevenue, 24000);
    assert.equal(cTon.estimatedNetProfit, 22000);
    console.log('  ✓ Unit conversions (kg, quintal, ton) and net profit arithmetic verified\n');

    console.log('Unit Test 2: Missing transport cost must NOT be treated as ₹0');
    const cMissingTransport = profitService.calculateProfit({
      crop: 'Tomato',
      quantity: 10,
      quantityUnit: 'quintal',
      sellingPrice: 1600,
      priceUnitConfirmed: true,
      transportCost: null,
      loadingCost: 400
    });
    assert.equal(cMissingTransport.hasCompleteExpenses, false);
    assert.equal(cMissingTransport.expenseBreakdown.transportCostMissing, true);
    assert.equal(cMissingTransport.estimatedNetProfit, null);
    assert.equal(cMissingTransport.preTransportMargin, 15600);
    console.log('  ✓ Missing transport cost properly flagged and separated from ₹0\n');

    console.log('Unit Test 3: Validation against zero/negative quantity, negative price, unconfirmed unit');
    for (const badInput of [
      { crop: 'Tomato', quantity: 0, sellingPrice: 1000 },
      { crop: 'Tomato', quantity: -5, sellingPrice: 1000 },
      { crop: 'Tomato', quantity: 10, quantityUnit: 'bushel', sellingPrice: 1000 },
      { crop: 'Tomato', quantity: 10, sellingPrice: -50 },
      { crop: 'Tomato', quantity: 10, sellingPrice: 1000, priceUnitConfirmed: false },
      { crop: 'Tomato', quantity: 10, sellingPrice: 1000, transportCost: -100 }
    ]) {
      let threw = false;
      try {
        profitService.calculateProfit(badInput);
      } catch (e) {
        threw = e.statusCode === 422;
      }
      assert.equal(threw, true, `Expected 422 validation error for ${JSON.stringify(badInput)}`);
    }
    console.log('  ✓ Zero/negative inputs, bad units, and division-by-zero risks blocked cleanly\n');

    console.log('Unit Test 4: Strict route unavailability check (no fabricated distances)');
    const badRoute = await estimateStrictRoute({
      origin: { state: 'UnknownState', district: 'NonExistentCity' },
      destination: { state: 'Karnataka', district: 'Kolar' },
      allowOsrm: false
    });
    assert.equal(badRoute.available, false);
    assert.ok(badRoute.unavailableReason.includes('unresolved'));
    const goodRoute = await estimateStrictRoute({
      origin: { state: 'Karnataka', district: 'Kolar' },
      destination: { state: 'Karnataka', district: 'Mysore' },
      allowOsrm: false
    });
    assert.equal(goodRoute.available, true);
    assert.ok(goodRoute.distanceKm > 100, `Expected Kolar->Mysore >100km, got ${goodRoute.distanceKm}`);
    console.log(`  ✓ Verified Kolar->Mysore route (${goodRoute.distanceKm} km) & rejected unresolved coordinates cleanly\n`);

    // -----------------------------------------------------------------
    // PART B: Full Express + MongoDB + Live FastAPI Integration Tests
    // -----------------------------------------------------------------
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(TEST_PORT, resolve));
    if (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => mongoose.connection.once('open', resolve));
    }

    console.log('Integration Test 5: Authenticate Farmer A (Ramesh), Farmer B (Kavita), Buyer, Transporter & Admin');
    const farmerA = await loginUser('farmer.ramesh@farmlink.ai', 'Password123!');
    const farmerB = await loginUser('farmer.kavita@farmlink.ai', 'Password123!');
    const buyer = await loginUser('buyer.ananya@farmlink.ai', 'Password123!');
    const transporter = await loginUser('transporter.vikram@farmlink.ai', 'Password123!');
    const admin = await loginUser('admin@farmlink.ai', 'Admin@FarmLink2026!');
    console.log('  ✓ Authenticated all 5 roles\n');

    console.log('Integration Test 6: Security Guards (401 unauth, 403 Buyer/Transporter)');
    const unauth = await makeRequest({ method: 'GET', reqPath: '/api/profit-intelligence/health' });
    assert.equal(unauth.status, 401);

    const buyerForbidden = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/calculate',
      headers: { Authorization: `Bearer ${buyer.token}` },
      body: { crop: 'Tomato', quantity: 10, sellingPrice: 1200 }
    });
    assert.equal(buyerForbidden.status, 403);

    const transporterForbidden = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/optimize',
      headers: { Authorization: `Bearer ${transporter.token}` },
      body: { crop: 'Tomato', quantity: 10, pickupLocation: { state: 'Karnataka', district: 'Kolar' } }
    });
    assert.equal(transporterForbidden.status, 403);
    console.log('  ✓ Unauthenticated (401) & Buyer/Transporter (403) guards enforced\n');

    console.log('Integration Test 7: V7 Health & Context API');
    const hRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/profit-intelligence/health',
      headers: { Authorization: `Bearer ${farmerA.token}` }
    });
    assert.equal(hRes.status, 200);
    assert.equal(hRes.data.data.deterministicOptimizerReady, true);

    const ctxRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/profit-intelligence/context',
      headers: { Authorization: `Bearer ${farmerA.token}` }
    });
    assert.equal(ctxRes.status, 200);
    console.log(`  ✓ V7 Health OK (AI forecast available=${hRes.data.data.priceForecastAiAvailable})\n`);

    console.log('Integration Test 8: Market Comparison — Higher price market beaten by lower freight market');
    const cmpCustomRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/compare-markets',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: {
        crop: 'Tomato',
        quantity: 10,
        quantityUnit: 'quintal',
        pickupLocation: { state: 'Karnataka', district: 'Kolar' },
        loadingCost: 200,
        otherExpenses: 100,
        manualMarketCandidates: [
          {
            market: 'Local Kolar Mandi',
            district: 'Kolar',
            historicalPrice: 2400,
            predictedPrice: 2500, // Gross: 25,000 - Transport: 1,500 - 300 = 23,200
            transportCost: 1500,
            reliabilityCategory: 'High',
            supportsPrediction: true
          },
          {
            market: 'Distant Belgaum Mandi',
            district: 'Belgaum',
            historicalPrice: 2600,
            predictedPrice: 2700, // Gross: 27,000 - Transport: 6,500 - 300 = 20,200
            transportCost: 6500,
            reliabilityCategory: 'High',
            supportsPrediction: true
          },
          {
            market: 'Unsupported Market',
            district: 'Hassan',
            historicalPrice: 2800,
            predictedPrice: null,
            supportsPrediction: false
          }
        ]
      }
    });
    assert.equal(cmpCustomRes.status, 200);
    assert.equal(cmpCustomRes.data.data.recommendedMarket.market, 'Local Kolar Mandi');
    assert.equal(cmpCustomRes.data.data.priceVsProfitDiffered, true);
    assert.equal(cmpCustomRes.data.data.excludedCount, 1);
    console.log('  ✓ Market with lower price (₹2500) beat higher price market (₹2700) on net profit; unsupported market excluded\n');

    console.log('Integration Test 9: Live V6 Forecast + V7 Market Comparison across real Karnataka mandis');
    const liveCmpRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/compare-markets',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: {
        crop: 'Onion',
        quantity: 20,
        quantityUnit: 'quintal',
        pickupLocation: { state: 'Karnataka', district: 'Kolar' },
        horizonDays: 7,
        loadingCost: 300
      }
    });
    assert.equal(liveCmpRes.status, 200);
    assert.equal(liveCmpRes.data.data.aiForecastAvailable, true);
    assert.ok(liveCmpRes.data.data.comparableMarkets.length >= 5);
    console.log(`  ✓ Live V6+V7 comparison ranked ${liveCmpRes.data.data.comparableCount} Karnataka Onion markets (Top: ${liveCmpRes.data.data.recommendedMarket.market})\n`);

    console.log('Integration Test 10: Smart Transporter Selection (Capacity & Availability enforcement)');
    // Ensure a small offline/low-capacity profile exists alongside heavy truck for screening check
    let tempSmallCarrier = await TransporterProfile.findOne({ vehicleNumber: 'KA-01-V7-0010' });
    if (!tempSmallCarrier) {
      tempSmallCarrier = await TransporterProfile.create({
        userId: new mongoose.Types.ObjectId(),
        companyOrIndividualName: 'Tiny Tempo Kolar',
        vehicleType: 'Mini Truck',
        vehicleNumber: 'KA-01-V7-0010',
        capacity: 10,
        capacityUnit: 'quintal',
        capacityInQuintals: 10,
        isAvailable: true,
        serviceAreas: [{ state: 'Karnataka', districts: ['Kolar', 'Bangalore'] }]
      });
    }
    const trCmpRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/compare-transporters',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: {
        quantity: 40, // Exceeds 10 qtl Mini Truck!
        quantityUnit: 'quintal',
        origin: { state: 'Karnataka', district: 'Kolar' },
        destination: { state: 'Karnataka', district: 'Mysore', market: 'Mysore (Bandipalya)' }
      }
    });
    await TransporterProfile.deleteOne({ _id: tempSmallCarrier._id });
    assert.equal(trCmpRes.status, 200);
    assert.ok(
      trCmpRes.data.data.ineligibleOptions.some((o) => o.transporterName === 'Tiny Tempo Kolar'),
      'Expected 10-qtl carrier to be screened out for 40-qtl load'
    );
    assert.ok(
      trCmpRes.data.data.eligibleOptions.every((o) => o.capacityInQuintals >= 40 && o.isAvailable),
      'All eligible carriers must meet >= 40 qtl capacity and availability'
    );
    console.log('  ✓ Capacity mismatch (10 qtl < 40 qtl) cleanly screened into ineligibleOptions\n');

    console.log('Integration Test 11: End-to-End Logistics Optimization, Reproducibility, Ties & Offline AI Resilience');
    const optPayload = {
      crop: 'Tomato',
      quantity: 30,
      quantityUnit: 'quintal',
      pickupLocation: { state: 'Karnataka', district: 'Kolar' },
      horizonDays: 7,
      loadingCost: 250,
      otherExpenses: 150,
      saveToHistory: true
    };
    const opt1 = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/optimize',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: optPayload
    });
    assert.equal(opt1.status, 200);
    assert.ok(opt1.data.data.bestOption);
    assert.ok(opt1.data.data.bestRouteInfo.available);
    assert.ok(opt1.data.data.savedAnalysisId);
    createdLogIds.push(opt1.data.data.savedAnalysisId);

    const opt2 = await makeRequest({
      method: 'POST',
      reqPath: '/api/profit-intelligence/optimize',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: { ...optPayload, saveToHistory: false }
    });
    assert.equal(opt2.status, 200);
    assert.equal(opt1.data.data.bestOption.market, opt2.data.data.bestOption.market);
    assert.equal(opt1.data.data.bestOption.estimatedNetProfit, opt2.data.data.bestOption.estimatedNetProfit);

    // Equal-profit tie deterministic resolution check
    const tieOpt = await profitService.optimizeLogisticsAndProfit({
      crop: 'Potato',
      quantity: 10,
      quantityUnit: 'quintal',
      pickupLocation: { state: 'Karnataka', district: 'Hassan' },
      manualMarketCandidates: [
        { market: 'Market Alpha', district: 'Hassan', predictedPrice: 2000, transportCost: 1500, reliabilityCategory: 'Moderate', supportsPrediction: true },
        { market: 'Market Beta', district: 'Hassan', predictedPrice: 2000, transportCost: 1500, reliabilityCategory: 'High', supportsPrediction: true }
      ]
    });
    assert.equal(tieOpt.equalProfitTie, true);
    assert.equal(tieOpt.bestOption.market, 'Market Beta', 'Tie must deterministically favor High reliability');

    // No eligible combination returns honest insufficientData: true
    const noEligible = await profitService.optimizeLogisticsAndProfit({
      crop: 'Potato',
      quantity: 10,
      pickupLocation: { state: 'Unknown', district: 'Nowhere' },
      manualMarketCandidates: [
        { market: 'NoDataMarket', district: 'Nowhere', predictedPrice: null, supportsPrediction: false }
      ]
    });
    assert.equal(noEligible.insufficientData, true);
    assert.equal(noEligible.bestOption, null);
    console.log(`  ✓ End-to-end optimization reproducible (Top: ${opt1.data.data.bestOption.market}, Net: ₹${opt1.data.data.bestOption.estimatedNetProfit}); tie-break & insufficient-data handling verified\n`);

    console.log('Integration Test 12: Cross-Farmer History Ownership Guard (403 Forbidden)');
    const crossList = await makeRequest({
      method: 'GET',
      reqPath: `/api/profit-intelligence/history?farmerId=${farmerA.user._id || farmerA.user.id}`,
      headers: { Authorization: `Bearer ${farmerB.token}` }
    });
    assert.equal(crossList.status, 403);

    const crossItem = await makeRequest({
      method: 'GET',
      reqPath: `/api/profit-intelligence/history/${createdLogIds[0]}`,
      headers: { Authorization: `Bearer ${farmerB.token}` }
    });
    assert.equal(crossItem.status, 403);

    const ownerItem = await makeRequest({
      method: 'GET',
      reqPath: `/api/profit-intelligence/history/${createdLogIds[0]}`,
      headers: { Authorization: `Bearer ${farmerA.token}` }
    });
    assert.equal(ownerItem.status, 200);

    const adminItem = await makeRequest({
      method: 'GET',
      reqPath: `/api/profit-intelligence/history/${createdLogIds[0]}`,
      headers: { Authorization: `Bearer ${admin.token}` }
    });
    assert.equal(adminItem.status, 200);
    console.log('  ✓ Cross-farmer history access blocked (403); owner & admin access verified\n');

    console.log('====================================================================');
    console.log(' ALL 12 VERSION 7.0 LOGISTICS & PROFIT INTELLIGENCE TESTS PASSED!   ');
    console.log('====================================================================\n');
  } finally {
    if (createdLogIds.length > 0) {
      await ProfitAnalysisLog.deleteMany({ _id: { $in: createdLogIds } });
    }
    if (server) server.close();
    await mongoose.connection.close();
  }
}

runV7Tests().catch((err) => {
  console.error('\n❌ V7 Profit Intelligence Test Failed:', err);
  process.exit(1);
});
