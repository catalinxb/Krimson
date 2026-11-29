import { test, expect } from '@playwright/test';
import { ADMIN, registerUser, login } from './helpers';

test.describe('Trading journal', () => {
    test('log a detailed trade, find it, add a note, and it persists', async ({ page }) => {
        await registerUser(page);

        await page.getByRole('button', { name: /new trade/i }).click();
        await page.fill('#asset', 'xau/usd');
        await page.fill('#entry', '2350');
        await page.fill('#exit', '2380');
        await page.fill('#stopLoss', '2340');
        await page.fill('#positionSize', '2');
        await page.fill('#fees', '4');
        await page.fill('#setup', 'London breakout');
        await page.selectOption('#session', 'london');
        await page.getByRole('button', { name: 'Early exit' }).click();
        await page.getByRole('button', { name: 'Create' }).click();
        await expect(page.getByText('Trade logged')).toBeVisible();

        // 2 x 30 - 4 = +$56.00 and +3.00R
        const row = page.locator('tbody tr').filter({ hasText: 'XAU/USD' });
        await expect(row).toContainText('+$56.00');
        await expect(row).toContainText('+3.00R');

        await page.fill('[aria-label="Search trades"]', 'early exit');
        await expect(page.locator('tbody tr')).toHaveCount(1);

        await row.click();
        await page.fill('[aria-label="New note"]', 'Hold the runner next time');
        await page.getByRole('button', { name: 'Add note' }).click();
        await expect(page.getByText('Hold the runner next time')).toBeVisible();

        await page.reload();
        await expect(page.getByText('Hold the runner next time')).toBeVisible();
        await expect(page.getByText('London breakout').first()).toBeVisible();
    });

    test('demo data, playbook checklist and plan adherence', async ({ page }) => {
        await registerUser(page);
        await page.getByRole('button', { name: /load demo trades/i }).click();
        await expect(page.getByText(/loaded 10 demo trades/i)).toBeVisible();

        await page.goto('/playbook');
        await expect(page.getByRole('heading', { name: 'London breakout' })).toBeVisible();

        await page.goto('/vault');
        await expect(page.getByText(/you followed your plan on/i)).toBeVisible();
    });

    test('CSV import maps broker columns automatically', async ({ page }) => {
        await registerUser(page);
        await page.getByRole('button', { name: /^import$/i }).click();
        const csv = [
            'Open Time,Type,Size,Symbol,Price,S / L,T / P,Close Time,Price,Commission,Profit',
            '2026.11.03 08:05:00,buy,1.00,EURUSD,1.0842,1.0820,1.0890,2026.11.03 11:10:00,1.0884,-7,420',
            '2026.11.04 09:00:00,sell,0.50,GBPUSD,1.2710,1.2740,1.2650,2026.11.04 10:00:00,1.2735,-3.5,-125',
        ].join('\n');
        await page.locator('input[type=file]').setInputFiles({ name: 'mt4.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
        await expect(page.getByText('2 ready')).toBeVisible();
        await page.getByRole('button', { name: 'Import 2 trades' }).click();
        await expect(page.getByText('Imported 2 trades')).toBeVisible();
        // Profit column is used as the actual P&L, commission as fees: 420 - 7 = 413
        await expect(page.locator('tbody tr').filter({ hasText: 'EURUSD' })).toContainText('+$413.00');
    });

    test('daily journal entries save', async ({ page }) => {
        await registerUser(page);
        await page.goto('/journal');
        await page.fill('#premarket', 'Only trade the London open.');
        await page.getByRole('radio', { name: /4 · good/i }).click();
        await page.getByRole('button', { name: 'Save' }).click();
        await expect(page.getByText('Journal saved')).toBeVisible();
        await page.reload();
        await expect(page.locator('#premarket')).toHaveValue('Only trade the London open.');
    });

    test('risk rules show on the terminal', async ({ page }) => {
        await registerUser(page);
        await page.goto('/profile?section=risk');
        await page.fill('#startingBalance', '10000');
        await page.fill('#dailyLossLimit', '200');
        await page.fill('#maxTradesPerDay', '3');
        await page.getByRole('button', { name: /save account & risk rules/i }).click();
        await expect(page.getByText('Account & risk rules saved')).toBeVisible();

        await page.goto('/terminal');
        await expect(page.getByLabel('Risk rules')).toContainText('Daily loss limit $200.00');
        await expect(page.getByText('Account balance')).toBeVisible();
    });

    test('admin can manage users', async ({ page }) => {
        await login(page, ADMIN);
        await page.goto('/admin/users');
        await expect(page.getByRole('heading', { name: 'User management' })).toBeVisible();
        await expect(page.locator('tbody tr').first()).toBeVisible();
    });
});
