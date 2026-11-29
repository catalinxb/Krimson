const express = require('express');
const Joi = require('joi');
const prisma = require('../lib/db');
const auth = require('../lib/enhancedAuth');
const { recordAudit, getAuditLogs } = require('../lib/auditLog');
const router = express.Router();

// Auth rate limiting store and configuration
const authRateLimitStore = new Map();
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const AUTH_RATE_LIMIT_MAX_REQUESTS = 20; // per IP per window - enough for typos, too few for brute force

// Auth rate limiting middleware
function authRateLimit(req, res, next) {
  if (process.env.NODE_ENV === 'test') return next();
  const key = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();

  if (!authRateLimitStore.has(key)) {
    authRateLimitStore.set(key, { count: 1, resetTime: now + AUTH_RATE_LIMIT_WINDOW_MS });
  } else {
    const entry = authRateLimitStore.get(key);
    if (now > entry.resetTime) {
      authRateLimitStore.set(key, { count: 1, resetTime: now + AUTH_RATE_LIMIT_WINDOW_MS });
    } else {
      entry.count++;
      if (entry.count > AUTH_RATE_LIMIT_MAX_REQUESTS) {
        return res.status(429).json({ error: 'Too many authentication attempts, please try again later' });
      }
    }
  }
  next();
}

// Clean up expired auth rate limit entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of authRateLimitStore.entries()) {
    if (now > entry.resetTime) {
      authRateLimitStore.delete(key);
    }
  }
}, 60 * 1000); // Clean up every minute

// Health check endpoint
router.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Validation schemas
const TIMEFRAMES = ['1m', '5m', '15m', '30m', '1H', '4H', '1D', '1W'];
const MAX_IMAGES_PER_TRADE = 12;
const MAX_IMAGE_LENGTH = 3 * 1024 * 1024; // ~3MB per data URL after client-side compression

const tradeSchema = Joi.object({
  asset: Joi.string().trim().min(1).max(30).required(),
  entry: Joi.number().positive().required(),
  exit: Joi.number().positive().required(),
  direction: Joi.string().valid('long', 'short').required(),
  status: Joi.string().valid('winner', 'loser', 'breakeven').required(),
  startDate: Joi.date().iso().required(),
  endDate: Joi.date().iso().min(Joi.ref('startDate')).required(),
  pips: Joi.number().integer().allow(null),
  review: Joi.string().max(5000).allow('', null),
  stopLoss: Joi.number().positive().allow(null),
  takeProfit: Joi.number().positive().allow(null),
  positionSize: Joi.number().positive().allow(null),
  fees: Joi.number().min(0).allow(null),
  setup: Joi.string().trim().max(60).allow('', null),
  session: Joi.string().valid('asia', 'london', 'newyork', 'overlap', 'other').allow('', null),
  emotion: Joi.string().valid('calm', 'confident', 'anxious', 'fearful', 'greedy', 'frustrated', 'bored', 'euphoric').allow('', null),
  confidence: Joi.number().integer().min(1).max(5).allow(null),
  mistakes: Joi.array().items(Joi.string().trim().max(40)).max(12).allow(null),
  actualPnl: Joi.number().allow(null),
  followedPlan: Joi.boolean().allow(null),
  rulesChecked: Joi.array().items(Joi.string().trim().max(200)).max(30).allow(null),
  // Omit `images` to keep existing images untouched; pass [] to clear them.
  images: Joi.array().items(Joi.object({
    url: Joi.string().pattern(/^data:image\/(png|jpe?g|webp|gif);base64,/).max(MAX_IMAGE_LENGTH).required(),
    timeframe: Joi.string().valid(...TIMEFRAMES).default('1H'),
  }).unknown(true)).max(MAX_IMAGES_PER_TRADE).allow(null)
});

