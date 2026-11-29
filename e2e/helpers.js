// Shared helpers for the Playwright specs.
export const ADMIN = { email: 'admin@example.org', password: 'AdminE2E123!' };

let n = 0;
export const uniqueEmail = (prefix = 'e2e') => `${prefix}.${Date.now()}.${++n}@example.com`;

export async function registerUser(page, { email = uniqueEmail(), password = 'Password123!' } = {}) {
    await page.goto('/register');
    await page.fill('#email', email);
    await page.fill('#password', password);
    await page.fill('#confirmPassword', password);
    await page.click('button[type=submit]');
    await page.waitForURL('**/terminal');
    return { email, password };
}

export async function login(page, { email, password }) {
    await page.goto('/login');
    await page.fill('#usernameOrEmail', email);
    await page.fill('#password', password);
    await page.click('button[type=submit]');
    await page.waitForURL('**/terminal');
}

export async function logout(page) {
    await page.locator('header button[aria-haspopup="menu"]').click();
    await page.getByRole('menuitem', { name: /sign out/i }).click();
    await page.waitForURL('**/login');
}
