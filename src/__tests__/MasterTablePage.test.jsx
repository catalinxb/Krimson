import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router';
import { MasterTablePage } from '../pages/MasterTablePage';
import { TradeProvider } from '../context/TradeContext';
import { vi } from 'vitest';

// Helper to wrap component with Router and Context
const renderWithProviders = (ui) => {
    return render(
        <BrowserRouter>
            <TradeProvider>
                {ui}
            </TradeProvider>
        </BrowserRouter>
    );
};

// The app no longer ships demo trades, so tests seed the (guest) local cache explicitly.
const SEED_TRADES = [
    { id: 1, asset: "BTC/USDT", entry: 42500, exit: 45200, pnl: 2700, pnlPercent: 6.35, status: "winner", direction: "long", startDate: "2026-03-15T09:30:00.000Z", endDate: "2026-03-16T14:45:00.000Z", pips: 270, review: "Breakout above resistance.", mistakes: [] },
    { id: 2, asset: "ETH/USDT", entry: 2850, exit: 2720, pnl: -130, pnlPercent: -4.56, status: "loser", direction: "long", startDate: "2026-03-14T11:00:00.000Z", endDate: "2026-03-15T16:20:00.000Z", pips: -130, review: "Failed breakout.", mistakes: ["FOMO entry"] },
];

beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem('krimson_trades:guest', JSON.stringify(SEED_TRADES));
    if (typeof window.navigator !== 'undefined') {
        Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    }
    window.fetch = vi.fn(() => Promise.reject(new Error('Network unavailable')));
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('MasterTablePage CRUD Operations', () => {
    it('renders initial trades from RAM state', () => {
        renderWithProviders(<MasterTablePage />);
        expect(screen.getByText('BTC/USDT')).toBeInTheDocument();
        expect(screen.getByText('ETH/USDT')).toBeInTheDocument();
    });

    it('opens add dialog when New Trade is clicked', () => {
        renderWithProviders(<MasterTablePage />);
        const newTradeButton = screen.getByRole('button', { name: /new trade/i });
        fireEvent.click(newTradeButton);
        expect(screen.getByText('Enter your trade details')).toBeInTheDocument(); // Dialog description
    });

    it('adds a new trade successfully', async () => {
        renderWithProviders(<MasterTablePage />);
        
        // Click New Trade
        fireEvent.click(screen.getByText('New Trade'));
        
        // Fill form
        fireEvent.change(screen.getByPlaceholderText('e.g., BTC/USDT'), { target: { value: 'SOL/USDT' } });
        fireEvent.change(screen.getAllByPlaceholderText('0.00')[0], { target: { value: '100' } }); // entry
        fireEvent.change(screen.getAllByPlaceholderText('0.00')[1], { target: { value: '120' } }); // exit
        
        // Submit
        fireEvent.click(screen.getByText('Create'));
        
        // Check if new trade appears
        await waitFor(() => {
            expect(screen.getByText('SOL/USDT')).toBeInTheDocument();
        });
    });

    it('opens edit dialog when edit button is clicked', () => {
        renderWithProviders(<MasterTablePage />);
        
        // Find edit button for first trade
        const editButtons = screen.getAllByTitle('Edit');
        fireEvent.click(editButtons[0]);
        
        expect(screen.getByText('Edit Trade')).toBeInTheDocument();
    });

    it('edits a trade successfully', async () => {
        renderWithProviders(<MasterTablePage />);
        
        // Click edit for BTC/USDT
        const editButtons = screen.getAllByTitle('Edit');
        fireEvent.click(editButtons[0]);
        
        // Wait for the edit dialog and change asset by placeholder
        const assetInput = await screen.findByPlaceholderText('e.g., BTC/USDT');
        fireEvent.change(assetInput, { target: { value: 'BTC/USDT-EDITED' } });
        
        // Submit
        fireEvent.click(screen.getByText('Update'));
        
        // Check if updated
        await waitFor(() => {
            expect(screen.getByText('BTC/USDT-EDITED')).toBeInTheDocument();
        });
    });

    it('deletes a trade successfully', async () => {
        renderWithProviders(<MasterTablePage />);
        
        // Confirm initial count
        expect(screen.getByText('BTC/USDT')).toBeInTheDocument();
        
        // Mock window.confirm
        window.confirm = vi.fn(() => true);
        global.confirm = window.confirm;
        
        // Click delete
        const deleteButtons = screen.getAllByTitle('Delete');
        fireEvent.click(deleteButtons[0]);
        
        // Check if deleted
        await waitFor(() => {
            expect(screen.queryByText('BTC/USDT')).not.toBeInTheDocument();
        });
    });

    it('shows validation error for invalid data', async () => {
        renderWithProviders(<MasterTablePage />);
        
        // Click New Trade
        const newTradeButton = screen.getByRole('button', { name: /new trade/i });
        fireEvent.click(newTradeButton);
        
        // Fill with invalid data (negative entry)
        fireEvent.change(screen.getByPlaceholderText('e.g., BTC/USDT'), { target: { value: 'TEST' } });
        fireEvent.change(screen.getAllByPlaceholderText('0.00')[0], { target: { value: '-100' } }); // negative entry
        fireEvent.change(screen.getAllByPlaceholderText('0.00')[1], { target: { value: '120' } }); // exit
        
        // Submit
        fireEvent.click(screen.getByText('Create'));
        
        // Check error message
        expect(screen.getByText('Entry price must be a valid positive number.')).toBeInTheDocument();
    });

    it('pagination works correctly', () => {
        // Test that pagination component is rendered
        renderWithProviders(<MasterTablePage />);
        
        expect(screen.getByText('Previous')).toBeInTheDocument(); // Pagination previous button
        expect(screen.getByText('Next')).toBeInTheDocument(); // Pagination next button
    });
});
describe('MasterTablePage search & filters', () => {
    it('filters the trade log by search text', async () => {
        renderWithProviders(<MasterTablePage />);
        fireEvent.change(screen.getByLabelText('Search trades'), { target: { value: 'eth' } });
        await waitFor(() => {
            expect(screen.queryByText('BTC/USDT')).not.toBeInTheDocument();
            expect(screen.getByText('ETH/USDT')).toBeInTheDocument();
        });
    });

    it('searches mistakes too and shows an empty state when nothing matches', async () => {
        renderWithProviders(<MasterTablePage />);
        fireEvent.change(screen.getByLabelText('Search trades'), { target: { value: 'fomo' } });
        await waitFor(() => expect(screen.getByText('ETH/USDT')).toBeInTheDocument());
        fireEvent.change(screen.getByLabelText('Search trades'), { target: { value: 'zzz-nothing' } });
        await waitFor(() => expect(screen.getByText('No matching trades')).toBeInTheDocument());
    });

    it('shows no demo trades for a brand-new user', () => {
        window.localStorage.clear();
        renderWithProviders(<MasterTablePage />);
        expect(screen.queryByText('BTC/USDT')).not.toBeInTheDocument();
        expect(screen.getByText('No trades yet')).toBeInTheDocument();
    });
});