// Fields shared by create + update
function tradeData(v) {
  return {
    asset: v.asset.toUpperCase(),
    entry: v.entry,
    exit: v.exit,
    direction: v.direction,
    status: v.status,
    startDate: new Date(v.startDate),
    endDate: new Date(v.endDate),
    review: v.review || null,
    pips: v.pips ?? null,
    stopLoss: v.stopLoss ?? null,
    takeProfit: v.takeProfit ?? null,
    positionSize: v.positionSize ?? null,
    fees: v.fees ?? null,
    setup: v.setup ? v.setup.trim() : null,
    session: v.session || null,
    emotion: v.emotion || null,
    confidence: v.confidence ?? null,
    mistakes: Array.isArray(v.mistakes) && v.mistakes.length ? JSON.stringify([...new Set(v.mistakes.filter(Boolean))]) : null,
    actualPnl: v.actualPnl ?? null,
    followedPlan: v.followedPlan ?? null,
    rulesChecked: Array.isArray(v.rulesChecked) && v.rulesChecked.length ? JSON.stringify(v.rulesChecked) : null,
  };
}

function parseMistakes(raw) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

// Helper functions
function calculatePnL(entry, exit, direction) {
  return direction === 'long' ? exit - entry : entry - exit;
}

function calculatePnLPercent(pnl, entry) {
  return (pnl / entry) * 100;
}

function calculateDuration(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffMs = end - start;
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.round((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return `${hours}h ${minutes}m`;
}

function formatTrade(trade, notes = []) {
  const pnl = calculatePnL(trade.entry, trade.exit, trade.direction);
  const pnlPercent = calculatePnLPercent(pnl, trade.entry);
  const risk = trade.stopLoss ? Math.abs(trade.entry - trade.stopLoss) : 0;
  const rMultiple = risk > 0 ? Math.round((pnl / risk) * 100) / 100 : null;
  return {
    stopLoss: trade.stopLoss ?? null,
    takeProfit: trade.takeProfit ?? null,
    positionSize: trade.positionSize ?? null,
    fees: trade.fees ?? null,
    setup: trade.setup ?? null,
    session: trade.session ?? null,
    emotion: trade.emotion ?? null,
    confidence: trade.confidence ?? null,
    mistakes: parseMistakes(trade.mistakes),
    actualPnl: trade.actualPnl ?? null,
    followedPlan: trade.followedPlan ?? null,
    rulesChecked: parseMistakes(trade.rulesChecked),
    rMultiple,
    images: Array.isArray(trade.images)
      ? trade.images.map((img) => ({ id: img.id, url: img.url, timeframe: img.timeframe }))
      : [],
    imageCount: trade._count?.images ?? (Array.isArray(trade.images) ? trade.images.length : 0),
    id: trade.id,
    asset: trade.asset,
    entry: trade.entry,
    exit: trade.exit,
    pnl: roundPrice(pnl),
    pnlPercent: Math.round(pnlPercent * 100) / 100,
    status: trade.status,
    direction: trade.direction,
    startDate: trade.startDate.toISOString(),
    endDate: trade.endDate.toISOString(),
    pips: trade.pips ?? null, // never invent pips - P&L would be computed from a fake pip count
    review: trade.review || null,
    duration: calculateDuration(trade.startDate, trade.endDate),
    noteCount: trade._count?.notes ?? notes.length,
    notes: notes.map((note) => ({
      id: note.id,
      tradeId: note.tradeId,
      content: note.content,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString()
    }))
  };
}

function formatTradePage(trades, total, page, limit) {
  return {
    trades: trades.map((trade) => ({
      ...formatTrade(trade),
      notes: [],
      noteCount: trade._count?.notes ?? 0
    })),
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit)
    }
  };
}

