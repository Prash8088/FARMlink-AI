# FARMlink AI – Production Deployment Guide (V8.0)

This guide covers deploying **FARMlink AI** across its four target production environments while keeping local development simple and isolated.

---

## 1. Architecture Topology

| Component | Target Host | Build / Start | Notes |
|---|---|---|---|
| **Frontend SPA** | Vercel | `cd frontend && npm run build` (`dist/`) | Config: `frontend/vercel.json`, env: `frontend/.env.example` |
| **Express REST API** | Render (Node Web Service) | `cd backend && npm start` | Config: `render.yaml`, `backend/Dockerfile`, env: `backend/.env.example` |
| **FastAPI AI Engine** | Render (Python Web Service) | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` | Config: `render.yaml`, `ai-service/Dockerfile`, env: `ai-service/.env.example` |
| **Primary Database** | MongoDB Atlas | Managed Cluster | Connected via `MONGODB_URI` with pooled timeouts (`backend/config/db.js`) |
| **Image CDN** | Cloudinary | Managed Media Storage | Fallback to local disk `/uploads` only when credentials are omitted |
| **Audit Registry** | Ethereum Sepolia / Polygon Amoy (optional) or Local Hardhat | `npx hardhat run scripts/deploy.js --network <network>` | Config: `blockchain/hardhat.config.js`, env: `blockchain/.env.example` |

---

## 2. Database Setup (MongoDB Atlas)
1. Create a MongoDB Atlas cluster and database user with read/write permissions on `farmlink_ai`.
2. Copy the SRV connection string (`mongodb+srv://...`) into `MONGODB_URI`.
3. Seed the initial administrator account safely (do not register admin via public API):
   ```bash
   cd backend
   MONGODB_URI="<your-atlas-uri>" ADMIN_EMAIL="admin@yourdomain.com" ADMIN_PASSWORD="<strong-password>" npm run seed
   ```

---

## 3. Deploy FastAPI AI Service (Render)
1. Connect repository to Render using `render.yaml` Blueprint or manually deploy `ai-service/` as a Python web service.
2. Build Command: `pip install --no-cache-dir -r requirements.txt`
3. Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. Environment Variables:
   - `AI_SERVICE_VERSION=8.0.0`
   - `AI_SERVICE_API_KEY=<shared-secret-matching-backend>`
   - `AI_ALLOWED_ORIGINS=https://<your-express-backend>.onrender.com`
5. Note on V6.1 Parquet History: `ai-service/models/` contains trained `buyer_matcher_v5.joblib` and `price_models_v6.joblib`. Processed parquet datasets in `ai-service/data/` are gitignored; attach a persistent Render Disk at `/opt/render/project/src/ai-service/data` or populate `weekly_market_prices.parquet` on disk if serving live historical series & forecasts from the cloud instance. When parquet data is absent, `/health` reports `historyLoaded: false`, `/api/v1/price-prediction/health` reports `degraded`, V5 Buyer Matching stays fully operational, and V7 falls back cleanly to manual market inputs.

---

## 4. Deploy Express Backend (Render)
1. Root Directory: `backend`
2. Build Command: `npm install --omit=dev`
3. Start Command: `npm start`
4. Health Check Path: `/api/health` (use `/api/health?deep=true` to inspect DB, AI, and Blockchain readiness).
5. Required Production Environment Variables:
   - `NODE_ENV=production`
   - `MONGODB_URI=<atlas-connection-string>`
   - `JWT_SECRET=<cryptographically-random-secret-min-24-chars>` (startup fails fast in production if missing or dev default)
   - `CLIENT_URL=https://<your-frontend>.vercel.app`
   - `CLIENT_URLS=https://<your-frontend>.vercel.app`
   - `ALLOW_VERCEL_PREVIEWS=true` (optional for preview deployments)
   - `COOKIE_SAME_SITE=none` (enables cross-site cookies between Vercel HTTPS and Render HTTPS; Bearer token fallback also active)
   - `AI_SERVICE_URL=https://<your-ai-service>.onrender.com`
   - `AI_SERVICE_API_KEY=<matching-shared-secret>`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (required for persistent uploads on ephemeral cloud containers)
   - Blockchain options:
     - To connect to Ethereum Sepolia testnet: `BLOCKCHAIN_ENABLED=true`, `BLOCKCHAIN_NETWORK=sepolia`, `BLOCKCHAIN_CHAIN_ID=11155111`, `BLOCKCHAIN_RPC_URL=<alchemy-or-infura-url>`, `BLOCKCHAIN_CONTRACT_ADDRESS=<deployed-address>`, `BLOCKCHAIN_PRIVATE_KEY=<authorized-writer-key>`
     - If running without a remote RPC node temporarily: set `BLOCKCHAIN_ENABLED=false` (MongoDB `OrderAudit` records continue with graceful `PENDING` / `VERIFICATION_UNAVAILABLE` states without breaking V3/V4 order or logistics operations).

---

## 5. Deploy Frontend (Vercel)
1. Import repository in Vercel with Root Directory set to `frontend`.
2. Framework Preset: **Vite** (`frontend/vercel.json` handles SPA client-side rewrites to `/index.html`, asset caching, and security headers).
3. Environment Variable:
   - `VITE_API_URL=https://<your-express-backend>.onrender.com/api`
4. Verify deployment by opening `<vercel-url>/features`, logging in, and checking `/api/health?deep=true`.

---

## 6. Smart Contract Deployment to Sepolia Testnet (Optional)
1. Populate `blockchain/.env` using `blockchain/.env.example` (`SEPOLIA_RPC_URL` and `DEPLOYER_PRIVATE_KEY` funded with Sepolia ETH).
2. Run:
   ```bash
   cd blockchain
   npx hardhat compile
   npx hardhat run scripts/deploy.js --network sepolia
   ```
3. Copy the printed contract address and update `BLOCKCHAIN_CONTRACT_ADDRESS` on the Express backend.
