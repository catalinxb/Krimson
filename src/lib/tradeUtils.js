// Trade utilities: constants, P&L maths and the analytics engine.

// Chart palette - validated (dataviz validate_palette.js) for CVD separation and
// lightness on both the light (#ffffff) and dark (#131316) surfaces.
export const CHART_COLORS = {
    win: "#0d9488",
    loss: "#e11d48",
    breakeven: "#ca8a04",
    crimson: "#dc2626",
};

export const TIMEFRAMES = ["1m", "5m", "15m", "30m", "1H", "4H", "1D", "1W"];

export const SESSIONS = [
    { value: "asia", label: "Asia" },
    { value: "london", label: "London" },
    { value: "newyork", label: "New York" },
    { value: "overlap", label: "London/NY overlap" },
    { value: "other", label: "Other" },
];

export const EMOTIONS = [
    { value: "calm", label: "Calm" },
    { value: "confident", label: "Confident" },
    { value: "anxious", label: "Anxious" },
    { value: "fearful", label: "Fearful" },
    { value: "greedy", label: "Greedy" },
    { value: "frustrated", label: "Frustrated" },
    { value: "bored", label: "Bored" },
    { value: "euphoric", label: "Euphoric" },
];

export const COMMON_MISTAKES = [
    "FOMO entry",
    "Moved stop",
    "No stop loss",
    "Oversized",
    "Early exit",
    "Revenge trade",
    "Against trend",
    "Ignored plan",
];

export const labelOf = (list, value) => list.find((x) => x.value === value)?.label || value || "—";

// Net P&L in account currency.
// Priority: actual P&L (e.g. broker import) > pips x pip value > price move x position size > price move. Fees are always subtracted.
export function getAdjustedPnl(trade, profile) {
    let base;
    if (trade?.actualPnl != null && trade.actualPnl !== "") {
        base = Number(trade.actualPnl);
    } else if (trade?.pips != null && typeof profile?.pipValue === "number") {
        base = trade.pips * profile.pipValue;
    } else if (trade?.positionSize) {
        base = (trade.pnl ?? 0) * trade.positionSize;
    } else {
        base = trade?.pnl ?? 0;
    }
    return base - (Number(trade?.fees) || 0);
}

export function getRMultiple(trade) {
    if (trade?.rMultiple != null) return trade.rMultiple;
    const { entry, exit, stopLoss, direction } = trade || {};
    if (!stopLoss || !entry || !exit) return null;
    const risk = Math.abs(entry - stopLoss);
    if (!risk) return null;
    const move = direction === "long" ? exit - entry : entry - exit;
    return Math.round((move / risk) * 100) / 100;
}

export function formatMoney(value, { sign = false, compact = false } = {}) {
    const n = Number.isFinite(value) ? value : 0;
    const abs = Math.abs(n);
    const formatted = compact && abs >= 10000
        ? abs.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 1 })
        : abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (n < 0) return `-$${formatted}`;
    return `${sign && n > 0 ? "+" : ""}$${formatted}`;
}

export const formatR = (r) => (r == null || !Number.isFinite(r) ? "—" : `${r > 0 ? "+" : ""}${r.toFixed(2)}R`);

const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Group trades by a key and summarise each bucket.
function groupBy(trades, keyFn, pnlOf) {
    const map = new Map();
    trades.forEach((t) => {
        const keys = [].concat(keyFn(t)).filter((k) => k !== null && k !== undefined && k !== "");
        keys.forEach((key) => {
            if (!map.has(key)) map.set(key, { key, trades: 0, wins: 0, losses: 0, pnl: 0, rSum: 0, rCount: 0 });
            const g = map.get(key);
            const pnl = pnlOf(t);
            const r = getRMultiple(t);
            g.trades += 1;
            g.pnl += pnl;
            if (t.status === "winner") g.wins += 1;
            if (t.status === "loser") g.losses += 1;
            if (r != null) { g.rSum += r; g.rCount += 1; }
        });
    });
    return [...map.values()].map((g) => ({
        ...g,
        winRate: g.wins + g.losses ? (g.wins / (g.wins + g.losses)) * 100 : 0,
        avgR: g.rCount ? g.rSum / g.rCount : null,
        avgPnl: g.trades ? g.pnl / g.trades : 0,
    }));
}

