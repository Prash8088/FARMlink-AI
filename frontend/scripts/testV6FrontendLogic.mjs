import assert from 'node:assert/strict';
import { calculateGrossRevenueComparison } from '../src/utils/revenueEstimator.js';

console.log('Running V6.0 Frontend Logic & Revenue Estimator Unit Checks...');

// 1. Block calculation if price unit is NOT explicitly confirmed
const unconfirmed = calculateGrossRevenueComparison({
  quantity: 20,
  quantityUnit: 'quintal',
  unitConfirmed: false,
  currentPricePerQuintal: 1000,
  predictedPricePerQuintal: 1150
});
assert.equal(unconfirmed.ready, false);

// 2. Quintal gross revenue math
const qtlRes = calculateGrossRevenueComparison({
  quantity: 25,
  quantityUnit: 'quintal',
  unitConfirmed: true,
  currentPricePerQuintal: 1000,
  predictedPricePerQuintal: 1200,
  lowerPricePerQuintal: 900,
  upperPricePerQuintal: 1500
});
assert.equal(qtlRes.ready, true);
assert.equal(qtlRes.quantityInQuintals, 25);
assert.equal(qtlRes.currentGrossRevenue, 25000);
assert.equal(qtlRes.predictedGrossRevenue, 30000);
assert.equal(qtlRes.revenueDifference, 5000);
assert.equal(qtlRes.revenueDifferencePct, 20);
assert.equal(qtlRes.lowerGrossRevenue, 22500);
assert.equal(qtlRes.upperGrossRevenue, 37500);

// 3. Kg conversion (500 kg = 5 quintals)
const kgRes = calculateGrossRevenueComparison({
  quantity: 500,
  quantityUnit: 'kg',
  unitConfirmed: true,
  currentPricePerQuintal: 2000,
  predictedPricePerQuintal: 1800
});
assert.equal(kgRes.ready, true);
assert.equal(kgRes.quantityInQuintals, 5);
assert.equal(kgRes.currentGrossRevenue, 10000);
assert.equal(kgRes.predictedGrossRevenue, 9000);
assert.equal(kgRes.revenueDifference, -1000);

// 4. Reject invalid/zero quantities
const zeroRes = calculateGrossRevenueComparison({
  quantity: 0,
  quantityUnit: 'quintal',
  unitConfirmed: true,
  currentPricePerQuintal: 1000,
  predictedPricePerQuintal: 1100
});
assert.equal(zeroRes.ready, false);

console.log('✓ All 4 V6.0 frontend revenue estimation assertions passed!');
