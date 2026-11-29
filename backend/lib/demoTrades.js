// Demo data shared by `npm run seed:demo` and the in-app "Load demo trades" button.
// Dates are relative to now so the demo always looks recent.

const daysAgo = (days, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
};

const DEMO_PLAYBOOK = [
  {
    name: 'London breakout',
    description: 'Trade the break of the Asian session range in the first hours of London.',
    rules: ['Clear Asian range (< 40 pips)', 'Break with a strong 15m close', 'Stop beyond the opposite side of the range', 'No high-impact news in the next hour'],
  },
  {
    name: 'Trend pullback',
    description: 'Join an established trend on a pullback to dynamic support/resistance.',
    rules: ['Higher-timeframe trend is clear', 'Pullback into the 4H 50 EMA or demand/supply', 'Confirmation candle on 1H', 'Minimum 1:2 reward-to-risk'],
  },
  {
    name: 'Range fade',
    description: 'Fade the edges of a well-defined range.',
    rules: ['Range tested at least twice on each side', 'Rejection wick at the edge', 'No news within 2 hours', 'Target the middle or opposite edge'],
  },
  {
    name: 'Opening range breakout',
    description: 'Indices: trade the break of the first 15 minutes after the cash open.',
    rules: ['Wait for the first 15m candle to close', 'Break with above-average volume', 'Stop at the middle of the opening range'],
  },
  {
    name: 'Breakout retest',
    description: 'Enter on the first retest of a broken level.',
    rules: ['Clean break of a key level', 'Retest holds on the 15m', 'Enter on confirmation, not anticipation'],
  },
];

function demoTrades() {
  return [
    {
      asset: 'EUR/USD', direction: 'long', entry: 1.0842, exit: 1.0884, stopLoss: 1.0820, takeProfit: 1.0890,
      positionSize: 100000, fees: 7, setup: 'London breakout', session: 'london', emotion: 'calm', confidence: 4, mistakes: [],
      followedPlan: true, open: daysAgo(52, 8, 15), minutes: 185,
      review: 'Clean break of the Asian range high with volume. Followed the plan and let it run into the target zone.',
      notes: ['Best execution of the month - this is the template for the London breakout.'],
    },
    {
      asset: 'BTC/USDT', direction: 'long', entry: 67250, exit: 68980, stopLoss: 66400, takeProfit: 69500,
      positionSize: 0.25, fees: 12, setup: 'Trend pullback', session: 'newyork', emotion: 'confident', confidence: 4, mistakes: [],
      followedPlan: true, open: daysAgo(47, 15, 30), minutes: 640,
      review: 'Bought the pullback to the 4H 50 EMA in a clear uptrend. Took profit just below the prior high.',
    },
    {
      asset: 'XAU/USD', direction: 'short', entry: 2412.5, exit: 2421.8, stopLoss: 2420, takeProfit: 2395,
      positionSize: 20, fees: 6, setup: 'Range fade', session: 'london', emotion: 'anxious', confidence: 2, mistakes: ['Moved stop'],
      followedPlan: false, open: daysAgo(41, 9, 45), minutes: 95,
      review: 'Faded the top of the range but news was due in an hour. Moved my stop instead of accepting the loss - lost more than planned.',
      notes: ['Rule: no range fades within 2 hours of red-folder news.', 'The stop move turned a -1R loss into -1.24R.'],
    },
    {
      asset: 'NAS100', direction: 'long', entry: 18420, exit: 18512, stopLoss: 18380, takeProfit: 18540,
      positionSize: 2, fees: 4, setup: 'Opening range breakout', session: 'newyork', emotion: 'confident', confidence: 5, mistakes: [],
      followedPlan: true, open: daysAgo(35, 15, 45), minutes: 70,
      review: 'Textbook ORB after the first 15 minutes. Strong breadth, held through one pullback.',
    },
    {
      asset: 'ETH/USDT', direction: 'short', entry: 3340, exit: 3392, stopLoss: 3375, takeProfit: 3260,
      positionSize: 3, fees: 9, setup: 'Trend pullback', session: 'asia', emotion: 'greedy', confidence: 2, mistakes: ['FOMO entry', 'Against trend'],
      followedPlan: false, open: daysAgo(30, 2, 10), minutes: 210,
      review: 'Shorted into a higher-timeframe uptrend because I missed the earlier move. No real setup.',
      notes: ['Classic FOMO - I was chasing the move I missed on BTC.'],
    },
    {
      asset: 'GBP/JPY', direction: 'long', entry: 199.42, exit: 200.18, stopLoss: 199.05, takeProfit: 200.30,
      positionSize: 500, fees: 5, setup: 'London breakout', session: 'london', emotion: 'calm', confidence: 4, mistakes: ['Early exit'],
      followedPlan: true, open: daysAgo(24, 8, 5), minutes: 150,
      review: 'Good breakout but closed 12 pips before target on a small wick. Should have trusted the plan.',
    },
    {
      asset: 'SOL/USDT', direction: 'long', entry: 148.2, exit: 147.1, stopLoss: 145.5, takeProfit: 155,
      positionSize: 60, fees: 5, setup: 'Breakout retest', session: 'overlap', emotion: 'frustrated', confidence: 3, mistakes: ['Revenge trade'],
      followedPlan: false, open: daysAgo(18, 13, 20), minutes: 45,
      review: 'Took this right after a loss to "make it back". Cut it quickly when the retest failed.',
    },
    {
      asset: 'EUR/USD', direction: 'short', entry: 1.0901, exit: 1.0901, stopLoss: 1.0925, takeProfit: 1.0850,
      positionSize: 100000, fees: 7, setup: 'Range fade', session: 'newyork', emotion: 'bored', confidence: 3, mistakes: [],
      followedPlan: true, open: daysAgo(12, 16, 0), minutes: 240, status: 'breakeven',
      review: 'Moved stop to breakeven after 1R and got tagged out before the move continued. Acceptable.',
    },
    {
      asset: 'XAU/USD', direction: 'long', entry: 2388, exit: 2409.6, stopLoss: 2380, takeProfit: 2410,
      positionSize: 15, fees: 6, setup: 'Trend pullback', session: 'london', emotion: 'confident', confidence: 5, mistakes: [],
      followedPlan: true, open: daysAgo(6, 10, 30), minutes: 320,
      review: 'Pullback into demand with bullish engulfing on 1H. Patient entry, held to target. 2.7R.',
    },
    {
      asset: 'US30', direction: 'short', entry: 39210, exit: 39092, stopLoss: 39280, takeProfit: 39050,
      positionSize: 1, fees: 3, setup: 'Opening range breakout', session: 'newyork', emotion: 'calm', confidence: 4, mistakes: ['Early exit'],
      followedPlan: true, open: daysAgo(2, 15, 40), minutes: 85,
      review: 'Broke the opening range low with momentum. Exited early ahead of lunch chop - left ~0.5R on the table.',
    },
  ];
}

