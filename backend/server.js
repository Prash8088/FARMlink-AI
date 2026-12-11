const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
require('dotenv').config();

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const adminRoutes = require('./routes/adminRoutes');
const productRoutes = require('./routes/productRoutes');
const marketplaceRoutes = require('./routes/marketplaceRoutes');
const orderRoutes = require('./routes/orderRoutes');
const blockchainRoutes = require('./routes/blockchainRoutes');
const transporterRoutes = require('./routes/transporterRoutes');
const transportRoutes = require('./routes/transportRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const matchingRoutes = require('./routes/matchingRoutes');
const pricePredictionRoutes = require('./routes/pricePredictionRoutes');
const profitIntelligenceRoutes = require('./routes/profitIntelligenceRoutes');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const { apiLimiter } = require('./middleware/rateLimiter');
const { sanitizeRequest } = require('./middleware/validationMiddleware');
const { getJwtSecret } = require('./utils/jwt');
const blockchainService = require('./services/blockchainService');
const pricePredictionService = require('./services/pricePredictionService');

// Validate security invariants immediately in production
if (process.env.NODE_ENV === 'production') {
  getJwtSecret();
}

const app = express();

// Trust reverse proxy headers (Render / Railway / Nginx) for accurate rate-limiting IP
app.set('trust proxy', 1);

// Connect to MongoDB
connectDB();

// Security HTTP headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);

// Logging middleware
if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Body parsers
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// Protect against NoSQL operator & prototype pollution injection
app.use(sanitizeRequest);

// Cookie parser
app.use(cookieParser());

// Static uploads serving for uploaded product images
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// CORS configuration (supports comma-separated CLIENT_URLS + CLIENT_URL + localhost)
const parseAllowedOrigins = () => {
  const configured = [
    process.env.CLIENT_URL,
    ...(process.env.CLIENT_URLS ? process.env.CLIENT_URLS.split(',') : [])
  ]
    .map((origin) => (origin || '').trim().replace(/\/$/, ''))
    .filter(Boolean);

  return Array.from(
    new Set([
      ...configured,
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ])
  );
};

const allowedOrigins = parseAllowedOrigins();
const allowVercelPreviews =
  String(process.env.ALLOW_VERCEL_PREVIEWS || 'false').toLowerCase() === 'true';

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (curl, Postman, health monitors, mobile clients)
      if (!origin) return callback(null, true);
      const normalized = origin.trim().replace(/\/$/, '');
      const isVercelPreview =
        allowVercelPreviews && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(normalized);
      if (
        allowedOrigins.includes(normalized) ||
        isVercelPreview ||
        process.env.NODE_ENV !== 'production'
      ) {
        return callback(null, true);
      }
      const corsErr = new Error(`CORS policy: Origin '${origin}' is not allowed`);
      corsErr.statusCode = 403;
      return callback(corsErr);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
  })
);

// Health check endpoint (supports ?deep=true for full dependency readiness probe)
app.get('/api/health', async (req, res) => {
  const mongoose = require('mongoose');
  const dbReadyStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting'
  };

  const payload = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'FARMlink AI API',
    version: '8.0.0',
    environment: process.env.NODE_ENV || 'development',
    uptimeSeconds: Math.round(process.uptime()),
    database: dbReadyStates[mongoose.connection.readyState] || 'unknown',
    modules: [
      'Foundation & RBAC (V1)',
      'Farmer Marketplace (V2)',
      'Buyer Marketplace, Price Negotiation & Orders (V3)',
      'Blockchain-Based Tamper-Evident Order Audit (V3.5)',
      'Integrated Logistics & Freight Transport Management (V4)',
      'AI-Powered Intelligent Buyer Matching Engine (V5)',
      'ML-Based Crop Price Prediction System (V6)',
      'Smart Logistics Optimization & Farmer Profit Intelligence (V7)',
      'Final System Integration, Hardening & Production Config (V8)'
    ]
  };

  if (String(req.query.deep).toLowerCase() === 'true') {
    const [aiStatus, chainStatus] = await Promise.all([
      pricePredictionService.checkHealth().catch((e) => ({ available: false, error: e.message })),
      blockchainService.isAvailable().catch((e) => ({ available: false, error: e.message }))
    ]);
    payload.subsystems = {
      mongodb: {
        connected: mongoose.connection.readyState === 1,
        state: payload.database
      },
      aiService: {
        available: Boolean(aiStatus?.available),
        pricePredictionReady: Boolean(aiStatus?.modelLoaded || aiStatus?.pricePredictionReady)
      },
      blockchain: {
        available: Boolean(chainStatus?.available),
        enabled: chainStatus?.enabled !== false,
        network: chainStatus?.network || null,
        contractDeployed: Boolean(chainStatus?.contractDeployed)
      }
    };
  }

  return res.status(200).json(payload);
});

// Apply API rate limiting
app.use('/api', apiLimiter);

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/products', productRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/blockchain', blockchainRoutes);
app.use('/api/transporters', transporterRoutes);
app.use('/api/transport', transportRoutes);
app.use('/api/deliveries', deliveryRoutes);
app.use('/api/matching', matchingRoutes);
app.use('/api/price-prediction', pricePredictionRoutes);
app.use('/api/profit-intelligence', profitIntelligenceRoutes);

// Error Handling Middlewares
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`===============================================`);
    console.log(` FARMlink AI Server (v8.0.0) running in ${process.env.NODE_ENV || 'development'} mode`);
    console.log(` Port: ${PORT}`);
    console.log(` Health: http://localhost:${PORT}/api/health`);
    console.log(`===============================================`);
  });

  // Handle unhandled promise rejections
  process.on('unhandledRejection', (err) => {
    console.error(`[Unhandled Rejection] ${err.message}`);
  });
}

module.exports = app;
