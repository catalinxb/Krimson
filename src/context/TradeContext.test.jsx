// describe/it/expect/vi come from vitest globals (importing them explicitly breaks under this setup)
import { renderHook, act } from '@testing-library/react';
import { TradeProvider, useTrades } from './TradeContext';

const wrapper = ({ children }) => <TradeProvider>{children}</TradeProvider>;

const trade = (overrides = {}) => ({
    asset: 'EUR/USD',
    entry: 1.0842,
    exit: 1.0884,
    direction: 'long',
    status: 'winner',
    startDate: '2026-11-02T08:15:00.000Z',
    endDate: '2026-11-02T11:20:00.000Z',
    mistakes: [],
    ...overrides,
});

beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    global.fetch = vi.fn(() => Promise.reject(new Error('offline')));
});

describe('TradeContext (signed out / offline)', () => {
    it('starts empty - no demo trades', () => {
        const { result } = renderHook(() => useTrades(), { wrapper });
        expect(result.current.trades).toEqual([]);
    });

    it('adds trades newest-first and queues them for sync', async () => {
        const { result } = renderHook(() => useTrades(), { wrapper });
        await act(async () => { await result.current.addTrade(trade({ asset: 'OLD', startDate: '2026-01-01T10:00:00.000Z', endDate: '2026-01-01T11:00:00.000Z' })); });
        await act(async () => { await result.current.addTrade(trade({ asset: 'NEW' })); });
        expect(result.current.trades.map((t) => t.asset)).toEqual(['NEW', 'OLD']);
        expect(result.current.queuedOperations).toBe(2);
        expect(String(result.current.trades[0].id)).toMatch(/^local-/);
    });

    it('edits fold into the pending create instead of queuing twice', async () => {
        const { result } = renderHook(() => useTrades(), { wrapper });
        let created;
        await act(async () => { created = await result.current.addTrade(trade()); });
        await act(async () => { await result.current.editTrade({ ...created, asset: 'GBP/USD' }); });
        expect(result.current.trades[0].asset).toBe('GBP/USD');
        expect(result.current.queuedOperations).toBe(1);
    });

    it('deleting an unsynced trade removes it and its queued create', async () => {
        const { result } = renderHook(() => useTrades(), { wrapper });
        let created;
        await act(async () => { created = await result.current.addTrade(trade()); });
        await act(async () => { await result.current.deleteTrade(created.id); });
        expect(result.current.trades).toHaveLength(0);
        expect(result.current.queuedOperations).toBe(0);
    });

    it('keeps the cache across reloads', async () => {
        const first = renderHook(() => useTrades(), { wrapper });
        await act(async () => { await first.result.current.addTrade(trade({ asset: 'CACHED' })); });
        first.unmount();
        const second = renderHook(() => useTrades(), { wrapper });
        expect(second.result.current.trades[0].asset).toBe('CACHED');
    });

    it('saves the guest profile locally', async () => {
        const { result } = renderHook(() => useTrades(), { wrapper });
        await act(async () => { await result.current.saveProfile({ pipValue: 10, startingBalance: 5000 }); });
        expect(result.current.profile.pipValue).toBe(10);
        expect(result.current.profile.startingBalance).toBe(5000);
    });
});