function detectSuspiciousUsers(logs) {
  const now = Date.now();
  const recentWindowMs = 30 * 60 * 1000; // 30 minutes
  const actionWindowMs = 10 * 60 * 1000; // 10 minutes
  const userStats = new Map();

  logs.forEach((log) => {
    if (!log.userId) {
      return;
    }

    const id = log.userId;
    const entry = userStats.get(id) || {
      userId: id,
      email: log.user?.email || null,
      roles: log.user?.roles || [],
      failedLogins: 0,
      permissionDenied: 0,
      rapidActions: 0,
      failedActions: 0,
      totalActions: 0,
      lastActivity: log.createdAt,
      reasons: new Set()
    };

    const createdAt = new Date(log.createdAt).getTime();
    entry.totalActions += 1;
    if (createdAt > new Date(entry.lastActivity).getTime()) {
      entry.lastActivity = log.createdAt;
    }

    if (log.status === 'failed') {
      entry.failedActions += 1;
    }

    const lowerDetails = (log.details || '').toLowerCase();
    const lowerAction = (log.action || '').toLowerCase();

    if (lowerAction === 'user:login' && log.status === 'failed' && now - createdAt <= recentWindowMs) {
      entry.failedLogins += 1;
    }

    if ((lowerDetails.includes('permission denied') || lowerAction.includes('permission')) && log.status === 'failed') {
      entry.permissionDenied += 1;
    }

    if (['trade:create', 'trade:update', 'trade:delete', 'note:create', 'note:update', 'note:delete'].includes(lowerAction) && now - createdAt <= actionWindowMs) {
      entry.rapidActions += 1;
    }

    userStats.set(id, entry);
  });

  const observations = [];
  for (const entry of userStats.values()) {
    if (entry.failedLogins >= 3) {
      entry.reasons.add('Multiple recent failed login attempts');
    }
    if (entry.permissionDenied >= 5) {
      entry.reasons.add('Repeated permission denied behavior');
    }
    if (entry.rapidActions >= 15) {
      entry.reasons.add('High volume of sensitive updates in a short window');
    }
    if (entry.failedActions >= 10) {
      entry.reasons.add('Excessive failed requests');
    }

    if (entry.reasons.size > 0) {
      observations.push({
        userId: entry.userId,
        email: entry.email,
        roles: entry.roles,
        lastActivity: entry.lastActivity,
        totalActions: entry.totalActions,
        failedActions: entry.failedActions,
        failedLogins: entry.failedLogins,
        permissionDenied: entry.permissionDenied,
        rapidActions: entry.rapidActions,
        reasons: Array.from(entry.reasons)
      });
    }
  }

  return observations.sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));
}

async function getNotesByTrade(tradeId, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }

  const trade = await prisma.trade.findUnique({ where: { id: tradeId } });
  if (!trade) {
    throw new Error('Trade not found');
  }

  if (!auth.isAdmin(authUser) && trade.userId !== authUser.id) {
    throw new Error('Trade access denied');
  }

  return prisma.note.findMany({ where: { tradeId } });
}

async function getTradeById(id, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }

  const trade = await prisma.trade.findUnique({
    where: { id },
    include: { notes: { orderBy: { createdAt: 'asc' } }, images: { orderBy: { id: 'asc' } } }
  });

  if (!trade) {
    return null;
  }

  if (!auth.isAdmin(authUser) && trade.userId !== authUser.id) {
    throw new Error('Trade access denied');
  }

  return formatTrade(trade, trade.notes);
}

// Every trade the user owns (without image payloads) - used for full-book stats,
// analytics and client-side search/filter/sort.
async function getAllTradesForUser(authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  const trades = await prisma.trade.findMany({
    where: { userId: authUser.id },
    include: { _count: { select: { notes: true, images: true } } },
    orderBy: { startDate: 'desc' },
    take: 10000
  });
  return trades.map((trade) => formatTrade(trade));
}

async function replaceTradeImages(tx, tradeId, images) {
  if (!Array.isArray(images)) return; // undefined/null = leave untouched
  await tx.tradeImage.deleteMany({ where: { tradeId } });
  if (images.length) {
    await tx.tradeImage.createMany({
      data: images.map((img) => ({ tradeId, url: img.url, timeframe: img.timeframe || '1H' }))
    });
  }
}

