require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { graphqlHTTP } = require('express-graphql');
const { buildSchema } = require('graphql');
const auth = require('./lib/enhancedAuth');
const tradeRoutes = require('./routes/trades');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const { authRateLimit } = tradeRoutes;

const app = express();
const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || 'development';
const USE_HTTPS = process.env.USE_HTTPS === 'true';

// Security middleware configuration
const helmetConfig = {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", "ws:", "wss:"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  hsts: USE_HTTPS ? {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  } : false,
  referrerPolicy: { policy: 'same-origin' },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }
};

// Rate limiting store (in-memory, consider Redis for production)
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
// Development: much higher limits since Vite proxy makes all requests from same IP
const RATE_LIMIT_MAX_REQUESTS_AUTH = NODE_ENV === 'development' ? 10000 : 1000;
const RATE_LIMIT_MAX_REQUESTS_UNAUTH = NODE_ENV === 'development' ? 1000 : 100;

// Clear any stale entries on startup
rateLimitStore.clear();

async function rateLimit(req, res, next) {
  // Skip rate limiting for WebSocket upgrades, health checks, and GraphQL in development
  if (req.headers.upgrade === 'websocket' ||
      req.path === '/health' ||
      req.path === '/api/trades/health' ||
      (NODE_ENV === 'development' && req.path === '/graphql')) {
    return next();
  }

  // Check if user is authenticated - give them higher rate limit
  const authData = await auth.authenticateRequest(req);
  const isAuthenticated = !!authData;

  const key = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();

  if (!rateLimitStore.has(key)) {
    rateLimitStore.set(key, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS, authenticated: isAuthenticated });
  } else {
    const entry = rateLimitStore.get(key);
    if (now > entry.resetTime) {
      rateLimitStore.set(key, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS, authenticated: isAuthenticated });
    } else {
      entry.count++;
      const limit = entry.authenticated ? RATE_LIMIT_MAX_REQUESTS_AUTH : RATE_LIMIT_MAX_REQUESTS_UNAUTH;
      if (entry.count > limit) {
        console.log(`Rate limit exceeded for ${key}: ${entry.count} requests`);
        return res.status(429).json({ error: 'Too many requests, please try again later' });
      }
    }
  }
  next();
}

// Clean up expired rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (now > entry.resetTime) {
      rateLimitStore.delete(key);
    }
  }
}, 60 * 1000); // Clean up every minute

// Middleware
app.use(helmet(helmetConfig));
const allowedOrigins = process.env.ALLOWED_ORIGINS;
const corsOrigin = allowedOrigins === '*' ? true : (allowedOrigins ? allowedOrigins.split(',') : true);

app.use(cors({
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '40mb' }));
app.use(rateLimit);