const round = (v) => Math.round(v * 1e6) / 1e6;

// Insert demo trades (+ their notes) and playbook setups for a user. Skips anything that already exists.
async function insertDemoData(prisma, userId) {
  let trades = 0;
  for (const t of demoTrades()) {
    const exists = await prisma.trade.findFirst({ where: { userId, asset: t.asset, startDate: t.open } });
    if (exists) continue;
    const pnl = t.direction === 'long' ? t.exit - t.entry : t.entry - t.exit;
    const setup = DEMO_PLAYBOOK.find((p) => p.name === t.setup);
    const trade = await prisma.trade.create({
      data: {
        userId,
        asset: t.asset,
        direction: t.direction,
        entry: t.entry,
        exit: t.exit,
        pnl: round(pnl),
        pnlPercent: Math.round((pnl / t.entry) * 10000) / 100,
        status: t.status || (pnl > 0 ? 'winner' : pnl < 0 ? 'loser' : 'breakeven'),
        startDate: t.open,
        endDate: new Date(t.open.getTime() + t.minutes * 60000),
        duration: `${Math.floor(t.minutes / 60)}h ${t.minutes % 60}m`,
        review: t.review,
        stopLoss: t.stopLoss,
        takeProfit: t.takeProfit,
        positionSize: t.positionSize,
        fees: t.fees,
        setup: t.setup,
        session: t.session,
        emotion: t.emotion,
        confidence: t.confidence,
        mistakes: t.mistakes.length ? JSON.stringify(t.mistakes) : null,
        followedPlan: t.followedPlan,
        rulesChecked: setup ? JSON.stringify(t.followedPlan ? setup.rules : setup.rules.slice(0, 1)) : null,
      },
    });
    for (const content of t.notes || []) {
      await prisma.note.create({ data: { tradeId: trade.id, content } });
    }
    trades += 1;
  }

  let setups = 0;
  for (const p of DEMO_PLAYBOOK) {
    const exists = await prisma.playbookSetup.findUnique({ where: { userId_name: { userId, name: p.name } } });
    if (exists) continue;
    await prisma.playbookSetup.create({ data: { userId, name: p.name, description: p.description, rules: JSON.stringify(p.rules) } });
    setups += 1;
  }
  return { trades, setups };
}

module.exports = { demoTrades, DEMO_PLAYBOOK, insertDemoData };
