# FARMlink AI V7.0 – Smart Logistics Optimization & Farmer Profit Intelligence Architecture

## 1. Objective & Design Philosophy

FARMlink AI V7.0 is a deterministic financial and logistics decision-support module connecting **V6.1 Crop Price Forecasting** and **V4 Integrated Logistics** so farmers can evaluate where selling and shipping their harvest yields the highest **estimated net profit** rather than chasing the highest raw headline price.

Financial integrity takes precedence over impressive visuals:
- Units (`kg`, `quintal`, `ton`) are validated and normalized to standardized **quintals (100 kg)** before multiplying prices.
- Missing transport costs are flagged explicitly (`transportCostMissing: true`) and **never treated as `₹0`**.
- Unresolved farm or mandi coordinates return an honest `route.available = false` status instead of fabricating road distances.
- Highest-headline selling price markets with high freight expenses are transparently ranked below closer or lower-freight markets with higher net profit.

---

## 2. Explicit Distinction of Financial & Logistics Data Types

To prevent confusion between advisory estimates and binding contractual numbers, V7.0 strictly labels and separates seven distinct concepts:

| Term | Meaning in FARMlink AI | Binding? | Source |
|---|---|---|---|
| **Historical Market Price** | Observed AGMARKNET weekly median modal price (`₹/quintal` convention, dataset ending `2025-11-03` for weekly mandis / `2026-04-18` overall). | Historical Reference | `weekly_market_prices.parquet` |
| **Predicted Market Price** | V6.1 `HistGBR_PerCrop_L1_Spatial` ML forecast + 80% conformal empirical interval for the next observed market week (`~7–9d` avg gap). | Advisory Estimate | FastAPI `/api/v1/price-prediction/predict` |
| **Actual Transporter Quotation** | Price quoted directly by a registered V4 carrier (`quotedPrice + additionalCharges`) for a farmer's specific `TransportRequest`. | Binding Offer (`PENDING` / `ACCEPTED`) | MongoDB `TransportQuotation` |
| **Estimated Transport Expense** | Fallback benchmark calculated using V4 regional road rate `max(distanceKm × 0.35 × qtyQuintals, 1200)` when no actual quote exists. | Non-Binding Estimate | `profitIntelligenceService.js` + `routingService.js` |
| **Confirmed Expense** | Freight or handling expenses explicitly entered by the farmer or locked via an accepted V4 quotation. | User / Contract Confirmed | Farmer input or `TransportQuotation` (`ACCEPTED`) |
| **Estimated Net Profit** | `Estimated Gross Revenue - (Transport Expense + Loading + Other Recorded Expenses)`. | Advisory Estimate | `ProfitIntelligenceService` |
| **Actual Realized Profit** | True profit realized after physical weighing, final auction settlement, and deduction of actual APMC commissions, spoilage, and paid freight bills. | Post-Settlement Outcome | Outside platform forecast scope |

---

## 3. Core Formulas & Unit Normalization

### A. Quantity & Price Normalization
- `1 quintal = 100 kg`, `1 metric ton = 10 quintals`.
- `normalizedQuantityQuintals = quantity * (unit === 'kg' ? 0.01 : unit === 'ton' ? 10 : 1)`
- `sellingPricePerQuintal = rawPrice * (priceUnit === 'kg' ? 100 : priceUnit === 'ton' ? 0.1 : 1)`

### B. Profit Calculation (`calculateProfit`)
- `grossRevenue = normalizedQuantityQuintals * sellingPricePerQuintal`
- `recordedNonTransportExpenses = loadingCost + otherExpenses`
- If `transportCost` is explicitly provided (`>= 0`):
  - `totalExpenses = transportCost + recordedNonTransportExpenses`
  - `estimatedNetProfit = grossRevenue - totalExpenses`
  - `profitPerQuintal = estimatedNetProfit / normalizedQuantityQuintals` (guarded against `<= 0`)
- If `transportCost` is missing (`null`/`undefined`/`""`):
  - `totalExpenses = null`, `estimatedNetProfit = null`, `profitPerQuintal = null`
  - `preTransportMargin = grossRevenue - recordedNonTransportExpenses`
  - `hasCompleteExpenses = false` (explicitly prevents silent `₹0` assumption)

---

## 4. Optimization & Screening Methodology

### Step 1: Market Eligibility & Net-Profit Comparison (`compareMarketsForProfit`)
1. Pulls Karnataka market forecasts from V6.1 `/api/v1/price-prediction/compare-markets` (or explicitly provided `manualMarketCandidates` when FastAPI is unavailable).
2. Excludes markets lacking a valid prediction (`supportsPrediction === false`) into `excludedMarkets`.
3. Resolves farm-to-mandi route strictly via `estimateStrictRoute` (OSRM road route or verified Haversine × `1.28` highway curvature). Unresolved coordinates are excluded rather than fabricated.
4. Resolves transport expense priority:
   1. Farmer-supplied explicit market transport cost (`USER_SUPPLIED`)
   2. Actual active V4 `TransportQuotation` on a linked `TransportRequest` (`ACTUAL_TRANSPORTER_QUOTATION`)
   3. V4 baseline freight rate over verified `distanceKm` (`ESTIMATED_V4_FREIGHT_MODEL`)
5. Ranks comparable markets strictly by `estimatedNetProfit` descending (tie-breakers: higher reliability tier → shorter distance → alphabetical market name).

### Step 2: Smart Transporter Screening (`compareTransportersForLogistics`)
Screens both actual V4 quotations (`TransportQuotation`) and registered `TransporterProfile` fleets against five non-negotiable criteria:
1. Payload capacity ≥ shipment weight (`capacityInQuintals >= normalizedQuantityQuintals`)
2. Carrier availability (`isAvailable === true` and active quote status)
3. Vehicle type & refrigeration compliance (`requiredVehicleType`, `specialHandling`)
4. Valid verified route / service corridor coverage
5. Lowest total valid freight cost (prioritizing binding V4 quotations over benchmark fleet estimates).

### Step 3: Joint Net-Profit Optimization (`optimizeLogisticsAndProfit`)
Evaluates every eligible `(Market × Eligible Transporter)` combination, computes exact net profit, verifies OSRM/verified Leaflet route geometry (`waypoints`) for the #1 winning plan, flags equal-profit ties cleanly, and returns a plain-English explanation plus explicit data limitations.

---

## 5. Module & Database Map

- **Models**: `backend/models/ProfitAnalysisLog.js` (opt-in snapshot archive via `saveToHistory: true`)
- **Services**:
  - `backend/services/profitIntelligenceService.js`
  - `backend/services/routingService.js` (`INDIAN_LOCATIONS` expanded to all Karnataka districts/mandis + `tryResolveKnownCoordinates` + `estimateStrictRoute`)
- **Controllers & Routes**: `backend/controllers/profitIntelligenceController.js`, `backend/routes/profitIntelligenceRoutes.js` (`/api/profit-intelligence/*`)
- **Frontend**: `frontend/src/pages/farmer/FarmerProfitIntelligencePage.jsx` + `frontend/src/components/profitIntelligence/*` + `frontend/src/services/profitIntelligenceService.js` (reusing V4 `TransportRouteMap.jsx`).