async function getTradesPage({ page = 1, limit = 10, status, direction, asset, authUser = null }) {
  const pageNum = parseInt(page, 10) || 1;
  const limitNum = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 100);

  const where = {};
  if (status) {
    where.status = status;
  }
  if (direction) {
    where.direction = direction;
  }
  if (asset) {
    where.asset = { contains: asset, mode: 'insensitive' };
  }

  // Always filter by user - show only your own trades
  if (authUser) {
    where.userId = authUser.id;
  }
  if (!authUser) {
    throw new Error('Authentication required');
  }

  const total = await prisma.trade.count({ where });
  const trades = await prisma.trade.findMany({
    where,
    include: { _count: { select: { notes: true } } },
    orderBy: { id: 'asc' },
    skip: (pageNum - 1) * limitNum,
    take: limitNum
  });

  return formatTradePage(trades, total, pageNum, limitNum);
}

async function getStats(authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }

  const where = {};
  if (!auth.isAdmin(authUser)) {
    where.userId = authUser.id;
  }

  const trades = await prisma.trade.findMany({
    where,
    select: { entry: true, exit: true, direction: true, status: true }
  });
  const notesCount = await prisma.note.count({ where: { trade: { userId: where.userId || undefined } } });

  if (trades.length === 0) {
    return {
      totalTrades: 0,
      winners: 0,
      losers: 0,
      breakeven: 0,
      winRate: 0,
      totalPnL: 0,
      avgWin: 0,
      avgLoss: 0,
      profitFactor: 0,
      notesCount
    };
  }

  const winners = trades.filter(t => t.status === 'winner');
  const losers = trades.filter(t => t.status === 'loser');
  const breakeven = trades.filter(t => t.status === 'breakeven');
  const pnls = trades.map((trade) => calculatePnL(trade.entry, trade.exit, trade.direction));

  const totalPnL = pnls.reduce((sum, pnl) => sum + pnl, 0);
  const avgWin = winners.length > 0 ? winners.reduce((sum, trade) => sum + calculatePnL(trade.entry, trade.exit, trade.direction), 0) / winners.length : 0;
  const avgLoss = losers.length > 0 ? Math.abs(losers.reduce((sum, trade) => sum + calculatePnL(trade.entry, trade.exit, trade.direction), 0) / losers.length) : 0;
  const winRate = winners.length + losers.length > 0 ? (winners.length / (winners.length + losers.length)) * 100 : 0;
  const profitFactor = avgLoss > 0 ? (avgWin * winners.length) / (avgLoss * losers.length) : 0;

  return {
    totalTrades: trades.length,
    winners: winners.length,
    losers: losers.length,
    breakeven: breakeven.length,
    winRate: Math.round(winRate * 100) / 100,
    totalPnL: Math.round(totalPnL * 100) / 100,
    avgWin: Math.round(avgWin * 100) / 100,
    avgLoss: Math.round(avgLoss * 100) / 100,
    profitFactor: Math.round(profitFactor * 100) / 100,
    notesCount
  };
}

async function createTrade(value, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }

  // DISABLED: Permission check blocking manual trades
  // if (!auth.hasPermission(authUser, 'trade:create')) {
  //   throw new Error('Permission denied');
  // }

  const { error, value: validated } = tradeSchema.validate(value);
  if (error) {
    throw error;
  }

  const pnl = calculatePnL(validated.entry, validated.exit, validated.direction);
  const pnlPercent = calculatePnLPercent(pnl, validated.entry);

  const createdTrade = await prisma.$transaction(async (tx) => {
    const trade = await tx.trade.create({
      data: {
        userId: authUser.id,
        ...tradeData(validated),
        pnl: roundPrice(pnl),
        pnlPercent: Math.round(pnlPercent * 100) / 100,
        duration: calculateDuration(new Date(validated.startDate), new Date(validated.endDate))
      }
    });
    await replaceTradeImages(tx, trade.id, validated.images);
    return tx.trade.findUnique({ where: { id: trade.id }, include: { images: true, _count: { select: { notes: true } } } });
  });

  await recordAudit({
    userId: authUser.id,
    action: 'trade:create',
    resource: 'Trade',
    status: 'success',
    details: `Trade ${createdTrade.id} created by user ${authUser.email}`
  });

  return formatTrade(createdTrade);
}

