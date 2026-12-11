# FARMlink AI – Intelligent Agricultural Marketplace
## Version 8.0: Final System Integration, Security Hardening & Production Deployment

[![Node.js](https://img.shields.io/badge/Node.js-20.x-green.svg)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express-4.21-lightgrey.svg)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas%20%2F%20Local-green.svg)](https://www.mongodb.com/)
[![Python](https://img.shields.io/badge/Python-3.12-blue.svg)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-teal.svg)](https://fastapi.tiangolo.com/)
[![Scikit-Learn](https://img.shields.io/badge/Scikit--Learn-HistGBR%20%2B%20Conformal-orange.svg)](https://scikit-learn.org/)
[![Solidity](https://img.shields.io/badge/Solidity-0.8.20-blue.svg)](https://soliditylang.org/)
[![Hardhat](https://img.shields.io/badge/Hardhat-2.22-yellow.svg)](https://hardhat.org/)
[![Ethers.js](https://img.shields.io/badge/Ethers.js-6.13-navy.svg)](https://docs.ethers.org/)
[![Leaflet](https://img.shields.io/badge/Leaflet-1.9-green.svg)](https://leafletjs.com/)
[![OpenStreetMap](https://img.shields.io/badge/OpenStreetMap-OSRM-orange.svg)](https://www.openstreetmap.org/)
[![React](https://img.shields.io/badge/React-18.3-blue.svg)](https://react.dev/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind-3.4-teal.svg)](https://tailwindcss.com/)
[![Vite](https://img.shields.io/badge/Vite-6.0-purple.svg)](https://vitejs.dev/)
[![Version](https://img.shields.io/badge/FARMlink%20AI-v8.0.0-emerald.svg)](https://github.com)

---

### 1. Project Overview

**FARMlink AI** is a production-style, intelligent agricultural technology platform connecting Indian farmers directly with commercial bulk buyers and certified logistics transporters on one unified platform.

By eliminating predatory middlemen, FARMlink AI restores price transparency, guarantees origin provenance for buyers, and optimizes freight transport directly from farm gates.

- **Version 1 (Completed)**: Core Foundation, Authentication (JWT in HTTP-only Cookie + Bearer), Role-Based Access Control (`farmer`, `buyer`, `transporter`, `admin`), User Profile Management, and 4 Role Dashboards.
- **Version 2 (Completed)**: **Farmer Marketplace Module** — enables authenticated farmers to create, publish, manage, edit, stock-control, and delete agricultural produce listings with multi-image uploads (Cloudinary + local static fallback) and admin directory governance.
- **Version 3 (Completed)**: **Buyer Marketplace, Price Negotiation & Order Management** — enables buyers to discover active produce, submit purchase requests, engage in structured bidirectional price/quantity negotiations with farmers, review complete audit trails, and confirm orders with **atomic stock reservation** and automatic restoration upon cancellation.
- **Version 3.5 (Completed)**: **Blockchain-Based Tamper-Evident Order Records** — introduces an immutable cryptographic audit layer using Ethereum / EVM smart contracts (`FarmLinkOrderRegistry.sol`), RFC 8785 deterministic JSON canonicalization, Keccak-256 hash chains, resilient outbox-pattern event recording, and on-demand cryptographic integrity verification.
- **Version 4.0 (Completed)**: **Integrated Transportation & Logistics Management** — connects verified carriers with confirmed farm transactions, supports multi-vehicle fleet specifications, capacity-constrained matching, competitive transporter quotations, sequential transit tracking with road curvature estimation, OpenStreetMap/Leaflet visualization, and blockchain-audited logistics waybills.
- **Version 5.0 (Completed)**: **AI-Powered Intelligent Buyer Matching Engine** — isolated **Python FastAPI + Scikit-learn** (`GradientBoostingClassifier`) ML microservice paired with Node.js feature orchestration (`BuyerPreference`, `BuyerMatchLog`, unit normalization to quintals, geodesic/OSRM proximity scoring, deterministic fallback, and explainable match reasons) to rank top buyers for farmer produce and top crops for commercial buyers.
- **Version 6.0 (Completed)**: **ML-Based Crop Price Prediction System** — leakage-free **Per-Crop `HistGradientBoostingRegressor` (L1 Median + Conformal Q10/Q90 Uncertainty Intervals)** trained on **46,499** supervised weekly observations from `2002–2025` (derived from `256,345` cleaned Karnataka AGMARKNET daily records spanning **Tomato, Onion, and Potato** across **49 crop-market pairs**), paired with Node `/api/price-prediction/*` gateway APIs, historical vs. forecast SVG visualization, unit-gated gross revenue estimator, Karnataka mandi comparison, and explicit data freshness/provenance disclosures.
- **Version 7.0 (Completed)**: **Smart Logistics Optimization & Farmer Profit Intelligence** — unified deterministic decision-support module combining V6.1 market forecasts with V4 route distances (`OSRM` / Karnataka district/mandi road curvature estimation), payload-constrained transporter selection, unit-normalized net-profit ranking, Leaflet route visualization, opt-in `ProfitAnalysisLog` snapshot history, and resilient offline fallback (`V7_ARCHITECTURE.md`).
- **Version 8.0 (Production Release)**: **Final System Integration, Security Hardening & Cloud Deployment Preparation** — strict NoSQL operator sanitization (`sanitizeRequest`), regex escaping (`escapeRegex`), sort-field allow-listing, production `JWT_SECRET` enforcement, proxy-aware rate limiting (`trust proxy`), cross-origin cookie/CORS controls (`COOKIE_SAME_SITE`, `CLIENT_URLS`, `AI_ALLOWED_ORIGINS`), multi-network Hardhat testnet support (Sepolia & Polygon Amoy), React `ErrorBoundary`, chunk-split Vite build (`manualChunks`), SPA rewrites (`frontend/vercel.json`), Render blueprint (`render.yaml`), full cloud guide (`DEPLOYMENT.md`), and end-to-end 4-role integration tests (`testE2EV8Integration.js`).

---

### 2. Technology Stack

- **AI & Machine Learning Microservice (`ai-service/`)**:
  - Python 3.12 + **FastAPI** + Uvicorn ASGI server
  - **V5.0 Buyer Matching**: **Scikit-learn** `GradientBoostingClassifier`, Pandas, NumPy, Joblib, Pydantic v2 with 11-feature compatibility vector and deterministic Node.js heuristic fallback
  - **V6.0 Crop Price Prediction**: Per-crop **Scikit-learn** `HistGradientBoostingRegressor` (L1 median point forecast on log-ratio `log(target_price / current_price)` + `quantile=0.10/0.90` conformal intervals), strictly causal lag/rolling/seasonal feature pipeline (`price_features.py`), trained & evaluated chronologically on real Karnataka AGMARKNET Parquet datasets (`ai-service/data/processed/`)

- **Smart Contracts & Blockchain**:
  - Solidity `0.8.20` with optimizer enabled
  - Hardhat `2.22` development environment, EVM node, and testing framework
  - Ethers.js `v6.13` provider, signer, and contract integration
  - EVM network support: Local Hardhat (`chainId: 31337`), Polygon, Arbitrum, Ethereum
- **Maps & Geodesic Routing**:
  - OpenStreetMap & Leaflet interactive map rendering
  - OSRM (Open Source Routing Machine) road routing with Indian highway curvature factor fallback (1.28x)
- **Frontend**:
  - React.js 18 with Vite
  - Tailwind CSS 3.4 (Custom agricultural palette)
  - React Router DOM v6
  - Axios with interceptors, credentials & multipart form support
  - Lucide React iconography
- **Backend**:
  - Node.js & Express.js REST API
  - JWT (JSON Web Tokens) with HTTP-only Cookies and Bearer Authorization
  - bcryptjs (12 salt rounds for password hashing)
  - Multer & Cloudinary (dual-mode image storage with local fallback)
  - Express middleware: `helmet`, `morgan`, `cors`, `cookie-parser`, `express-rate-limit`
- **Database**:
  - MongoDB (Local `127.0.0.1:27017` / MongoDB Atlas)
  - Mongoose 8 ODM with embedded schemas, compound indexes, atomic update operators (`$inc`, `$gte`), and text search

---

### 3. Version 3 Features

#### A. Buyer Marketplace (`/marketplace`)
- **Active Produce Feed**: Queries only active, available listings with stock $> 0$.
- **Full-Text & Keyword Search**: Search across crop name, category, description, district, and state.
- **Filter Bar & Detailed Filter Drawer**:
  - Filter by agricultural category (Grains, Pulses, Oilseeds, Vegetables, Fruits, Spices, Cash Crops).
  - Filter by Indian State and District.
  - Filter by Quality Grade (*Grade A Premium, Grade B Standard, Grade C Fair*).
  - Filter by Minimum Available Stock.
  - Filter by Price Range (Min/Max ₹).
- **Multi-Sort Options**: Sort by Newest Listings, Price: Low to High, Price: High to Low, or Largest Available Stock.
- **Marketplace Cards**: Cover photo, quality grade badge, crop name, farmer name, farm location, available stock with unit, asking rate, and instant "View Details & Negotiate" action.

#### B. Product Detail & Purchase Request (`/marketplace/:id`)
- **Multi-Image Photo Gallery**: Carousel and thumbnail selector.
- **Detailed Specifications**: Crop variety, harvest date, pickup hub, quality grade, lot description, and farm provenance.
- **Farmer Profile Card**: Direct provenance details, experience, mandi hub, phone, and email.
- **Interactive Procurement Request Form**:
  - Required quantity input with automatic validation ($Quantity \le AvailableStock$).
  - Offer price per unit (defaults to asking price, editable for negotiation).
  - Live order value calculator: $Quantity \times OfferPrice = TotalAmount$.
  - Delivery location (pre-filled from buyer profile: street address, district, state, pincode).
  - Optional instructions/message to farmer.

#### C. Structured Price & Quantity Negotiation
1. **Initial Bid**: Buyer submits a purchase request with quantity, proposed price per unit, delivery location, and message. Order status initializes to `PENDING` with negotiation status `BUYER_OFFER`.
2. **Farmer Notification & Counter-Offer**: The farmer receives the bid on their dashboard (`/dashboard/farmer/orders`). The farmer can **accept**, **reject**, or submit a **counter-offer** with a revised price, quantity, and justification message (`POST /api/orders/:id/offers`). Order status moves to `NEGOTIATING`.
3. **Buyer Counter-Offer**: The buyer can review the farmer's proposal and either accept, reject, or submit a counter-counter offer.
4. **Negotiation Audit Timeline**: Every offer and counter-offer is preserved in the order's `offers` array with sender ID, role, price, quantity, timestamp, and status.
5. **Mutual Agreement**: When either party accepts an offer, the agreed price and agreed quantity are locked into `agreedPrice`, `agreedQuantity`, `totalAmount`, and the order status advances to `ACCEPTED` (`negotiationStatus: 'AGREED'`).
6. **Security & Anti-Self-Acceptance**: Users cannot accept or reject their own offers; only the counterparty can respond. Third-party users receive `403 Forbidden`.

#### D. Atomic Stock Reservation & Order Lifecycle
- **Explicit Buyer Confirmation (`PATCH /api/orders/:id/confirm`)**:
  - An agreed contract is not confirmed until the buyer explicitly confirms it.
  - Uses an atomic check-and-decrement operation:
    ```javascript
    Product.findOneAndUpdate(
      { _id: order.productId, quantity: { $gte: order.agreedQuantity } },
      { $inc: { quantity: -order.agreedQuantity } },
      { new: true }
    );
    ```
  - **Overselling Prevention**: If another order consumed the stock in the meantime, confirmation is safely rejected. If remaining stock hits 0, product availability is toggled to `unavailable`.
  - Order status advances to `CONFIRMED`.
- **Atomic Stock Restoration upon Cancellation (`PATCH /api/orders/:id/cancel`)**:
  - If a `CONFIRMED` order is cancelled by the buyer, farmer, or admin, the reserved stock is atomically restored to the product listing:
    ```javascript
    Product.findByIdAndUpdate(order.productId, {
      $inc: { quantity: order.agreedQuantity },
      status: 'available'
    });
    ```
- **Order Completion (`PATCH /api/orders/:id/complete`)**:
  - Once the consignment is delivered and verified at the warehouse, order status moves to `COMPLETED`.

#### E. Dashboards & Console Extensions
- **Buyer Dashboard (`/dashboard/buyer`)**: Live procurement metrics (Total Orders, In Negotiation, Confirmed, Total Spend), recent purchase orders table, and direct "Browse Marketplace" banner.
- **Buyer Orders Page (`/dashboard/buyer/orders`)**: Filter by status (All, Negotiations, Confirmed, Completed, Cancelled) with direct links to the negotiation thread.
- **Farmer Dashboard (`/dashboard/farmer`)**: Live sales metrics, incoming purchase bids, confirmed orders, and total produce revenue.
- **Farmer Orders Page (`/dashboard/farmer/orders`)**: Dedicated console for incoming purchase requests with quick "Review & Respond" actions.
- **Admin Orders & Audit (`/dashboard/admin/orders`)**: Platform-wide transaction audit, search by `orderNumber`, status filters, and telemetry.

---

### 4. Version 3.5: Blockchain Tamper-Evident Order Records

Version 3.5 introduces enterprise-grade **tamper-evident auditability** through a hybrid Web2/Web3 architecture. While MongoDB stores complete order records and negotiation dialogues, cryptographic hashes of every pivotal order milestone are committed to an immutable Ethereum/EVM smart contract.

```
+-------------------------------------------------------------------------+
|                          FARMlink AI Application                         |
+-------------------------------------------------------------------------+
       |                                                    |
       v (Complete Payload)                                 v (Order Lifecycle Events)
+-----------------------+                         +-----------------------------+
|    MongoDB Database   |                         |  orderAuditService.js       |
|  - Users              |                         |  - RFC 8785 Canonical JSON  |
|  - Products           |                         |  - Keccak-256 Hash Chains   |
|  - Orders             |                         |  - Outbox Pattern (PENDING) |
|  - OrderAudit Records |                         +-----------------------------+
+-----------------------+                                        |
       ^                                                         v
       | (Recompute & Validate Hashes)            +-----------------------------+
       +------------------------------------------|  FarmLinkOrderRegistry.sol  |
                 Tamper Verification              |  - Sequential Sequence Check|
                 - VERIFIED                       |  - Previous Hash Validation |
                 - TAMPERED                       |  - Immutable Event Logs     |
                 - INCOMPLETE                     +-----------------------------+
```

#### A. Smart Contract Design (`FarmLinkOrderRegistry.sol`)
Located at `blockchain/contracts/FarmLinkOrderRegistry.sol`, compiled with Solidity `0.8.20`:
- **Role-Based Governance**: `owner` (deployer) and `authorizedWriter` (backend relayer wallet) can record order events.
- **Sequential Integrity Guarantee**: Enforces that event sequence numbers start at 1 and advance strictly by +1 with zero gaps (`SequenceMismatch` custom error).
- **Cryptographic Hash Chain Linkage**: The first event (`sequence = 1`) must provide `previousEventHash = bytes32(0)`. All subsequent events must supply `previousEventHash` matching the preceding event's `eventHash` (`PreviousHashMismatch` custom error).
- **Immutability**: Once an event hash is written, historical records cannot be modified, re-ordered, or deleted by any address, including the owner.
- **View & Verification Functions**:
  - `verifyOrderEvent(orderId, sequence, eventHash)` returns `(bool match, uint256 timestamp)`.
  - `getOrderEventBySequence(orderId, sequence)` returns the event struct.
  - `getAllEvents(orderId)` returns the complete on-chain event array.
  - `getEventCount(orderId)` returns total events committed for the order.

#### B. Deterministic Event Hashing (RFC 8785 & Keccak-256)
Located at `backend/utils/canonicalHash.js`:
- Uses **RFC 8785 JSON Canonicalization Scheme (JCS)** to recursively sort dictionary keys, standardize number formatting, and eliminate arbitrary whitespace.
- Computes standard Ethereum **Keccak-256** (`0x`-prefixed 32-byte hex) hashes.
- Sanitizes PII before hashing (retaining cryptographic identifiers, prices, quantities, and timestamps while excluding raw phone numbers or plain passwords).
- Guarantees 100% deterministic cryptographic equivalence across all platforms and runtimes.

#### C. Resilient Outbox Architecture
- Blockchain transaction submissions never block or fail the primary user transaction in MongoDB.
- Audit records are stored in MongoDB first with status `PENDING`.
- If the blockchain RPC is unreachable or under congestion, the audit record remains safely stored with `lastError`, and the API response returns successfully.
- Background retry worker (`POST /api/blockchain/retry-pending`) automatically recovers and relays uncommitted transactions in strict sequence order.

#### D. Full Order Lifecycle Milestones Recorded
1. `ORDER_CREATED`: Buyer initiates purchase request.
2. `BUYER_OFFER_SUBMITTED`: Buyer submits a revised negotiation counter-bid.
3. `FARMER_COUNTER_OFFERED`: Farmer responds with a counter-offer.
4. `PRICE_AGREED`: Either counterparty formally accepts an active offer.
5. `ORDER_CONFIRMED`: Buyer explicitly confirms the contract and triggers atomic stock reservation.
6. `ORDER_CANCELLED`: Either party cancels the transaction (with atomic stock restoration).
7. `ORDER_COMPLETED`: Produce delivered and verified.

#### E. Two-Tier Verification Engine (`GET /api/blockchain/orders/:id/verify`)
1. **Tier 1 (Local Cryptographic Verification)**:
   - Validates that sequence numbers are contiguous $1, 2, \dots, N$.
   - Recomputes Keccak-256 hash from stored `canonicalPayload` and matches against stored `eventHash`.
   - Validates hash chain: $previousEventHash_i == eventHash_{i-1}$.
2. **Tier 2 (On-Chain Cryptographic Verification)**:
   - Queries `FarmLinkOrderRegistry.sol` via Ethers.js v6.
   - Compares MongoDB event hashes against immutable smart contract event logs.
   - Detects omitted database records (events that exist on-chain but were deleted in MongoDB).
3. **Verification Status States**:
   - `VERIFIED`: 100% cryptographic integrity verified across local database and on-chain commitments.
   - `TAMPERED`: Payload altered, database hash manipulated, or hash chain broken.
   - `INCOMPLETE`: Gap in database records compared to on-chain commitments.
   - `PENDING`: Events safely recorded in MongoDB, awaiting blockchain block confirmation.
   - `VERIFICATION_UNAVAILABLE`: Blockchain RPC node temporarily unreachable.

#### F. Frontend Audit & Verification Component
- **`BlockchainAuditTrail.jsx`**: Mounted directly in the Order Detail View (`/orders/:id`).
- Real-time status badge (`VERIFIED`, `TAMPERED`, `PENDING`).
- One-click "Verify On-Chain" verification button.
- Displays on-chain event sequence, event types, Keccak-256 hashes, previous hash links, block numbers, transaction hashes, and collapsible canonical JSON payloads.

---

### 5. Version 4.0: Integrated Transportation and Logistics Management
### 5. Version 4.0: Integrated Transportation and Logistics Management

Version 4.0 expands FARMlink AI into a complete three-sided agricultural trade and freight network connecting **Farmers**, **Buyers**, and **Transporters**.

```
+-------------------------------------------------------------------------------------------------+
|                                 FARMlink AI Logistics Ecosystem                                 |
+-------------------------------------------------------------------------------------------------+
                                                |
                 +------------------------------+------------------------------+
                 |                                                             |
                 v                                                             v
+------------------------------------+                       +------------------------------------+
| Farmer / Buyer Order Consignment   |                       | Verified Carrier Fleet Network     |
| - Confirmed Trade Contract         |                       | - Vehicle Specs & Registration     |
| - Farm Pickup Coordinates          |                       | - Capacity (Quintals)              |
| - Destination Mandi Coordinates    |                       | - Service Coverage Regions         |
| - Handling & Cold Chain Flags      |                       | - Instant Online/Offline Toggle    |
+------------------------------------+                       +------------------------------------+
                 |                                                             |
                 v                                                             v
+-------------------------------------------------------------------------------------------------+
|                                 Automated Load Board & Matchmaking                               |
| - Filters carriers by Capacity >= Cargo Weight                                                  |
| - Filters by Vehicle Type (Tractor, Mini Truck, Pickup Truck, Truck, Refrigerated Truck)         |
| - Calculates OpenStreetMap / OSRM Highway Road Distance with 1.28x Indian road curvature factor |
+-------------------------------------------------------------------------------------------------+
                 |
                 v
+------------------------------------+                       +------------------------------------+
| Competitive Carrier Bidding        |                       | Active Delivery Progression        |
| - Freight quotation submission     |                       | - PICKUP_PENDING                   |
| - Toll & handling fee breakdown    |                       | - PICKED_UP (Farm Gate Weighed)    |
| - Transporter selection            |                       | - IN_TRANSIT (Highway Checkpoints) |
| - Conflicting bid rejection        |                       | - DELIVERED (Mandi Arrival)        |
+------------------------------------+                       | - DELIVERY_CONFIRMED (Accepted)    |
                 |                                           +------------------------------------+
                 +------------------------------+------------------------------+
                                                |
                                                v
                             +------------------------------------+
                             |  Immutable Blockchain Audit Chain  |
                             |  - TRANSPORT_REQUEST_CREATED       |
                             |  - TRANSPORTER_ASSIGNED            |
                             |  - PRODUCT_PICKED_UP               |
                             |  - PRODUCT_IN_TRANSIT              |
                             |  - PRODUCT_DELIVERED               |
                             |  - DELIVERY_CONFIRMED              |
                             +------------------------------------+
```

#### A. Transporter Fleet Management
- **Supported Vehicle Types**: `Tractor`, `Mini Truck`, `Pickup Truck`, `Truck`, `Refrigerated Truck`.
- **Standardized Payload Capacity**: Real-time conversion of vehicle capacity (in kg, quintals, or tonnes) into standardized quintals for strict capacity matchmaking.
- **Availability Toggle**: One-click instant toggle (`ONLINE & AVAILABLE` vs `OFFLINE`) on the Transporter Dashboard with visual badge indicators.
- **Regional Service Areas**: Multi-state and district coverage boundaries for precise dispatch targeting.

#### B. Transportation Request Management
- Available exclusively for legally confirmed and accepted trade contracts (`CONFIRMED` or `ACCEPTED`).
- **Duplicate Prevention**: Strictly prevents duplicate active transport requests for the same order (`{ orderId, status: { $nin: ['CANCELLED', 'COMPLETED'] } }`).
- Auto-populates origin coordinates from product listings and destination coordinates from delivery locations.
- Special handling flags for perishable produce, moisture-sensitive crops, or cold chain refrigerated containers.

#### C. Intelligent Transporter Matchmaking & Capacity Validation
- Matches carriers satisfying:
  1. `isAvailable === true`
  2. `capacityInQuintals >= request.quantityInQuintals` (Strictly forbids under-capacity carrier bids).
  3. `vehicleType` compatibility (e.g. enforcing Refrigerated Trucks when perishable temperature control is required).
  4. Regional service area coverage.

#### D. Quotation Bidding & Assignment
- Multiple eligible carriers submit competitive freight bids with price, toll additions, and transit estimates.
- Order owners compare quotes side-by-side with carrier fleet credentials.
- When an order owner accepts a quotation:
  1. The chosen quote is marked `ACCEPTED`.
  2. All other pending quotes for the consignment are automatically marked `REJECTED`.
  3. A new `Delivery` tracking document is instantiated with status `TRANSPORTER_ASSIGNED`.
  4. Conflicting duplicate assignments are strictly prevented.
  5. The `TRANSPORTER_ASSIGNED` cryptographic event is committed to the blockchain audit log.

#### E. Delivery Tracking & Sequential State Machine
- Strict status transitions:
  `TRANSPORTER_ASSIGNED` $\to$ `PICKUP_PENDING` $\to$ `PICKED_UP` $\to$ `IN_TRANSIT` $\to$ `DELIVERED` $\to$ `DELIVERY_CONFIRMED`.
- **Role Permissions**:
  - Only the assigned carrier can advance transit steps (`PICKUP_PENDING`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`).
  - Only the consignee buyer, farmer, or platform admin can confirm final reception (`DELIVERY_CONFIRMED`).
- Full timestamped `statusHistory` preserves driver notes, waybill checkpoints, and highway coordinates.
- Final delivery confirmation automatically fulfills and marks the root Order as `COMPLETED`.

#### F. OpenStreetMap, Leaflet & OSRM Route Estimation
- Interactive `TransportRouteMap.jsx` component built with Leaflet and OpenStreetMap tiles.
- Custom farm pickup marker (green) and buyer delivery depot marker (blue) with route polyline.
- Integrated `routingService.js` queries OSRM driving APIs and falls back to a calibrated Indian highway geodesic model (1.28x road winding factor) to accurately estimate distances and travel times.

#### G. Blockchain Logistics Audit Integration
- Seamlessly reuses the V3.5 `FarmLinkOrderRegistry.sol` smart contract and outbox architecture.
- Cryptographically signs 6 pivotal logistics lifecycle events:
  - `TRANSPORT_REQUEST_CREATED`
  - `TRANSPORTER_ASSIGNED`
  - `PRODUCT_PICKED_UP`
  - `PRODUCT_IN_TRANSIT`
  - `PRODUCT_DELIVERED`
  - `DELIVERY_CONFIRMED`
- Validated by the two-tier verification engine with 100% tamper detection and zero regressions.

---

### 6. Database Models

#### A. User Schema (`backend/models/User.js`)
Stores authentication, credentials, and role-specific subdocuments (`farmerDetails`, `buyerDetails`, `transporterDetails`).

#### B. Product Schema (`backend/models/Product.js`)
```javascript
{
  farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  cropName: { type: String, required: true, trim: true },
  category: {
    type: String,
    required: true,
    enum: [
      'Grains & Cereals', 'Pulses & Lentils', 'Oilseeds', 'Fresh Vegetables',
      'Horticulture & Fruits', 'Spices & Condiments', 'Cash Crops', 'Other'
    ],
    index: true
  },
  description: { type: String, required: true },
  images: { type: [String], required: true },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, required: true, enum: ['kg', 'quintal', 'ton'], default: 'quintal' },
  pricePerUnit: { type: Number, required: true, min: 0 },
  qualityGrade: {
    type: String,
    required: true,
    enum: ['Grade A (Premium)', 'Grade B (Standard)', 'Grade C (Fair/Processing)'],
    default: 'Grade A (Premium)'
  },
  harvestDate: { type: Date, required: true },
  pickupLocation: { type: String, required: true },
  state: { type: String, required: true },
  district: { type: String, required: true },
  village: { type: String, required: true },
  status: { type: String, enum: ['available', 'unavailable', 'deactivated_by_admin'], default: 'available', index: true },
  isActive: { type: Boolean, default: true, index: true },
  viewsCount: { type: Number, default: 0 }
}
```

#### C. Order & Negotiation Schema (`backend/models/Order.js`)
```javascript
{
  orderNumber: { type: String, unique: true, index: true }, // Auto-generated: ORD-XXXXXX-XXXX
  buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
  requestedQuantity: { type: Number, required: true, min: 0.01 },
  agreedQuantity: { type: Number, default: null },
  initialOfferPrice: { type: Number, required: true, min: 0.01 },
  agreedPrice: { type: Number, default: null },
  totalAmount: { type: Number, default: 0 },
  unit: { type: String, required: true, default: 'quintal' },
  deliveryLocation: {
    address: { type: String, required: true },
    village: { type: String },
    district: { type: String, required: true },
    state: { type: String, required: true },
    pincode: { type: String }
  },
  buyerMessage: { type: String, default: '' },
  status: {
    type: String,
    enum: ['PENDING', 'NEGOTIATING', 'ACCEPTED', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED'],
    default: 'PENDING',
    index: true
  },
  negotiationStatus: {
    type: String,
    enum: ['BUYER_OFFER', 'FARMER_COUNTER', 'BUYER_COUNTER', 'AGREED', 'REJECTED', 'CANCELLED'],
    default: 'BUYER_OFFER',
    index: true
  },
  offers: [
    {
      senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      senderRole: { type: String, enum: ['buyer', 'farmer'], required: true },
      offeredPrice: { type: Number, required: true },
      offeredQuantity: { type: Number, required: true },
      message: { type: String, default: '' },
      status: { type: String, enum: ['pending', 'countered', 'accepted', 'rejected'], default: 'pending' },
      createdAt: { type: Date, default: Date.now }
    }
  ],
  confirmedAt: { type: Date },
  cancelledAt: { type: Date },
  cancellationReason: { type: String, default: '' },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  completedAt: { type: Date }
}
```

#### D. OrderAudit Schema (`backend/models/OrderAudit.js`)
```javascript
{
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
  orderNumber: { type: String, required: true, index: true },
  sequence: { type: Number, required: true, min: 1 },
  eventType: {
    type: String,
    required: true,
    enum: [
      'ORDER_CREATED', 'BUYER_OFFER_SUBMITTED', 'FARMER_COUNTER_OFFERED',
      'PRICE_AGREED', 'ORDER_CONFIRMED', 'ORDER_CANCELLED', 'ORDER_COMPLETED',
      'TRANSPORT_REQUEST_CREATED', 'TRANSPORTER_ASSIGNED', 'PRODUCT_PICKED_UP',
      'PRODUCT_IN_TRANSIT', 'PRODUCT_DELIVERED', 'DELIVERY_CONFIRMED'
    ]
  },
  eventData: { type: mongoose.Schema.Types.Mixed, required: true },
  canonicalPayload: { type: String, required: true },
  eventHash: { type: String, required: true },          // 0x-prefixed 32-byte Keccak-256
  previousEventHash: { type: String, required: true },  // Hash of preceding sequence (0x0...0 for seq 1)
  status: {
    type: String,
    enum: ['PENDING', 'CONFIRMED', 'FAILED'],
    default: 'PENDING',
    index: true
  },
  blockchain: {
    transactionHash: { type: String },
    blockNumber: { type: Number },
    network: { type: String, default: 'hardhat' },
    contractAddress: { type: String },
    committedAt: { type: Date }
  },
  lastError: { type: String }
}
// Compound unique index ensuring sequence integrity per order
OrderAuditSchema.index({ orderId: 1, sequence: 1 }, { unique: true });
```

#### E. TransporterProfile Schema (`backend/models/TransporterProfile.js`)
```javascript
{
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  companyOrIndividualName: { type: String, required: true },
  vehicleType: {
    type: String,
    enum: ['Tractor', 'Mini Truck', 'Pickup Truck', 'Truck', 'Refrigerated Truck'],
    required: true
  },
  vehicleNumber: { type: String, required: true, uppercase: true },
  capacity: { type: Number, required: true },
  capacityUnit: { type: String, enum: ['kg', 'quintal', 'ton'], default: 'quintal' },
  capacityInQuintals: { type: Number, required: true },
  serviceAreas: [{ state: String, districts: [String] }],
  isAvailable: { type: Boolean, default: true },
  hasRefrigeration: { type: Boolean, default: false }
}
```

#### F. TransportRequest Schema (`backend/models/TransportRequest.js`)
```javascript
{
  requestNumber: { type: String, unique: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  orderNumber: { type: String, required: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  pickupLocation: { address: String, district: String, state: String, contactPhone: String },
  deliveryLocation: { address: String, district: String, state: String, recipientPhone: String },
  cropName: { type: String, required: true },
  quantity: { type: Number, required: true },
  quantityInQuintals: { type: Number, required: true },
  requiredVehicleType: { type: String, default: 'Any' },
  preferredPickupDate: { type: Date, required: true },
  specialHandling: { type: String, default: 'Standard Bulk Dry' },
  status: {
    type: String,
    enum: ['REQUESTED', 'QUOTATIONS_RECEIVED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
    default: 'REQUESTED'
  },
  quotationCount: { type: Number, default: 0 },
  activeQuotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportQuotation' },
  activeDeliveryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Delivery' }
}
```

#### G. TransportQuotation Schema (`backend/models/TransportQuotation.js`)
```javascript
{
  quotationNumber: { type: String, unique: true },
  requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportRequest', required: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  transporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  vehicleDetails: { vehicleType: String, vehicleNumber: String, capacityInQuintals: Number },
  estimatedDistance: { type: Number, required: true },
  estimatedDeliveryTime: { type: String, required: true },
  quotedPrice: { type: Number, required: true },
  additionalCharges: { type: Number, default: 0 },
  totalPrice: { type: Number, required: true },
  status: { type: String, enum: ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'], default: 'PENDING' }
}
```

#### H. Delivery Schema (`backend/models/Delivery.js`)
```javascript
{
  deliveryNumber: { type: String, unique: true },
  orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
  requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportRequest', required: true },
  quotationId: { type: mongoose.Schema.Types.ObjectId, ref: 'TransportQuotation', required: true },
  transporterId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  currentStatus: {
    type: String,
    enum: [
      'REQUESTED', 'QUOTATION_RECEIVED', 'TRANSPORTER_ASSIGNED', 'PICKUP_PENDING',
      'PICKED_UP', 'IN_TRANSIT', 'DELIVERED', 'DELIVERY_CONFIRMED', 'CANCELLED'
    ],
    default: 'TRANSPORTER_ASSIGNED'
  },
  statusHistory: [{
    status: String,
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    role: String,
    timestamp: Date,
    notes: String,
    location: { name: String, latitude: Number, longitude: Number }
  }],
  pricing: { quotedPrice: Number, additionalCharges: Number, totalPrice: Number, estimatedDistance: Number },
  blockchainRecords: [{ eventType: String, sequence: Number, eventHash: String, transactionHash: String }]
}
```

---

### 7. API Reference
### 7. API Reference

#### A. Transporters (`/api/transporters`)
#### A. Transporters (`/api/transporters`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` / `PUT` | `/api/transporters/profile` | Transporter / Admin | Create or update vehicle specs and capacity |
| `GET` | `/api/transporters/profile` | Transporter / Admin | Retrieve current authenticated fleet profile |
| `PATCH` | `/api/transporters/availability` | Transporter / Admin | Toggle fleet availability (Online / Offline) |
| `GET` | `/api/transporters/:userId` | Authenticated | View public transporter details by user ID |
| `GET` | `/api/transporters` | Authenticated | List and filter active carriers |

#### B. Transportation Requests (`/api/transport/requests`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/transport/requests` | Buyer / Farmer / Admin | Broadcast new transportation request for confirmed order |
| `GET` | `/api/transport/requests` | Authenticated | View load board requests filtered by role |
| `GET` | `/api/transport/requests/:id` | Authenticated | Get detailed request with received quotations |
| `GET` | `/api/transport/requests/:id/matching-transporters` | Buyer / Farmer / Admin | Retrieve capacity-matching carriers and price estimate |
| `PATCH` | `/api/transport/requests/:id/cancel` | Requester / Admin | Cancel open transportation request |

#### C. Quotations (`/api/transport`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/transport/requests/:id/quotations` | Transporter / Admin | Submit freight bid (capacity-validated) |
| `GET` | `/api/transport/requests/:id/quotations` | Authenticated | List all received bids for a request |
| `PATCH` | `/api/transport/quotations/:id/accept` | Buyer / Farmer / Admin | Accept bid, assign carrier & create Delivery |
| `PATCH` | `/api/transport/quotations/:id/reject` | Buyer / Farmer / Admin | Reject individual quotation |
| `PATCH` | `/api/transport/quotations/:id/withdraw` | Transporter / Admin | Withdraw pending quotation |

#### D. Deliveries & Timeline (`/api/deliveries`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/deliveries` | Authenticated | View assigned deliveries filtered by user role |
| `GET` | `/api/deliveries/:id` | Authenticated | Single delivery tracking detail with map waypoints |
| `PATCH` | `/api/deliveries/:id/status` | Assigned Carrier / Buyer / Farmer | Advance delivery milestone or confirm receipt |
| `GET` | `/api/deliveries/:id/timeline` | Authenticated | Retrieve full sequential delivery timeline |

#### E. Routing & Distance (`/api/transport/routes`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/transport/routes/estimate` | Authenticated | Calculate OSRM/geodesic road distance, transit hours, and waypoints |

#### F. Buyer Marketplace Endpoints (`/api/marketplace`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/marketplace/products` | Authenticated | Browse active produce with search, filters (category, state, district, price, quantity), sorting, and pagination |
| `GET` | `/api/marketplace/products/:id` | Authenticated | Single product details with farmer contact and provenance |
| `GET` | `/api/marketplace/filters` | Authenticated | Distinct filter options (categories, states, districts, price ranges) |

#### G. Order & Negotiation Endpoints (`/api/orders`)
#### G. Order & Negotiation Endpoints (`/api/orders`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/orders` | Buyer only | Submit purchase request & initial offer |
| `GET` | `/api/orders/buyer` | Buyer only | Get all purchase orders and negotiation threads for buyer |
| `GET` | `/api/orders/farmer` | Farmer only | Get incoming purchase requests and negotiations for farmer |
| `GET` | `/api/orders/:id` | Buyer / Farmer / Admin | Get full order details and complete negotiation history |
| `POST` | `/api/orders/:id/offers` | Buyer / Farmer | Submit counter-offer in active negotiation |
| `PATCH` | `/api/orders/:id/offers/:offerId/respond` | Counterparty only | Accept (`accept`) or decline (`reject`) an offer |
| `PATCH` | `/api/orders/:id/confirm` | Buyer only | **Confirm agreed order & atomically reserve stock** |
| `PATCH` | `/api/orders/:id/cancel` | Buyer / Farmer / Admin | Cancel order (**atomically restores stock if confirmed**) |
| `PATCH` | `/api/orders/:id/complete` | Buyer / Farmer / Admin | Mark order as fulfilled and completed |

#### H. Blockchain Audit & Verification Endpoints (`/api/blockchain`)
#### H. Blockchain Audit & Verification Endpoints (`/api/blockchain`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/blockchain/health` | Authenticated | Node reachability, latest block, network chain ID, and contract state |
| `GET` | `/api/blockchain/orders/:orderId/audit` | Buyer / Farmer / Admin | Retrieve full chronological audit trail and on-chain tx receipts |
| `GET` | `/api/blockchain/orders/:orderId/verify` | Buyer / Farmer / Admin | **Execute on-demand two-tier cryptographic verification** |
| `POST` | `/api/blockchain/retry-pending` | Admin only | Retry and confirm uncommitted `PENDING` outbox transactions |

#### I. Admin Governance (`/api/admin`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/admin/orders` | Admin only | Audit all platform transactions and contracts |
| `GET` | `/api/admin/dashboard` | Admin only | Platform counts (users, products, orders, volume) |
| `GET` | `/api/admin/products` | Admin only | View all listings across all farmers |
| `PATCH` | `/api/admin/products/:id/status` | Admin only | Deactivate or restore inappropriate listings |

#### J. AI Buyer Matching Engine (`/api/matching` & FastAPI `ai-service/`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/matching/health` | Authenticated | Check Node matching orchestration & FastAPI ML model status |
| `GET` | `/api/matching/preferences` | Buyer / Admin | Get structured buyer sourcing preferences (default fallback if unset) |
| `PUT` | `/api/matching/preferences` | Buyer / Admin | Create or update buyer crop, quantity, budget & location preferences (normalized to quintals) |
| `GET` | `/api/matching/buyers/for-product/:productId` | Product Farmer / Admin | Rank top compatible buyers with ML probability score, component breakdown & human-readable reasons |
| `GET` | `/api/matching/products/for-buyer` | Buyer / Admin | Reverse-rank active marketplace listings matching the buyer's profile & sourcing preferences |
| `POST` | `/api/matching/feedback` | Buyer / Farmer / Admin | Record farmer/buyer feedback (`RECOMMENDED`, `SHORTLISTED`, `INVITED`, `DISMISSED`, `ORDER_CREATED`) |
| `POST` | `/api/matching/admin/retrain` | Admin only | Trigger ML model retraining on live historical orders + synthetic prior |

> **Python FastAPI Microservice Direct Endpoints** (`http://127.0.0.1:8000`): `GET /health`, `POST /api/v1/match/buyers`, `POST /api/v1/match/products`, `POST /api/v1/model/retrain`.

---

### 7.5 Version 5.0 Database Schemas & Architecture

#### I. BuyerPreference Schema (`backend/models/BuyerPreference.js`)
```javascript
{
  buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  preferredCategories: [String],        // Normalized against PRODUCT_CATEGORIES
  preferredCrops: [String],             // Specific varieties (e.g. 'Sharbati Wheat')
  preferredQualityGrades: [String],     // ['Grade A', 'Organic Certified', ...]
  minQuantity: Number,
  maxQuantity: Number,
  quantityUnit: { type: String, enum: ['kg', 'quintal', 'ton'], default: 'quintal' },
  maxPricePerUnit: Number,
  priceUnit: { type: String, enum: ['kg', 'quintal', 'ton'], default: 'quintal' },
  minQuantityInQuintals: Number,        // Auto-computed pre-validate hook
  maxQuantityInQuintals: Number,        // Auto-computed pre-validate hook
  maxPricePerQuintal: Number,           // Auto-computed pre-validate hook
  preferredStates: [String],
  preferredDistricts: [String],
  maxDistanceKm: { type: Number, default: 600 },
  isActivelySourcing: { type: Boolean, default: true }
}
```

#### J. BuyerMatchLog Schema (`backend/models/BuyerMatchLog.js`)
```javascript
{
  productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  farmerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  matchScore: Number,
  scoreBreakdown: Object,
  modelVersion: String,
  action: {
    type: String,
    enum: ['RECOMMENDED', 'SHORTLISTED', 'INVITED', 'DISMISSED', 'ORDER_CREATED'],
    default: 'RECOMMENDED'
  },
  notes: String
}
```

### 7.6 Version 6.0 Crop Price Prediction System

#### Architecture Overview
```
React Frontend (/dashboard/farmer/price-prediction & FarmerDashboard Widget)
   │ Axios JWT + Cookies
   ▼
Node.js Express Gateway (/api/price-prediction/*) [auth + role RBAC + TTL cache + sanitized 503 handling]
   │ REST JSON (AI_SERVICE_URL, x-ai-service-key)
   ▼
Python FastAPI Microservice (/api/v1/price-prediction/*)
   ├── CropPricePredictor (resilient artifact loader + in-memory weekly Parquet history)
   ├── price_features.py (strictly causal lag, rolling, volatility & seasonal transforms)
   └── Persisted Models (ai-service/models/price_prediction/price_models_v6.joblib + metadata JSON)
```

#### Dataset Provenance & Limitations
- **Source**: Extracted Karnataka subset of `DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026` (HuggingFace third-party compilation attributed to AGMARKNET / data.gov.in under GODL-India license; verify downstream redistribution terms before commercial redistribution).
- **Coverage**: `256,345` cleaned Karnataka daily aggregates (`2001-01-10` to `2026-04-18`), `46,940` high-volume weekly market observations (`>= 2,000` records per crop-market pair, ending `2025-11-03`), and `46,499` supervised feature rows across **49 crop-market combinations** (**Onion**: 14 markets, **Potato**: 12 markets, **Tomato**: 23 markets).
- **Important Data Caveats**:
  1. **Not a live mandi feed**: Historical dataset stops on `2026-04-18` overall (`2025-11-03` for the 49 high-volume weekly mandis). The UI and API always display explicit data-freshness warnings.
  2. **No arrivals quantity column**: Weekly prices are unweighted median modal prices, not volume-weighted averages.
  3. **Price unit verification**: Source Parquet schema omits an explicit unit column. AGMARKNET wholesale rates follow **INR per Quintal (100 kg)** (consistent with Karnataka median values of ₹800–₹1,100), so `priceUnitConfirmedInDatasetSchema` is `false` and the gross revenue calculator requires explicit user unit confirmation.
  4. **Variable reporting gaps**: Target represents the *next observed market week* (mean gap: `8.39d` Onion, `8.49d` Potato, `9.02d` Tomato; `93.66%` occur at `7 days`). Predictions report `expectedObservationGapDays` alongside horizon labels (`7d`, `14d`, `21d`).
  5. **Suspect historical outliers preserved**: Source `REVIEW_SUSPECT_SPIKE` weeks remain flagged rather than silently deleted.

#### Chronological Model Selection & Evaluation (Strict Date Splits)
- **Train Split**: Earliest 70% (`target_date <= 2019-01-14`, `32,523` rows)
- **Validation Split**: Next 15% (`Week_Start > 2019-01-14` & `target_date <= 2022-03-21`, `6,934` rows)
- **Held-Out Test Split**: Latest 15% (`Week_Start > 2022-03-21`, `6,944` rows)
- **Selected Model**: `HistGBR_PerCrop_L1_Spatial` (`HistGradientBoostingRegressor(loss='absolute_error')` on log-ratio `log(target_price / current_price)` + intra-week daily closing prices/slopes + statewide cross-market spatial ratios + Conformal Q10/Q90 quantile intervals + calibrated directional classifiers):
  - **Overall Test (Next Market Week)**: MAE **₹268.92**, RMSE **₹494.00**, R² **0.8383**, MAPE **17.15%**, SMAPE **13.94%** (beats `Naive_LastObs` MAE ₹312.79 / RMSE ₹598.30 / R² 0.7629 / MAPE 19.76% / SMAPE 15.98%).
  - **1–7 Day Consecutive Transitions (`n=6,543`)**: MAE **₹256.46**, RMSE **₹473.86**, R² **0.8554**, SMAPE **13.29%**, 80% interval coverage **81.60%**.
  - **Empirical 80% Conformal Interval Test Coverage**: **80.52%** overall.
  - **Directional Classification (Held-Out Test)**: Binary rise (`0.50` threshold) Accuracy **67.54%**, Precision **66.48%**; Validation-tuned F1 **0.6414** (Recall **72.15%**); 3-Class Trend Accuracy **55.46%**, Weighted F1 **0.5560**.
  - **Multi-Step Horizons**: Step 2 (`~14d`) Test RMSE **₹709.25** vs Naive `₹848.64` (R² **0.6669**); Step 3 (`~21d`) Test RMSE **₹846.35** vs Naive `₹1050.29` (R² **0.5258**). Arbitrary horizons outside validated `(7, 14, 21)` return HTTP `422`.

#### K. Crop Price Prediction APIs (`/api/price-prediction`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/price-prediction/health` | Authenticated | FastAPI V6 model readiness & provenance health |
| `GET` | `/api/price-prediction/markets` | Farmer / Buyer / Admin | List 49 supported Karnataka markets & readiness tiers |
| `GET` | `/api/price-prediction/history` | Farmer / Buyer / Admin | Weekly historical modal/min/max series with review flags |
| `POST` | `/api/price-prediction/predict` | Farmer / Buyer / Admin | Generate point forecast, 80% empirical range & reliability |
| `GET` | `/api/price-prediction/compare-markets` | Farmer / Buyer / Admin | Compare latest & predicted rates across Karnataka mandis |
| `GET` | `/api/price-prediction/metrics` | Farmer / Buyer / Admin | Expose chronological validation & gap-bucket metrics |
| `POST` | `/api/price-prediction/admin/retrain` | Admin only | Retrain models from processed Parquet files & reload cache |

> Detailed AI service training, schema, and curl examples are documented in `ai-service/README.md`.

---

### 7.7 Version 7.0 Smart Logistics Optimization & Farmer Profit Intelligence

See [V7_ARCHITECTURE.md](V7_ARCHITECTURE.md) for the complete mathematical methodology, unit conversions, and strict distinction between **Historical Market Price**, **Predicted Market Price**, **Actual Transporter Quotation**, **Estimated Transport Expense**, **Confirmed Expense**, **Estimated Net Profit**, and **Actual Realized Profit**.

#### Core Capabilities (`/dashboard/farmer/profit-intelligence`)
1. **Farmer Profit Calculator**: Unit-normalized (`kg`, `quintal`, `ton`) revenue minus transport, loading, and other recorded expenses. Never silently treats missing transport cost as `₹0`.
2. **Intelligent Market Profit Comparison**: Compares Karnataka mandis strictly by Estimated Net Profit after freight and recorded costs rather than raw headline selling price alone.
3. **Smart Transporter Selection**: Screens actual V4 `TransportQuotation` bids and registered `TransporterProfile` fleets by payload capacity, availability, vehicle/refrigeration fit, route distance, and lowest valid cost.
4. **Logistics Optimization Engine**: Deterministically ranks feasible `(Market × Transporter)` plans with OSRM/verified Leaflet map visualization (`TransportRouteMap.jsx`) and plain-English recommendation explanations.

#### L. Profit Intelligence APIs (`/api/profit-intelligence`)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/profit-intelligence/health` | Authenticated | Check Node optimizer, routing & FastAPI V6 readiness |
| `GET` | `/api/profit-intelligence/context` | Farmer / Admin | Retrieve farmer active listings, orders & transport requests |
| `POST` | `/api/profit-intelligence/calculate` | Farmer / Admin | Compute unit-normalized profit breakdown (+ opt-in save) |
| `POST` | `/api/profit-intelligence/compare-markets` | Farmer / Admin | Compare eligible Karnataka markets by estimated net profit |
| `POST` | `/api/profit-intelligence/compare-transporters` | Farmer / Admin | Screen eligible vs capacity/availability-mismatched carriers |
| `POST` | `/api/profit-intelligence/optimize` | Farmer / Admin | Joint Market × Transporter net-profit optimization & route geometry |
| `GET` / `DELETE` | `/api/profit-intelligence/history` (`/:id`) | Owning Farmer / Admin | View or delete saved profit intelligence snapshots (ownership guarded) |

---

### 8. Automated Testing & Verification

FARMlink AI features an automated test suite across all 9 modules (Python FastAPI + Solidity Hardhat + Frontend logic + 8 Node.js API suites):

```bash
# 1. Run Version 7.0 Logistics Optimization & Profit Intelligence Tests (12 Tests)
node backend/scripts/testProfitIntelligenceApis.js

# 2. Run Version 5.0 & 6.0 FastAPI ML Microservice Unit Tests (10 Tests)
PYTHONPATH=ai-service ai-service\.venv\Scripts\python.exe -m pytest ai-service\tests -v

# 3. Run Version 6.0 End-to-End Price Prediction Backend Tests (9 Tests)
node backend/scripts/testPricePredictionApis.js

# 4. Run Version 6.0 Frontend Revenue Estimator Checks & Vite Build (4 Assertions + Build)
cd frontend && node scripts/testV6FrontendLogic.mjs && npm run build

# 5. Run Version 5.0 End-to-End AI Buyer Matching API Tests (8 Tests)
node backend/scripts/testMatchingApis.js

# 6. Run Version 4.0 Logistics & Freight Management Tests (18 Tests)
node backend/scripts/testLogisticsApis.js

# 7. Run Hardhat Smart Contract Unit & Integration Tests (19 Tests)
cd blockchain
npx hardhat test

# 8. Run Version 3.5 Blockchain Audit & Tamper-Detection Tests (14 Tests)
node backend/scripts/testBlockchainAudit.js

# 9. Run Version 3 Buyer Marketplace, Negotiation & Atomic Stock Tests (20 Tests)
node backend/scripts/testV3OrdersApis.js

# 10. Run Version 2 Farmer Marketplace & Stock Tests (17 Tests)
node backend/scripts/testMarketplaceApis.js

# 11. Run Version 1 Foundation, Auth & RBAC Tests (14 Tests)
node backend/scripts/testApis.js

# 12. Run Version 8 End-to-End Integration & Security Suite (6 E2E Suites)
node backend/scripts/testE2EV8Integration.js
```

All **151 automated checks** run and pass with a **100% success rate**.

For cloud deployment instructions (Vercel, Render, MongoDB Atlas, Cloudinary, and Sepolia testnet), see [`DEPLOYMENT.md`](./DEPLOYMENT.md) and [`V8_AUDIT_AND_RELEASE.md`](./V8_AUDIT_AND_RELEASE.md).

---

### 9. Seed Credentials for Local Testing

| Role | Email | Password | Details |
|---|---|---|---|
| **Admin** | `admin@farmlink.ai` | `Admin@FarmLink2026!` | Platform administrator |
| **Farmer (Ramesh)** | `farmer.ramesh@farmlink.ai` | `Password123!` | Organic farmer in Mehsana, Gujarat |
| **Farmer (Kavita)** | `farmer.kavita@farmlink.ai` | `Password123!` | Grape & Onion farmer in Nashik, Maharashtra |
| **Buyer (Ananya)** | `buyer.ananya@farmlink.ai` | `Password123!` | Wholesale Distributor in Bhopal, MP |
| **Transporter (Vikram)** | `transporter.vikram@farmlink.ai` | `Password123!` | Fleet owner in Indore, MP (Heavy Truck, 120 Q) |
| **Transporter (Suraj)** | `transporter.suraj@farmlink.ai` | `Password123!` | Mini Truck carrier in Mehsana, Gujarat (10 Q) |

To re-seed test users or products:
```bash
node backend/scripts/seedAdmin.js
node backend/scripts/seedProducts.js
```

---

### 10. Running the Application

#### Step 1: Start Blockchain Node & Deploy Contract (Optional for Local EVM Audit)
```bash
# Terminal 1: Start Local Hardhat EVM Node
cd blockchain
npx hardhat node

# Terminal 2: Deploy FarmLinkOrderRegistry Contract
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

#### Step 2: Start AI Matching Microservice (Port 8000)
```bash
# Terminal 3: Start Python FastAPI ML Service
cd ai-service
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

#### Step 3: Start Backend Server (Port 5000)
```bash
# Terminal 4: Start Backend API
cd backend
npm run dev
```

#### Step 4: Start Frontend Client (Port 5173)
```bash
# Terminal 5: Start Frontend Client
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser. All order actions automatically record cryptographic audit trails, enable full transport management, and power AI buyer matching across Farmer and Buyer dashboards!

---

### 11. Postman Collection

Import `FARMlink-AI-v3.postman_collection.json` into Postman to test all endpoints with pre-configured requests, JWT bearer tokens, and automated variables.