// HTTPS enforcement middleware
function enforceHTTPS(req, res, next) {
  if (USE_HTTPS && !req.secure && req.headers['x-forwarded-proto'] !== 'https') {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
}

if (USE_HTTPS) {
  app.use(enforceHTTPS);
}

const schema = buildSchema(`
  type Query {
    health: Health!
    trades(page: Int = 1, limit: Int = 10, status: String, direction: String, asset: String): TradePage
    trade(id: ID!): Trade
    allTrades: [Trade!]!
    myProfile: Profile!
    playbook: [PlaybookSetup!]!
    journal: [JournalEntry!]!
    stats: Stats
    notesByTrade(tradeId: ID!): [Note!]!
    me: User
    sessions: [Session!]!
    twoFactorStatus: TwoFactorStatus!
  }

  type Mutation {
    createTrade(input: TradeInput!): Trade!
    updateTrade(id: ID!, input: TradeInput!): Trade!
    deleteTrade(id: ID!): Boolean!
    createNote(tradeId: ID!, content: String!): Note!
    updateNote(id: ID!, content: String!): Note!
    deleteNote(id: ID!): Boolean!
    updateProfile(input: ProfileInput!): Profile!
    importTrades(input: [TradeInput!]!): ImportResult!
    loadDemoTrades: Int!
    savePlaybookSetup(input: PlaybookInput!): PlaybookSetup!
    deletePlaybookSetup(id: ID!): Boolean!
    saveJournalEntry(input: JournalInput!): JournalEntry!
    deleteJournalEntry(date: String!): Boolean!
    logout(allSessions: Boolean): Boolean!
  }

  type Profile {
    displayName: String!
    pipValue: Float!
    theme: String!
    startingBalance: Float
    dailyLossLimit: Float
    maxTradesPerDay: Int
    monthlyTarget: Float
    maxRiskPct: Float
  }

  input ProfileInput {
    displayName: String
    pipValue: Float
    theme: String
    startingBalance: Float
    dailyLossLimit: Float
    maxTradesPerDay: Int
    monthlyTarget: Float
    maxRiskPct: Float
  }

  type PlaybookSetup {
    id: ID!
    name: String!
    description: String
    rules: [String!]!
    createdAt: String!
    updatedAt: String!
  }

  input PlaybookInput {
    id: ID
    name: String!
    description: String
    rules: [String!]
  }

  type JournalEntry {
    id: ID!
    date: String!
    premarket: String
    review: String
    mood: Int
    updatedAt: String!
  }

  input JournalInput {
    date: String!
    premarket: String
    review: String
    mood: Int
  }

  type ImportError {
    row: Int!
    message: String!
  }

  type ImportResult {
    imported: Int!
    rejected: Int!
    errors: [ImportError!]!
  }

  type TradeImage {
    id: ID!
    url: String!
    timeframe: String!
  }

  input TradeImageInput {
    url: String!
    timeframe: String
  }

  type TradePage {
    trades: [Trade!]!
    pagination: Pagination!
  }

  type Pagination {
    page: Int!
    limit: Int!
    total: Int!
    pages: Int!
  }

  type Trade {
    id: ID!
    asset: String!
    entry: Float!
    exit: Float!
    pnl: Float!
    pnlPercent: Float!
    status: String!
    direction: String!
    startDate: String!
    endDate: String!
    pips: Int
    review: String
    duration: String!
    noteCount: Int!
    notes: [Note!]!
    stopLoss: Float
    takeProfit: Float
    positionSize: Float
    fees: Float
    setup: String
    session: String
    emotion: String
    confidence: Int
    mistakes: [String!]!
    rMultiple: Float
    images: [TradeImage!]!
    imageCount: Int!
    actualPnl: Float
    followedPlan: Boolean
    rulesChecked: [String!]!
  }

  type Note {
    id: ID!
    tradeId: ID!
    content: String!
    createdAt: String!
    updatedAt: String!
  }

  type Stats {
    totalTrades: Int!
    winners: Int!
    losers: Int!
    breakeven: Int!
    winRate: Float!
    totalPnL: Float!
    avgWin: Float!
    avgLoss: Float!
    profitFactor: Float!
    notesCount: Int!
  }

  type Health {
    status: String!
    timestamp: String!
  }

  type User {
    id: ID!
    email: String!
    username: String
    emailVerified: Boolean!
    roles: [Role!]!
    permissions: [String!]!
    createdAt: String!
  }

  type Role {
    id: ID!
    name: String!
    description: String
  }

  type Session {
    id: ID!
    ipAddress: String
    userAgent: String
    lastActivity: String!
    expiresAt: String!
    isCurrent: Boolean!
  }

  type TwoFactorStatus {
    isEnabled: Boolean!
    method: String
    verifiedAt: String
  }

  input TradeInput {
    asset: String!
    entry: Float!
    exit: Float!
    direction: String!
    status: String!
    startDate: String!
    endDate: String!
    pips: Int
    review: String
    stopLoss: Float
    takeProfit: Float
    positionSize: Float
    fees: Float
    setup: String
    session: String
    emotion: String
    confidence: Int
    mistakes: [String!]
    images: [TradeImageInput!]
    actualPnl: Float
    followedPlan: Boolean
    rulesChecked: [String!]
  }
`);

async function buildGraphqlRoot(req) {
  const authData = await auth.authenticateRequest(req);
  const authenticatedUser = authData?.user || null;

  // Wrapper to catch errors and provide better error messages
  const wrapResolver = (fn, requiresAuth = true, defaultValue = null) => async (...args) => {
    // Check auth first if required
    if (requiresAuth && !authenticatedUser) {
      if (defaultValue !== null) return defaultValue;
      throw new Error('Authentication required');
    }

    try {
      return await fn(...args);
    } catch (error) {
      // Log server-side errors but don't leak internal details to client
      if (error.message !== 'Authentication required') {
        console.error('GraphQL resolver error:', error);
      }
      if (defaultValue !== null) return defaultValue;
      throw new Error(error.message || 'Internal server error');
    }
  };

  return {
    health: () => ({ status: 'ok', timestamp: new Date().toISOString() }),
    trades: wrapResolver(({ page, limit, status, direction, asset }) => tradeRoutes.getTradesPage({ page, limit, status, direction, asset, authUser: authenticatedUser }), true, { trades: [], pagination: { page: 1, limit: 10, total: 0, pages: 0 } }),
    trade: wrapResolver(({ id }) => tradeRoutes.getTradeById(parseInt(id, 10), authenticatedUser), true),
    allTrades: wrapResolver(() => tradeRoutes.getAllTradesForUser(authenticatedUser), true),
    myProfile: wrapResolver(() => tradeRoutes.getOwnProfile(authenticatedUser), true),
    updateProfile: wrapResolver(({ input }) => tradeRoutes.updateOwnProfile(authenticatedUser, input), true),
    importTrades: wrapResolver(({ input }) => tradeRoutes.importTrades(input, authenticatedUser), true),
    loadDemoTrades: wrapResolver(() => tradeRoutes.loadDemoTrades(authenticatedUser), true),
    playbook: wrapResolver(() => tradeRoutes.listPlaybook(authenticatedUser), true),
    savePlaybookSetup: wrapResolver(({ input }) => tradeRoutes.savePlaybookSetup(input, authenticatedUser), true),
    deletePlaybookSetup: wrapResolver(({ id }) => tradeRoutes.deletePlaybookSetup(parseInt(id, 10), authenticatedUser), true),
    journal: wrapResolver(() => tradeRoutes.listJournal(authenticatedUser), true),
    saveJournalEntry: wrapResolver(({ input }) => tradeRoutes.saveJournalEntry(input, authenticatedUser), true),
    deleteJournalEntry: wrapResolver(({ date }) => tradeRoutes.deleteJournalEntry(date, authenticatedUser), true),
    stats: wrapResolver(() => tradeRoutes.getFullStats(authenticatedUser), true, {
      totalTrades: 0, winners: 0, losers: 0, breakeven: 0,
      winRate: 0, totalPnL: 0, avgWin: 0, avgLoss: 0, profitFactor: 0, notesCount: 0
    }),
    notesByTrade: wrapResolver(({ tradeId }) => tradeRoutes.getNotesByTrade(parseInt(tradeId, 10), authenticatedUser), true),
    createTrade: wrapResolver(({ input }) => tradeRoutes.createTrade(input, authenticatedUser), true),
    updateTrade: wrapResolver(({ id, input }) => tradeRoutes.updateTrade(parseInt(id, 10), input, authenticatedUser), true),
    deleteTrade: wrapResolver(({ id }) => tradeRoutes.deleteTrade(parseInt(id, 10), authenticatedUser), true),
    createNote: wrapResolver(({ tradeId, content }) => tradeRoutes.createNote(parseInt(tradeId, 10), content, authenticatedUser), true),
    updateNote: wrapResolver(({ id, content }) => tradeRoutes.updateNote(parseInt(id, 10), content, authenticatedUser), true),
    deleteNote: wrapResolver(({ id }) => tradeRoutes.deleteNote(parseInt(id, 10), authenticatedUser), true),
    me: wrapResolver(() => authenticatedUser, true),
    sessions: wrapResolver(async () => {
      const sessions = await auth.getActiveSessions(authenticatedUser.id);
      const currentSessionHeader = req.headers['x-session-token'];
      const currentSessionId = currentSessionHeader?.split('.')[0];
      return sessions.map(s => ({
        id: s.id,
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        lastActivity: s.lastActivity.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: s.id === currentSessionId
      }));
    }, true),
    twoFactorStatus: wrapResolver(async () => {
      const status = await auth.get2FAStatus(authenticatedUser.id);
      return {
        isEnabled: status.isEnabled,
        method: status.method,
        verifiedAt: status.verifiedAt?.toISOString() || null
      };
    }, true),
    logout: wrapResolver(async ({ allSessions }) => {
      if (allSessions) {
        await auth.invalidateAllUserSessions(authenticatedUser.id);
        await auth.revokeAllUserRefreshTokens(authenticatedUser.id);
      }
      return true;
    }, true)
  };
}

// buildGraphqlRoot is async - the options function must await it, otherwise every resolver resolves to null
app.use('/graphql', graphqlHTTP(async (req) => ({ schema, rootValue: await buildGraphqlRoot(req), graphiql: NODE_ENV !== 'production' })));

// Development-only: rate limit management endpoints
if (NODE_ENV === 'development') {
  app.get('/api/debug/rate-limit-status', (req, res) => {
    const entries = Array.from(rateLimitStore.entries()).map(([key, value]) => ({
      ip: key,
      count: value.count,
      resetTime: new Date(value.resetTime).toISOString(),
      authenticated: value.authenticated
    }));
    res.json({
      storeSize: rateLimitStore.size,
      limits: {
        auth: RATE_LIMIT_MAX_REQUESTS_AUTH,
        unauth: RATE_LIMIT_MAX_REQUESTS_UNAUTH
      },
      entries
    });
  });

  app.post('/api/debug/clear-rate-limits', (req, res) => {
    rateLimitStore.clear();
    res.json({ message: 'Rate limits cleared' });
  });
}

// Routes
console.log('Loading auth routes...');
// Brute-force protection on credential endpoints (in addition to per-account lockout)
app.use(['/api/auth/login', '/api/auth/register', '/api/auth/password/forgot', '/api/auth/password/reset', '/api/auth/email/resend'], authRateLimit);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
console.log('Auth routes loaded at /api/auth');

app.use('/api/trades', tradeRoutes.router);
console.log('Trade routes loaded at /api/trades');

// Debug: List all registered routes
if (process.env.NODE_ENV !== 'production') {
  console.log('Registered routes:');
  const router = app.router || app._router;
  if (router?.stack) {
    router.stack.forEach((r) => {
      if (r.route && r.route.path) {
        console.log(`  ${Object.keys(r.route.methods)} ${r.route.path}`);
      } else if (r.name === 'router') {
        console.log(`  Router mounted at: ${r.regexp}`);
      }
    });
  }
}

// Error handling middleware
app.use((err, req, res, _next) => { // 4 args = Express error handler
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

module.exports = app;