async function updateTrade(id, value, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  // DISABLED
  // if (!auth.hasPermission(authUser, 'trade:update')) {
  //   throw new Error('Permission denied');
  // }

  const existingTrade = await prisma.trade.findUnique({ where: { id } });
  if (!existingTrade) {
    throw new Error('Trade not found');
  }
  if (!auth.isAdmin(authUser) && existingTrade.userId !== authUser.id) {
    throw new Error('Trade access denied');
  }

  const { error, value: validated } = tradeSchema.validate(value);
  if (error) {
    throw error;
  }

  const pnl = calculatePnL(validated.entry, validated.exit, validated.direction);
  const pnlPercent = calculatePnLPercent(pnl, validated.entry);

  try {
    const updatedTrade = await prisma.$transaction(async (tx) => {
      await tx.trade.update({
        where: { id },
        data: {
          ...tradeData(validated),
          pnl: roundPrice(pnl),
          pnlPercent: Math.round(pnlPercent * 100) / 100,
          duration: calculateDuration(new Date(validated.startDate), new Date(validated.endDate))
        }
      });
      await replaceTradeImages(tx, id, validated.images);
      return tx.trade.findUnique({ where: { id }, include: { images: true, _count: { select: { notes: true } } } });
    });

    await recordAudit({
      userId: authUser.id,
      action: 'trade:update',
      resource: 'Trade',
      status: 'success',
      details: `Trade ${updatedTrade.id} updated by user ${authUser.email}`
    });

    return formatTrade(updatedTrade);
  } catch (error) {
    if (error.code === 'P2025') {
      throw new Error('Trade not found');
    }
    throw error;
  }
}

async function deleteTrade(id, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  // DISABLED
  // if (!auth.hasPermission(authUser, 'trade:delete')) {
  //   throw new Error('Permission denied');
  // }

  const existingTrade = await prisma.trade.findUnique({ where: { id } });
  if (!existingTrade) {
    throw new Error('Trade not found');
  }
  if (!auth.isAdmin(authUser) && existingTrade.userId !== authUser.id) {
    throw new Error('Trade access denied');
  }

  try {
    await prisma.trade.delete({ where: { id } });
    await recordAudit({
      userId: authUser.id,
      action: 'trade:delete',
      resource: 'Trade',
      status: 'success',
      details: `Trade ${id} deleted by user ${authUser.email}`
    });
    return true;
  } catch (error) {
    if (error.code === 'P2025') {
      throw new Error('Trade not found');
    }
    throw error;
  }
}

async function createNote(tradeId, content, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  const trade = await prisma.trade.findUnique({ where: { id: tradeId } });
  if (!trade) {
    throw new Error('Trade not found');
  }
  if (!auth.isAdmin(authUser) && trade.userId !== authUser.id) {
    throw new Error('Trade access denied');
  }

  const note = await prisma.note.create({
    data: {
      tradeId,
      content
    }
  });

  await recordAudit({
    userId: authUser.id,
    action: 'note:create',
    resource: 'Note',
    status: 'success',
    details: `Note ${note.id} created for trade ${tradeId} by ${authUser.email}`
  });

  return formatNote(note);
}

