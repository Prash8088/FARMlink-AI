const http = require('http');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const app = require('../server');
const User = require('../models/User');
const { Product } = require('../models/Product');
const { BuyerPreference } = require('../models/BuyerPreference');
const { BuyerMatchLog } = require('../models/BuyerMatchLog');

const TEST_PORT = 5088;
let server;

function makeRequest({ method, path, headers = {}, body = null }) {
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
        path,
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
          } catch (e) {
            parsed = responseBody;
          }
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        });
      }
    );

    req.on('error', (err) => reject(err));
    if (dataString) req.write(dataString);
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

async function runMatchingTests() {
  console.log('\n======================================================');
  console.log(' Starting FARMlink AI V5.0 AI Buyer Matching Tests    ');
  console.log('======================================================\n');

  let testProduct = null;

  try {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(TEST_PORT, resolve));
    if (mongoose.connection.readyState !== 1) {
      await new Promise((resolve) => mongoose.connection.once('open', resolve));
    }

    console.log('Test 1: Authenticate Farmer A, Farmer B, Buyer A, and Admin');
    const farmerA = await loginUser('farmer.ramesh@farmlink.ai', 'Password123!');
    const farmerB = await loginUser('farmer.kavita@farmlink.ai', 'Password123!');
    const buyerA = await loginUser('buyer.ananya@farmlink.ai', 'Password123!');
    const admin = await loginUser('admin@farmlink.ai', 'Admin@FarmLink2026!');

    // Create/ensure mismatched Buyer B in Tamil Nadu seeking Spices (low quantity/price)
    const buyerBEmail = 'buyer.chennai.spices@farmlink.ai';
    let buyerBUser = await User.findOne({ email: buyerBEmail });
    if (!buyerBUser) {
      const salt = await bcrypt.genSalt(12);
      const hash = await bcrypt.hash('Password123!', salt);
      buyerBUser = await User.create({
        fullName: 'Karthik Spice House',
        email: buyerBEmail,
        phone: '+919800112233',
        passwordHash: hash,
        role: 'buyer',
        state: 'Tamil Nadu',
        district: 'Chennai',
        village: 'Koyambedu',
        address: 'Shop 19, Koyambedu Spice Market',
        buyerDetails: {
          businessName: 'South Spice Exporters',
          businessType: 'Agricultural Exporter',
          requiredCategories: ['Spices & Condiments']
        },
        isActive: true,
        isVerified: true
      });
    }
    const buyerB = await loginUser(buyerBEmail, 'Password123!');
    console.log('  ✓ Users authenticated successfully\n');

    console.log('Test 2: Check Matching Engine Health (GET /api/matching/health)');
    const healthRes = await makeRequest({
      method: 'GET',
      path: '/api/matching/health',
      headers: { Authorization: `Bearer ${farmerA.token}` }
    });
    if (healthRes.status !== 200 || !healthRes.data.success) {
      throw new Error(`Health check failed: ${JSON.stringify(healthRes.data)}`);
    }
    const aiHealth = healthRes.data.data.aiService;
    console.log(`  ✓ Node Orchestrator healthy; FastAPI AI available=${aiHealth.available}, modelLoaded=${aiHealth.modelLoaded}\n`);

    console.log('Test 3: Configure Buyer A & Buyer B Sourcing Preferences (PUT /api/matching/preferences)');
    const prefResA = await makeRequest({
      method: 'PUT',
      path: '/api/matching/preferences',
      headers: { Authorization: `Bearer ${buyerA.token}` },
      body: {
        preferredCategories: ['Grains & Cereals', 'Pulses & Lentils'],
        preferredCrops: ['Organic Sharbati Wheat', 'Wheat'],
        preferredGrades: ['Grade A (Premium)', 'Grade B (Standard)'],
        preferredUnit: 'quintal',
        minQuantity: 20,
        maxQuantity: 100,
        maxPricePerUnit: 3500,
        preferredStates: ['Gujarat', 'Madhya Pradesh', 'Maharashtra'],
        maxDistanceKm: 900,
        isActivelySourcing: true
      }
    });
    if (prefResA.status !== 200 || prefResA.data.data.maxPricePerQuintal !== 3500) {
      throw new Error(`Buyer A preference save failed: ${JSON.stringify(prefResA.data)}`);
    }

    // Configure Buyer B in kg to also test unit normalization (e.g., max 500 kg = 5 quintals, ₹18/kg = ₹1800/quintal)
    const prefResB = await makeRequest({
      method: 'PUT',
      path: '/api/matching/preferences',
      headers: { Authorization: `Bearer ${buyerB.token}` },
      body: {
        preferredCategories: ['Spices & Condiments'],
        preferredCrops: ['Turmeric'],
        preferredGrades: ['Grade B (Standard)'],
        preferredUnit: 'kg',
        minQuantity: 100,
        maxQuantity: 500,
        maxPricePerUnit: 18,
        preferredStates: ['Tamil Nadu'],
        maxDistanceKm: 250,
        isActivelySourcing: true
      }
    });
    if (prefResB.status !== 200 || prefResB.data.data.maxQuantityQuintals !== 5 || prefResB.data.data.maxPricePerQuintal !== 1800) {
      throw new Error(`Unit normalization failed for Buyer B: ${JSON.stringify(prefResB.data)}`);
    }
    console.log('  ✓ Buyer preferences persisted & kg-to-quintal normalization verified (500 kg = 5 qtl, ₹18/kg = ₹1800/qtl)\n');

    console.log('Test 4: Farmer Ramesh creates wheat listing & queries AI Matched Buyers');
    testProduct = await Product.create({
      farmerId: farmerA.user._id,
      cropName: 'Organic Sharbati Wheat',
      category: 'Grains & Cereals',
      description: 'Premium grade freshly harvested organic wheat from Mehsana.',
      images: ['https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?w=800'],
      quantity: 50,
      unit: 'quintal',
      pricePerUnit: 3100,
      qualityGrade: 'Grade A (Premium)',
      harvestDate: new Date(),
      pickupLocation: 'Kadi Grain Mandi',
      state: 'Gujarat',
      district: 'Mehsana',
      village: 'Kadi',
      status: 'available',
      isActive: true
    });

    const matchBuyersRes = await makeRequest({
      method: 'GET',
      path: `/api/matching/buyers/for-product/${testProduct._id}?topK=10`,
      headers: { Authorization: `Bearer ${farmerA.token}` }
    });
    if (matchBuyersRes.status !== 200 || !matchBuyersRes.data.success) {
      throw new Error(`Match buyers failed: ${JSON.stringify(matchBuyersRes.data)}`);
    }
    const { scoringMode, modelVersion, matches } = matchBuyersRes.data.data;
    const matchA = matches.find((m) => m.buyerId === buyerA.user._id.toString());
    const matchB = matches.find((m) => m.buyerId === buyerB.user._id.toString());
    if (!matchA || !matchB) {
      throw new Error('Expected both Buyer A and Buyer B in ranked results');
    }
    if (matchA.matchScore <= matchB.matchScore) {
      throw new Error(`Expected Buyer A (${matchA.matchScore}) > Buyer B (${matchB.matchScore})`);
    }
    console.log(`  ✓ Scoring Mode: ${scoringMode} (${modelVersion})`);
    console.log(`  ✓ Buyer A (${matchA.businessName}) ranked higher: ${matchA.matchScore}% (${matchA.tier})`);
    console.log(`  ✓ Buyer B (${matchB.businessName}) scored lower: ${matchB.matchScore}% (${matchB.tier})`);
    console.log(`  ✓ Reasons sample: ${matchA.matchReasons.join(' | ')}\n`);

    console.log('Test 5: Authorization Guards - Cross-Farmer & Buyer access rejected (403)');
    const crossFarmerRes = await makeRequest({
      method: 'GET',
      path: `/api/matching/buyers/for-product/${testProduct._id}`,
      headers: { Authorization: `Bearer ${farmerB.token}` }
    });
    const buyerForbiddenRes = await makeRequest({
      method: 'GET',
      path: `/api/matching/buyers/for-product/${testProduct._id}`,
      headers: { Authorization: `Bearer ${buyerA.token}` }
    });
    if (crossFarmerRes.status !== 403 || buyerForbiddenRes.status !== 403) {
      throw new Error(`Expected 403 guards, got crossFarmer=${crossFarmerRes.status}, buyer=${buyerForbiddenRes.status}`);
    }
    console.log('  ✓ Cross-farmer and non-farmer access properly rejected with 403 Forbidden\n');

    console.log('Test 6: Reverse Matching - Buyer A gets AI Recommended Products (GET /api/matching/products/for-buyer)');
    const recProdRes = await makeRequest({
      method: 'GET',
      path: '/api/matching/products/for-buyer?topK=10',
      headers: { Authorization: `Bearer ${buyerA.token}` }
    });
    if (recProdRes.status !== 200 || !recProdRes.data.data.matches?.length) {
      throw new Error(`Recommended products failed: ${JSON.stringify(recProdRes.data)}`);
    }
    const foundWheat = recProdRes.data.data.matches.find((p) => p.productId === testProduct._id.toString());
    if (!foundWheat) {
      throw new Error('Newly created wheat listing was not returned in Buyer A recommendations');
    }
    console.log(`  ✓ Buyer A received ${recProdRes.data.data.matches.length} ranked crop recommendations (Wheat score: ${foundWheat.matchScore}%)\n`);

    console.log('Test 7: Match Feedback Logging (POST /api/matching/feedback)');
    const fbRes = await makeRequest({
      method: 'POST',
      path: '/api/matching/feedback',
      headers: { Authorization: `Bearer ${farmerA.token}` },
      body: {
        productId: testProduct._id,
        buyerId: buyerA.user._id,
        action: 'SHORTLISTED',
        matchScore: matchA.matchScore,
        predictedConversionProb: matchA.predictedConversionProb,
        scoringMode
      }
    });
    if (fbRes.status !== 201) {
      throw new Error(`Feedback logging failed: ${JSON.stringify(fbRes.data)}`);
    }

    const reQueryRes = await makeRequest({
      method: 'GET',
      path: `/api/matching/buyers/for-product/${testProduct._id}`,
      headers: { Authorization: `Bearer ${farmerA.token}` }
    });
    const updatedA = reQueryRes.data.data.matches.find((m) => m.buyerId === buyerA.user._id.toString());
    if (updatedA?.feedbackAction !== 'SHORTLISTED') {
      throw new Error(`Expected feedbackAction=SHORTLISTED, got ${updatedA?.feedbackAction}`);
    }
    console.log('  ✓ Feedback SHORTLISTED saved and surfaced on subsequent buyer ranking\n');

    console.log('Test 8: Admin triggers Scikit-learn model retrain (POST /api/matching/admin/retrain)');
    const retrainRes = await makeRequest({
      method: 'POST',
      path: '/api/matching/admin/retrain',
      headers: { Authorization: `Bearer ${admin.token}` }
    });
    if (retrainRes.status !== 200) {
      throw new Error(`Model retrain failed: ${JSON.stringify(retrainRes.data)}`);
    }
    const meta = retrainRes.data.data.aiServiceResponse?.metadata;
    console.log(`  ✓ Retrained with ${retrainRes.data.data.realOrdersUsed} live orders; Val Accuracy=${meta?.validationAccuracy}, AUC=${meta?.validationRocAuc}\n`);

    // Cleanup temporary test listing & log
    await BuyerMatchLog.deleteMany({ productId: testProduct._id });
    await Product.findByIdAndDelete(testProduct._id);

    console.log('======================================================');
    console.log(' ALL 8 VERSION 5.0 AI BUYER MATCHING TESTS PASSED!    ');
    console.log('======================================================\n');

    server.close();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ V5.0 Matching Test Error:', err.message);
    if (err.stack) console.error(err.stack);
    if (testProduct?._id) {
      await BuyerMatchLog.deleteMany({ productId: testProduct._id }).catch(() => {});
      await Product.findByIdAndDelete(testProduct._id).catch(() => {});
    }
    if (server) server.close();
    process.exit(1);
  }
}

runMatchingTests();
