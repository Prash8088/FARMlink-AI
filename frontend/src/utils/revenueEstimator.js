/**
 * Computes farmer gross revenue comparison strictly when the user has confirmed
 * alignment with the market price unit (AGMARKNET convention: INR per Quintal = 100 kg).
 */
export function calculateGrossRevenueComparison({
  quantity,
  quantityUnit = 'quintal',
  unitConfirmed = false,
  currentPricePerQuintal,
  predictedPricePerQuintal,
  lowerPricePerQuintal = null,
  upperPricePerQuintal = null
}) {
  if (!unitConfirmed) {
    return {
      ready: false,
      reason: 'Confirm the price unit (INR/quintal = 100 kg) before viewing quantity-based estimates.'
    };
  }

  const numericQty = Number(quantity);
  const currPrice = Number(currentPricePerQuintal);
  const predPrice = Number(predictedPricePerQuintal);

  if (!Number.isFinite(numericQty) || numericQty <= 0) {
    return {
      ready: false,
      reason: 'Enter a positive expected harvest quantity.'
    };
  }
  if (!Number.isFinite(currPrice) || currPrice <= 0 || !Number.isFinite(predPrice) || predPrice <= 0) {
    return {
      ready: false,
      reason: 'Valid historical and predicted prices are required.'
    };
  }

  // Convert farmer quantity to quintals (1 quintal = 100 kg, 1 ton = 10 quintals)
  const unitFactor =
    quantityUnit === 'kg' ? 0.01 : quantityUnit === 'ton' ? 10 : 1;
  const quantityInQuintals = Number((numericQty * unitFactor).toFixed(4));

  const currentGrossRevenue = Math.round(quantityInQuintals * currPrice);
  const predictedGrossRevenue = Math.round(quantityInQuintals * predPrice);
  const revenueDifference = predictedGrossRevenue - currentGrossRevenue;
  const revenueDifferencePct =
    currentGrossRevenue > 0
      ? Number(((revenueDifference / currentGrossRevenue) * 100).toFixed(2))
      : 0;

  const lowerGrossRevenue =
    lowerPricePerQuintal && Number(lowerPricePerQuintal) > 0
      ? Math.round(quantityInQuintals * Number(lowerPricePerQuintal))
      : null;
  const upperGrossRevenue =
    upperPricePerQuintal && Number(upperPricePerQuintal) > 0
      ? Math.round(quantityInQuintals * Number(upperPricePerQuintal))
      : null;

  return {
    ready: true,
    quantityInQuintals,
    currentGrossRevenue,
    predictedGrossRevenue,
    revenueDifference,
    revenueDifferencePct,
    lowerGrossRevenue,
    upperGrossRevenue
  };
}