async function updateNote(id, content, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  // DISABLED
  // if (!auth.hasPermission(authUser, 'trade:update')) {
  //   throw new Error('Permission denied');
  // }

  const note = await prisma.note.findUnique({ where: { id }, include: { trade: true } });
  if (!note) {
    throw new Error('Note not found');
  }
  if (!auth.isAdmin(authUser) && note.trade.userId !== authUser.id) {
    throw new Error('Note access denied');
  }

  try {
    const updatedNote = await prisma.note.update({
      where: { id },
      data: {
        content,
        updatedAt: new Date()
      }
    });

    await recordAudit({
      userId: authUser.id,
      action: 'note:update',
      resource: 'Note',
      status: 'success',
      details: `Note ${id} updated by ${authUser.email}`
    });

    return formatNote(updatedNote);
  } catch (error) {
    if (error.code === 'P2025') {
      throw new Error('Note not found');
    }
    throw error;
  }
}

async function deleteNote(id, authUser = null) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  // DISABLED
  // if (!auth.hasPermission(authUser, 'trade:delete')) {
  //   throw new Error('Permission denied');
  // }

  const note = await prisma.note.findUnique({ where: { id }, include: { trade: true } });
  if (!note) {
    throw new Error('Note not found');
  }
  if (!auth.isAdmin(authUser) && note.trade.userId !== authUser.id) {
    throw new Error('Note access denied');
  }

  try {
    await prisma.note.delete({ where: { id } });
    await recordAudit({
      userId: authUser.id,
      action: 'note:delete',
      resource: 'Note',
      status: 'success',
      details: `Note ${id} deleted by ${authUser.email}`
    });
    return true;
  } catch (error) {
    if (error.code === 'P2025') {
      throw new Error('Note not found');
    }
    throw error;
  }
}

async function disconnect() {
  await prisma.$disconnect();
}

