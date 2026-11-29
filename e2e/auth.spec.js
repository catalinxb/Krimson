import { test, expect } from '@playwright/test';
import { ADMIN, registerUser, login, logout, uniqueEmail } from './helpers';

test.describe('Authentication', () => {
    test('register, see the verification banner, verify, log out and back in', async ({ page }) => {
        const user = await registerUser(page);
        const banner = page.getByText(/please confirm your email address/i);
        await expect(banner).toBeVisible();

        // No SMTP in tests: the dev verification link is offered directly
        await page.getByRole('link', { name: /dev: open verification link/i }).click();
        await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible();

        await page.goto('/terminal');
        await expect(banner).toBeHidden();
        await logout(page);
        await login(page, user);
        await expect(page.getByRole('heading', { name: 'Trading Terminal' })).toBeVisible();
    });

    test('wrong password shows an error and stays on login', async ({ page }) => {
        await page.goto('/login');
        await page.fill('#usernameOrEmail', ADMIN.email);
        await page.fill('#password', 'not-the-password');
        await page.click('button[type=submit]');
        await expect(page.getByRole('alert')).toContainText(/invalid credentials/i);
        await expect(page).toHaveURL(/\/login$/);
    });

    test('forgot password -> reset -> sign in with the new password', async ({ page }) => {
        const user = await registerUser(page, { email: uniqueEmail('reset') });
        await logout(page);

        await page.goto('/forgot-password');
        await page.fill('#email', user.email);
        await page.click('button[type=submit]');
        await page.getByRole('link', { name: /open reset link/i }).click();

        await page.fill('#password', 'BrandNew123!');
        await page.fill('#confirmPassword', 'BrandNew123!');
        await page.click('button[type=submit]');
        await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible();

        await login(page, { email: user.email, password: 'BrandNew123!' });
    });

    test('protected pages redirect to login', async ({ page }) => {
        await page.goto('/vault');
        await expect(page).toHaveURL(/\/login$/);
    });

    test('non-admins cannot open admin pages', async ({ page }) => {
        await registerUser(page);
        await page.goto('/admin/users');
        await expect(page).toHaveURL(/\/terminal$/);
        await expect(page.locator('header nav').getByText('Users')).toHaveCount(0);
    });
});