// Aggregate everything the dashboard and analytics pages need.
export function computeTradeStats(trades, profile) {
    const valid = trades.filter((t) => t && !Number.isNaN(new Date(t.startDate).getTime()));
    const pnlOf = (t) => getAdjustedPnl(t, profile);

    const winners = valid.filter((t) => t.status === "winner");
    const losers = valid.filter((t) => t.status === "loser");
    const breakeven = valid.filter((t) => t.status === "breakeven");

    const totalPnL = valid.reduce((s, t) => s + pnlOf(t), 0);
    const grossProfit = winners.reduce((s, t) => s + Math.max(0, pnlOf(t)), 0);
    const grossLoss = Math.abs(losers.reduce((s, t) => s + Math.min(0, pnlOf(t)), 0));
    const decided = winners.length + losers.length;
    const winRate = decided ? (winners.length / decided) * 100 : 0;
    const avgProfit = winners.length ? grossProfit / winners.length : 0;
    const avgLoss = losers.length ? grossLoss / losers.length : 0;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
    const expectancy = valid.length ? totalPnL / valid.length : 0;
    const totalFees = valid.reduce((s, t) => s + (Number(t.fees) || 0), 0);

    const rValues = valid.map(getRMultiple).filter((r) => r != null);
    const avgR = rValues.length ? rValues.reduce((a, b) => a + b, 0) / rValues.length : null;

    // Chronological pass: equity curve, drawdown, streaks, risk as % of balance
    const startingBalance = Number(profile?.startingBalance) > 0 ? Number(profile.startingBalance) : null;
    const chrono = [...valid].sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
    let equity = 0;
    let peak = 0;
    let maxDrawdown = 0;
    let maxDrawdownPct = 0;
    const riskPcts = [];
    let curWin = 0;
    let curLoss = 0;
    let bestWinStreak = 0;
    let worstLossStreak = 0;
    const equityCurve = chrono.map((t, i) => {
        if (startingBalance) {
            const risk = getRiskAmount(t, profile);
            if (risk) riskPcts.push((risk / (startingBalance + equity)) * 100);
        }
        equity += pnlOf(t);
        peak = Math.max(peak, equity);
        const drawdown = equity - peak;
        maxDrawdown = Math.min(maxDrawdown, drawdown);
        if (startingBalance) maxDrawdownPct = Math.min(maxDrawdownPct, (drawdown / (startingBalance + peak)) * 100);
        if (t.status === "winner") { curWin += 1; curLoss = 0; }
        else if (t.status === "loser") { curLoss += 1; curWin = 0; }
        bestWinStreak = Math.max(bestWinStreak, curWin);
        worstLossStreak = Math.max(worstLossStreak, curLoss);
        return {
            index: i + 1,
            label: new Date(t.startDate).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" }),
            asset: t.asset,
            equity: Math.round(equity * 100) / 100,
            balance: startingBalance ? Math.round((startingBalance + equity) * 100) / 100 : null,
            drawdown: Math.round(drawdown * 100) / 100,
        };
    });

    // Plan adherence: trades where the trader recorded whether they followed their playbook
    const planGroup = (flag) => {
        const list = valid.filter((t) => t.followedPlan === flag);
        const w = list.filter((t) => t.status === "winner").length;
        const l = list.filter((t) => t.status === "loser").length;
        const pnl = list.reduce((s, t) => s + pnlOf(t), 0);
        return { trades: list.length, pnl, avgPnl: list.length ? pnl / list.length : 0, winRate: w + l ? (w / (w + l)) * 100 : 0 };
    };
    const plan = { followed: planGroup(true), broke: planGroup(false) };
    plan.rated = plan.followed.trades + plan.broke.trades;
    plan.adherence = plan.rated ? (plan.followed.trades / plan.rated) * 100 : null;
    const currentStreak = curWin ? { type: "win", count: curWin } : curLoss ? { type: "loss", count: curLoss } : { type: "none", count: 0 };

    // Daily P&L (local calendar day of entry)
    const daily = {};
    valid.forEach((t) => {
        const k = dayKey(new Date(t.startDate));
        if (!daily[k]) daily[k] = { pnl: 0, count: 0 };
        daily[k].pnl += pnlOf(t);
        daily[k].count += 1;
    });

    // Monthly P&L
    const monthlyMap = {};
    valid.forEach((t) => {
        const d = new Date(t.startDate);
        const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
        if (!monthlyMap[key]) {
            monthlyMap[key] = {
                key,
                month: d.toLocaleString(undefined, { month: "short" }) + " '" + String(d.getFullYear()).slice(-2),
                pnl: 0,
                trades: 0,
            };
        }
        monthlyMap[key].pnl += pnlOf(t);
        monthlyMap[key].trades += 1;
    });
    const monthlyPnL = Object.values(monthlyMap).sort((a, b) => a.key.localeCompare(b.key));

    // Breakdowns
    const byAsset = groupBy(valid, (t) => t.asset, pnlOf).sort((a, b) => b.pnl - a.pnl);
    const bySetup = groupBy(valid, (t) => t.setup || null, pnlOf).sort((a, b) => b.pnl - a.pnl);
    const bySession = groupBy(valid, (t) => t.session || null, pnlOf).sort((a, b) => b.pnl - a.pnl);
    const byEmotion = groupBy(valid, (t) => t.emotion || null, pnlOf).sort((a, b) => b.pnl - a.pnl);
    const byDirection = groupBy(valid, (t) => t.direction, pnlOf);
    const byMistake = groupBy(valid, (t) => t.mistakes || [], pnlOf).sort((a, b) => a.pnl - b.pnl);
    const weekdayGroups = groupBy(valid, (t) => new Date(t.startDate).getDay(), pnlOf);
    const byWeekday = [1, 2, 3, 4, 5, 6, 0].map((d) => {
        const g = weekdayGroups.find((x) => x.key === d);
        return { key: WEEKDAYS[d], trades: g?.trades || 0, pnl: g?.pnl || 0, winRate: g?.winRate || 0 };
    });
    const hourGroups = groupBy(valid, (t) => new Date(t.startDate).getHours(), pnlOf);
    const byHour = Array.from({ length: 24 }, (_, h) => {
        const g = hourGroups.find((x) => x.key === h);
        return { key: `${pad(h)}:00`, hour: h, trades: g?.trades || 0, pnl: g?.pnl || 0, winRate: g?.winRate || 0 };
    });

    // R-multiple distribution (buckets of 0.5R from <=-3 to >=+3)
    const rBuckets = [];
    const fmtR = (v) => `${v > 0 ? "+" : ""}${v}R`;
    for (let b = -3; b <= 3; b += 0.5) {
        const range = b === -3 ? `≤ ${fmtR(-2.5)}` : b === 3 ? `≥ ${fmtR(3)}` : `${fmtR(b)} to ${fmtR(b + 0.5)}`;
        rBuckets.push({ from: b, label: fmtR(b), range, count: 0 });
    }
    rValues.forEach((r) => {
        const clamped = Math.max(-3, Math.min(3, r));
        const idx = Math.min(rBuckets.length - 1, Math.floor((clamped + 3) / 0.5));
        rBuckets[idx].count += 1;
    });

    const pnlSorted = [...valid].sort((a, b) => pnlOf(b) - pnlOf(a));

    return {
        startingBalance,
        balance: startingBalance ? startingBalance + totalPnL : null,
        returnPct: startingBalance ? (totalPnL / startingBalance) * 100 : null,
        maxDrawdownPct: startingBalance ? maxDrawdownPct : null,
        avgRiskPct: riskPcts.length ? riskPcts.reduce((a, b) => a + b, 0) / riskPcts.length : null,
        maxRiskPctTaken: riskPcts.length ? Math.max(...riskPcts) : null,
        plan,
        total: valid.length,
        winners: winners.length,
        losers: losers.length,
        breakeven: breakeven.length,
        totalPnL,
        grossProfit,
        grossLoss,
        winRate,
        avgProfit,
        avgLoss,
        profitFactor,
        expectancy,
        totalFees,
        avgR,
        rCount: rValues.length,
        maxDrawdown,
        bestWinStreak,
        worstLossStreak,
        currentStreak,
        equityCurve,
        daily,
        monthlyPnL,
        winningMonths: monthlyPnL.filter((m) => m.pnl > 0).length,
        avgMonthlyPnL: monthlyPnL.length ? totalPnL / monthlyPnL.length : 0,
        bestTrade: pnlSorted[0] || null,
        worstTrade: pnlSorted[pnlSorted.length - 1] || null,
        byAsset,
        bySetup,
        bySession,
        byEmotion,
        byDirection,
        byMistake,
        byWeekday,
        byHour,
        rBuckets,
        distribution: [
            { name: "Winners", value: winners.length, color: CHART_COLORS.win },
            { name: "Losers", value: losers.length, color: CHART_COLORS.loss },
            { name: "Breakeven", value: breakeven.length, color: CHART_COLORS.breakeven },
        ],
    };
}