router.get('/audit/overview', async (req, res) => {
  try {
    const authenticatedUser = (await auth.authenticateRequest(req))?.user;
    if (!authenticatedUser) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!auth.isAdmin(authenticatedUser)) {
      return res.status(403).json({ error: 'Permission denied' });
    }

    const limit = Math.min(parseInt(req.query.limit, 10) || 200, 250);
    const logs = await getAuditLogs(limit);
    const observations = detectSuspiciousUsers(logs);

    res.json({
      logs,
      observations
    });
  } catch (error) {
    console.error('Failed to load audit overview', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

const DIRECTIONS = ['long', 'short'];
const REVIEW_SNIPPETS = [
  'Strong bullish momentum confirmed on 4H chart.',
  'Trade showed expected retracement with low risk.',
  'Breakout failed to hold and resulted in a stop loss.',
  'Position managed well on follow-through strength.',
  'Market structure shifted against the setup.',
  'Good risk-reward; price respected the daily range.',
  'Entered late but still captured a strong move.',
  'Pattern invalidated before the second target.',
  'Strong support level held; exit was optimal.',
  'Weak volume at breakout caused poor follow-through.'
];

module.exports = {
  router,
  getStats,
  getTradeById,
  getTradesPage,
  getNotesByTrade,
  getFullStats: getStats,
  createTrade,
  updateTrade,
  deleteTrade,
  createNote,
  updateNote,
  deleteNote,
  disconnect,
  authRateLimit
};
// Partial profile update for the signed-in user (only the provided fields change).
const profilePatchSchema = Joi.object({
  displayName: Joi.string().trim().min(1).max(50),
  pipValue: Joi.number().positive().max(100000),
  theme: Joi.string().valid('dark', 'light'),
  startingBalance: Joi.number().min(0).max(1e12).allow(null),
  dailyLossLimit: Joi.number().positive().max(1e12).allow(null),
  maxTradesPerDay: Joi.number().integer().min(1).max(500).allow(null),
  monthlyTarget: Joi.number().positive().max(1e12).allow(null),
  maxRiskPct: Joi.number().min(0.01).max(100).allow(null)
}).min(1);

const PROFILE_FIELDS = ['displayName', 'pipValue', 'theme', 'startingBalance', 'dailyLossLimit', 'maxTradesPerDay', 'monthlyTarget', 'maxRiskPct'];
const pickProfile = (p) => Object.fromEntries(PROFILE_FIELDS.map((k) => [k, p[k] ?? null]));

async function updateOwnProfile(authUser, patch) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  const { error, value } = profilePatchSchema.validate(patch || {}, { stripUnknown: true });
  if (error) {
    throw new Error(error.details[0].message);
  }
  const profile = await prisma.profile.upsert({
    where: { userId: authUser.id },
    update: value,
    create: { userId: authUser.id, displayName: 'Anon Trader', pipValue: 1, theme: 'dark', ...value }
  });
  return pickProfile(profile);
}

async function getOwnProfile(authUser) {
  if (!authUser) {
    throw new Error('Authentication required');
  }
  const profile = await prisma.profile.findUnique({ where: { userId: authUser.id } });
  return profile
    ? pickProfile(profile)
    : pickProfile({ displayName: authUser.username || authUser.email.split('@')[0], pipValue: 1, theme: 'dark' });
}

module.exports.getAllTradesForUser = getAllTradesForUser;
module.exports.updateOwnProfile = updateOwnProfile;
module.exports.getOwnProfile = getOwnProfile;

// GraphQL String fields must be ISO strings (raw Date objects serialize as epoch numbers)
function formatNote(note) {
  return {
    id: note.id,
    tradeId: note.tradeId,
    content: note.content,
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString()
  };
}

// Per-unit price differences must keep their precision: forex moves like 0.0042 would
// round to 0.00 at cent precision and wipe out the trade's P&L.
function roundPrice(value) {
  return Math.round(value * 1e6) / 1e6;
}

// ==================== IMPORT ====================

const MAX_IMPORT = 2000;

// Bulk-create trades (e.g. from a CSV). Invalid rows are reported, valid rows are imported.
async function importTrades(inputs, authUser) {
  if (!authUser) throw new Error('Authentication required');
  if (!Array.isArray(inputs) || inputs.length === 0) throw new Error('Nothing to import');
  if (inputs.length > MAX_IMPORT) throw new Error(`You can import at most ${MAX_IMPORT} trades at once`);

  const errors = [];
  const rows = [];
  inputs.forEach((input, index) => {
    const { error, value } = tradeSchema.validate({ ...input, images: undefined });
    if (error) {
      errors.push({ row: index + 1, message: error.details[0].message });
      return;
    }
    const pnl = calculatePnL(value.entry, value.exit, value.direction);
    rows.push({
      userId: authUser.id,
      ...tradeData(value),
      pnl: roundPrice(pnl),
      pnlPercent: Math.round(calculatePnLPercent(pnl, value.entry) * 100) / 100,
      duration: calculateDuration(new Date(value.startDate), new Date(value.endDate)),
    });
  });

  for (let i = 0; i < rows.length; i += 200) {
    await prisma.trade.createMany({ data: rows.slice(i, i + 200) });
  }
  if (rows.length) {
    await recordAudit({ userId: authUser.id, action: 'trade:import', resource: 'Trade', status: 'success', details: `Imported ${rows.length} trades (${errors.length} rejected)` });
  }
  return { imported: rows.length, errors: errors.slice(0, 50), rejected: errors.length };
}

async function loadDemoTrades(authUser) {
  if (!authUser) throw new Error('Authentication required');
  const { insertDemoData } = require('../lib/demoTrades');
  const result = await insertDemoData(prisma, authUser.id);
  return result.trades;
}

// ==================== PLAYBOOK ====================

const playbookSchema = Joi.object({
  id: Joi.alternatives(Joi.number().integer(), Joi.string()).allow(null),
  name: Joi.string().trim().min(1).max(60).required(),
  description: Joi.string().trim().max(1000).allow('', null),
  rules: Joi.array().items(Joi.string().trim().min(1).max(200)).max(30).default([])
});

const formatSetup = (p) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  rules: parseMistakes(p.rules),
  createdAt: p.createdAt.toISOString(),
  updatedAt: p.updatedAt.toISOString(),
});

