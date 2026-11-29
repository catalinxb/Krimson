// describe/it/expect come from vitest globals (importing them explicitly breaks under this setup)
import { computeTradeStats, getAdjustedPnl, getRMultiple } from '../lib/tradeUtils';

const t = (o) => ({ direction: 'long', status: 'winner', startDate: '2026-01-05T10:00:00.000Z', endDate: '2026-01-05T11:00:00.000Z', mistakes: [], ...o });

describe('getAdjustedPnl', () => {
    it('uses pips x pip value when pips are set, minus fees', () => {
        expect(getAdjustedPnl(t({ pnl: 5, pips: 20, fees: 3 }), { pipValue: 10 })).toBe(197);
    });
    it('multiplies price P&L by position size when there are no pips', () => {
        expect(getAdjustedPnl(t({ pnl: 2, positionSize: 50 }), { pipValue: 1 })).toBe(100);
    });
});

describe('getRMultiple', () => {
    it('computes profit / initial risk for longs and shorts', () => {
        expect(getRMultiple(t({ entry: 100, exit: 110, stopLoss: 95 }))).toBe(2);
        expect(getRMultiple(t({ entry: 100, exit: 105, stopLoss: 102, direction: 'short' }))).toBe(-2.5);
    });
    it('returns null without a stop loss', () => {
        expect(getRMultiple(t({ entry: 100, exit: 110 }))).toBeNull();
    });
});

describe('computeTradeStats', () => {
    const trades = [
        t({ pnl: 100, startDate: '2026-01-01T10:00:00Z', status: 'winner', asset: 'A' }),
        t({ pnl: -50, startDate: '2026-01-02T10:00:00Z', status: 'loser', asset: 'B', mistakes: ['FOMO entry'] }),
        t({ pnl: -30, startDate: '2026-01-03T10:00:00Z', status: 'loser', asset: 'B', mistakes: ['FOMO entry'] }),
        t({ pnl: 80, startDate: '2026-02-01T10:00:00Z', status: 'winner', asset: 'A' }),
    ];
    const s = computeTradeStats(trades, { pipValue: 1 });

    it('summarises the whole book', () => {
        expect(s.total).toBe(4);
        expect(s.totalPnL).toBe(100);
        expect(s.winRate).toBe(50);
        expect(s.expectancy).toBe(25);
        expect(s.profitFactor).toBeCloseTo(180 / 80);
    });
    it('tracks drawdown and streaks chronologically', () => {
        expect(s.maxDrawdown).toBe(-80);
        expect(s.worstLossStreak).toBe(2);
        expect(s.currentStreak).toEqual({ type: 'win', count: 1 });
    });
    it('groups by asset, month and mistake', () => {
        expect(s.byAsset.find((g) => g.key === 'A').pnl).toBe(180);
        expect(s.monthlyPnL.map((m) => m.pnl)).toEqual([20, 80]);
        expect(s.byMistake[0]).toMatchObject({ key: 'FOMO entry', trades: 2, pnl: -80 });
    });
});
