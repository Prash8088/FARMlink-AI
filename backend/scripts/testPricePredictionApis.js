const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const app = require('../server');
const pricePredictionService = require('../services/pricePredictionService');

const TEST_PORT = 5089;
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
  if (res.status !== 200 || !token) {
    throw new Error(`Login failed for ${email}: ${JSON.stringify(res.data)}`);
  }
  return token;
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

async function runTests() {
  console.log('\n==============================================================');
  console.log(' Starting FARMlink AI V6.0 Crop Price Prediction Backend Tests');
  console.log('==============================================================\n');

  try {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(TEST_PORT, resolve));
    if (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => mongoose.connection.once('open', resolve));
    }

    console.log('Test 1: Authenticate Farmer, Buyer, and Admin');
    const farmerToken = await loginUser('farmer.ramesh@farmlink.ai', 'Password123!');
    const buyerToken = await loginUser('buyer.ananya@farmlink.ai', 'Password123!');
    const adminToken = await loginUser('admin@farmlink.ai', 'Admin@FarmLink2026!');
    console.log('  ✓ Authenticated all roles\n');

    console.log('Test 2: Reject unauthenticated access (401 Unauthorized)');
    const unauth = await makeRequest({ method: 'GET', reqPath: '/api/price-prediction/markets' });
    assert(unauth.status === 401, `Expected 401, got ${unauth.status}`);
    console.log('  ✓ Unauthenticated access rejected with 401\n');

    console.log('Test 3: Price prediction service health & supported markets');
    const healthRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/price-prediction/health',
      headers: { Authorization: `Bearer ${farmerToken}` }
    });
    assert(healthRes.status === 200 && healthRes.data.success, 'Health failed');
    assert(healthRes.data.data.aiService?.available === true, 'FastAPI V6 health unavailable');

    const marketsRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/price-prediction/markets?crop=Tomato',
      headers: { Authorization: `Bearer ${farmerToken}` }
    });
    assert(marketsRes.status === 200 && marketsRes.data.data.totalMarkets >= 10, 'Expected Tomato markets');
    console.log(`  ✓ Retrieved ${marketsRes.data.data.totalMarkets} supervised Tomato markets\n`);

    console.log('Test 4: Retrieve historical price series & validate input errors');
    const histRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/price-prediction/history?crop=Potato&market=Hassan&limit=24',
      headers: { Authorization: `Bearer ${buyerToken}` }
    });
    assert(histRes.status === 200 && histRes.data.data.returnedRecords === 24, 'Expected 24 history points');

    const badHist = await makeRequest({
      method: 'GET',
      reqPath: '/api/price-prediction/history?crop=Wheat&market=Hassan',
      headers: { Authorization: `Bearer ${farmerToken}` }
    });
    assert(badHist.status === 422, `Expected 422 for Wheat, got ${badHist.status}`);
    console.log('  ✓ History returned for Potato/Hassan; invalid crop rejected (422)\n');

    console.log('Test 5: Predict crop price & validate uncertainty bounds / freshness warning');
    const predRes = await makeRequest({
      method: 'POST',
      reqPath: '/api/price-prediction/predict',
      headers: { Authorization: `Bearer ${farmerToken}` },
      body: { crop: 'Tomato', market: 'Kolar', horizonDays: 7 }
    });
    assert(predRes.status === 200, `Expected 200, got ${predRes.status}: ${JSON.stringify(predRes.data)}`);
    const pData = predRes.data.data;
    assert(pData.lowerEstimate <= pData.predictedPrice && pData.predictedPrice <= pData.upperEstimate, 'Invalid interval ordering');
    assert(['High', 'Moderate', 'Low'].includes(pData.reliabilityCategory), 'Invalid reliability tier');
    assert(pData.priceUnitConfirmedInDatasetSchema === false, 'Unit schema confirmation flag mismatch');
    console.log(`  ✓ Forecast Tomato/Kolar: ₹${pData.predictedPrice} [₹${pData.lowerEstimate} - ₹${pData.upperEstimate}] (${pData.reliabilityCategory})\n`);

    console.log('Test 6: Reject unsupported horizon & non-existent market');
    const badHorizon = await makeRequest({
      method: 'POST',
      reqPath: '/api/price-prediction/predict',
      headers: { Authorization: `Bearer ${farmerToken}` },
      body: { crop: 'Onion', market: 'Bangalore', horizonDays: 45 }
    });
    assert(badHorizon.status === 422, `Expected 422 for 45-day horizon, got ${badHorizon.status}`);

    const badMkt = await makeRequest({
      method: 'POST',
      reqPath: '/api/price-prediction/predict',
      headers: { Authorization: `Bearer ${farmerToken}` },
      body: { crop: 'Onion', market: 'InvalidMandi123', horizonDays: 7 }
    });
    assert(badMkt.status === 404, `Expected 404 for unknown market, got ${badMkt.status}`);
    console.log('  ✓ Invalid horizon (422) & invalid market (404) handled safely\n');

    console.log('Test 7: Market comparison & safe evaluation metrics endpoints');
    const cmpRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/price-prediction/compare-markets?crop=Onion&limit=10',
      headers: { Authorization: `Bearer ${farmerToken}` }
    });
    assert(cmpRes.status === 200 && cmpRes.data.data.markets.length > 0, 'Market comparison failed');

    const metRes = await makeRequest({
      method: 'GET',
      reqPath: '/api/price-prediction/metrics',
      headers: { Authorization: `Bearer ${farmerToken}` }
    });
    assert(metRes.status === 200 && metRes.data.data.overallMetrics, 'Metrics endpoint failed');
    console.log('  ✓ Market comparison and evaluation metrics retrieved cleanly\n');

    console.log('Test 8: Admin-only retrain protection (403 Forbidden for Farmer/Buyer)');
    const farmerRetrain = await makeRequest({
      method: 'POST',
      reqPath: '/api/price-prediction/admin/retrain',
      headers: { Authorization: `Bearer ${farmerToken}` },
      body: {}
    });
    assert(farmerRetrain.status === 403, `Expected 403 for farmer retrain, got ${farmerRetrain.status}`);

    const buyerRetrain = await makeRequest({
      method: 'POST',
      reqPath: '/api/price-prediction/admin/retrain',
      headers: { Authorization: `Bearer ${buyerToken}` },
      body: {}
    });
    assert(buyerRetrain.status === 403, `Expected 403 for buyer retrain, got ${buyerRetrain.status}`);
    assert(typeof adminToken === 'string' && adminToken.length > 10, 'Admin token check');
    console.log('  ✓ Non-admin retrain attempts blocked with 403 Forbidden\n');

    console.log('Test 9: Service graceful degradation when FastAPI endpoint returns 503/unreachable');
    const origFetch = global.fetch;
    global.fetch = async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:8000');
    };
    try {
      pricePredictionService.clearCache();
      let caught = null;
      try {
        await pricePredictionService.predictPrice({ crop: 'Tomato', market: 'Kolar', horizonDays: 7 });
      } catch (e) {
        caught = e;
      }
      assert(caught && caught.statusCode === 503, 'Expected 503 when AI service unavailable');
    } finally {
      global.fetch = origFetch;
      pricePredictionService.clearCache();
    }
    console.log('  ✓ Service unavailable error sanitized cleanly to HTTP 503\n');

    console.log('==============================================================');
    console.log(' ALL 9 VERSION 6.0 PRICE PREDICTION BACKEND TESTS PASSED!     ');
    console.log('==============================================================\n');
  } finally {
    if (server) server.close();
    await mongoose.connection.close();
  }
}

runTests().catch((err) => {
  console.error('\n❌ V6 Price Prediction Test Failed:', err);
  process.exit(1);
});