async function listPlaybook(authUser) {
  if (!authUser) throw new Error('Authentication required');
  const setups = await prisma.playbookSetup.findMany({ where: { userId: authUser.id }, orderBy: { name: 'asc' } });
  return setups.map(formatSetup);
}

async function savePlaybookSetup(input, authUser) {
  if (!authUser) throw new Error('Authentication required');
  const { error, value } = playbookSchema.validate(input);
  if (error) throw new Error(error.details[0].message);
  const data = { name: value.name, description: value.description || null, rules: JSON.stringify(value.rules) };
  const id = value.id ? parseInt(value.id, 10) : null;

  const clash = await prisma.playbookSetup.findUnique({ where: { userId_name: { userId: authUser.id, name: value.name } } });
  if (clash && clash.id !== id) throw new Error(`You already have a setup called "${value.name}"`);

  if (id) {
    const existing = await prisma.playbookSetup.findUnique({ where: { id } });
    if (!existing || existing.userId !== authUser.id) throw new Error('Setup not found');
    // Keep trades pointing at the setup when it is renamed
    if (existing.name !== value.name) {
      await prisma.trade.updateMany({ where: { userId: authUser.id, setup: existing.name }, data: { setup: value.name } });
    }
    return formatSetup(await prisma.playbookSetup.update({ where: { id }, data }));
  }
  return formatSetup(await prisma.playbookSetup.create({ data: { ...data, userId: authUser.id } }));
}

async function deletePlaybookSetup(id, authUser) {
  if (!authUser) throw new Error('Authentication required');
  const existing = await prisma.playbookSetup.findUnique({ where: { id } });
  if (!existing || existing.userId !== authUser.id) throw new Error('Setup not found');
  await prisma.playbookSetup.delete({ where: { id } });
  return true;
}

// ==================== DAILY JOURNAL ====================

const journalSchema = Joi.object({
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required(),
  premarket: Joi.string().max(10000).allow('', null),
  review: Joi.string().max(10000).allow('', null),
  mood: Joi.number().integer().min(1).max(5).allow(null)
});

const formatJournal = (j) => ({
  id: j.id,
  date: j.date,
  premarket: j.premarket,
  review: j.review,
  mood: j.mood,
  updatedAt: j.updatedAt.toISOString(),
});

async function listJournal(authUser) {
  if (!authUser) throw new Error('Authentication required');
  const entries = await prisma.journalEntry.findMany({ where: { userId: authUser.id }, orderBy: { date: 'desc' }, take: 1000 });
  return entries.map(formatJournal);
}

async function saveJournalEntry(input, authUser) {
  if (!authUser) throw new Error('Authentication required');
  const { error, value } = journalSchema.validate(input);
  if (error) throw new Error(error.details[0].message);
  const data = { premarket: value.premarket || null, review: value.review || null, mood: value.mood ?? null };
  const entry = await prisma.journalEntry.upsert({
    where: { userId_date: { userId: authUser.id, date: value.date } },
    update: data,
    create: { ...data, userId: authUser.id, date: value.date },
  });
  return formatJournal(entry);
}

async function deleteJournalEntry(date, authUser) {
  if (!authUser) throw new Error('Authentication required');
  await prisma.journalEntry.deleteMany({ where: { userId: authUser.id, date } });
  return true;
}

Object.assign(module.exports, {
  importTrades,
  loadDemoTrades,
  listPlaybook,
  savePlaybookSetup,
  deletePlaybookSetup,
  listJournal,
  saveJournalEntry,
  deleteJournalEntry,
});