// Resize/compress an image File into a JPEG data URL so uploads stay small.
export function compressImage(file, { maxSize = 1600, quality = 0.85 } = {}) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read image"));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => resolve(reader.result); // fall back to the original
            img.onload = () => {
                const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext("2d");
                if (!ctx) return resolve(reader.result);
                ctx.fillStyle = "#fff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL("image/jpeg", quality));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

// Money at risk if the stop had been hit (needs a stop loss). Uses pip value when pips are used,
// otherwise price distance x position size.
export function getRiskAmount(trade, profile) {
    const { entry, stopLoss, positionSize, pips } = trade || {};
    if (!stopLoss || !entry) return null;
    const distance = Math.abs(Number(entry) - Number(stopLoss));
    if (!distance) return null;
    if (pips != null && trade.exit && typeof profile?.pipValue === "number") {
        // Scale the pip count by how far the stop was relative to the actual move
        const move = Math.abs(Number(trade.exit) - Number(entry));
        if (move) return Math.abs(pips) * (distance / move) * profile.pipValue;
    }
    return distance * (Number(positionSize) || 1);
}

export const formatPct = (v, { sign = false } = {}) =>
    v == null || !Number.isFinite(v) ? "—" : `${sign && v > 0 ? "+" : ""}${v.toFixed(2)}%`;

// Local calendar day key for "today"-style rules
export const todayKey = () => dayKey(new Date());

// Today's / this month's numbers for the risk-rules panel
export function computeRiskStatus(trades, profile) {
    const today = todayKey();
    const now = new Date();
    const todays = trades.filter((t) => dayKey(new Date(t.startDate)) === today);
    const month = trades.filter((t) => {
        const d = new Date(t.startDate);
        return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    });
    const todayPnl = todays.reduce((s, t) => s + getAdjustedPnl(t, profile), 0);
    const monthPnl = month.reduce((s, t) => s + getAdjustedPnl(t, profile), 0);
    const lossLimit = Number(profile?.dailyLossLimit) || null;
    const maxTrades = Number(profile?.maxTradesPerDay) || null;
    const target = Number(profile?.monthlyTarget) || null;
    return {
        todayPnl,
        todayTrades: todays.length,
        monthPnl,
        lossLimit,
        maxTrades,
        target,
        lossLimitHit: lossLimit != null && todayPnl <= -lossLimit,
        lossLimitNear: lossLimit != null && todayPnl < 0 && -todayPnl >= lossLimit * 0.75,
        maxTradesHit: maxTrades != null && todays.length >= maxTrades,
        targetProgress: target ? Math.max(0, Math.min(100, (monthPnl / target) * 100)) : null,
        hasRules: Boolean(lossLimit || maxTrades || target || profile?.maxRiskPct),
    };
}
