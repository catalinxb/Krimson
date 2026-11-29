// describe/it/expect/vi come from vitest globals (importing them explicitly breaks under this setup)
import { renderHook, act, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './AuthContext';

const b64 = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (claims) => `${b64({ alg: 'HS256' })}.${b64(claims)}.sig`;
const inMinutes = (m) => Math.floor(Date.now() / 1000) + m * 60;

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

const loginResponse = (overrides = {}) => ({
    user: { id: 7, email: 'trader@example.com', roles: [{ name: 'trader' }], permissions: ['trade:view'], emailVerified: true },
    accessToken: jwt({ id: 7, exp: inMinutes(15) }),
    refreshToken: { id: 'rt-1', token: 'refresh-secret', expiresAt: new Date(Date.now() + 86400000).toISOString() },
    session: { id: 'sess-1' },
    ...overrides,
});

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;

beforeEach(() => {
    window.localStorage.clear();
    global.fetch = vi.fn(() => json(200, {}));
});

describe('AuthContext', () => {
    it('starts signed out', () => {
        const { result } = renderHook(() => useAuth(), { wrapper });
        expect(result.current.isAuthenticated).toBe(false);
        expect(result.current.currentUser).toBeNull();
    });

    it('logs in, stores the session and exposes roles', async () => {
        global.fetch = vi.fn((url) => (String(url).includes('/api/auth/login') ? json(200, loginResponse()) : json(200, {})));
        const { result } = renderHook(() => useAuth(), { wrapper });
        await act(async () => { await result.current.login('trader@example.com', 'Password123!'); });

        expect(result.current.isAuthenticated).toBe(true);
        expect(result.current.hasRole('trader')).toBe(true);
        expect(result.current.hasRole('admin')).toBe(false);
        expect(JSON.parse(window.localStorage.getItem('krimson_auth_user')).refreshToken.id).toBe('rt-1');
    });

    it('surfaces the server error message on failed login', async () => {
        global.fetch = vi.fn(() => json(401, { error: 'Invalid credentials' }));
        const { result } = renderHook(() => useAuth(), { wrapper });
        let user;
        await act(async () => { user = await result.current.login('x@example.com', 'nope'); });
        expect(user).toBeNull();
        expect(result.current.error).toBe('Invalid credentials');
    });

    it('reports when two-factor authentication is required', async () => {
        global.fetch = vi.fn(() => json(403, { requires2FA: true, methods: ['totp'] }));
        const { result } = renderHook(() => useAuth(), { wrapper });
        let res;
        await act(async () => { res = await result.current.login('x@example.com', 'Password123!'); });
        expect(res).toEqual({ requires2FA: true, methods: ['totp'] });
        expect(result.current.isAuthenticated).toBe(false);
    });

    it('logout clears the stored session', async () => {
        global.fetch = vi.fn((url) => (String(url).includes('/login') ? json(200, loginResponse()) : json(200, {})));
        const { result } = renderHook(() => useAuth(), { wrapper });
        await act(async () => { await result.current.login('trader@example.com', 'Password123!'); });
        act(() => result.current.logout());
        expect(result.current.isAuthenticated).toBe(false);
        expect(window.localStorage.getItem('krimson_auth_user')).toBeNull();
    });

    it('refreshes an expired access token on load instead of signing out', async () => {
        const stored = { ...loginResponse().user, token: jwt({ id: 7, exp: inMinutes(-5) }), refreshToken: loginResponse().refreshToken, session: { id: 'sess-1' } };
        window.localStorage.setItem('krimson_auth_user', JSON.stringify(stored));
        const fresh = jwt({ id: 7, exp: inMinutes(15), roles: [{ name: 'trader' }] });
        global.fetch = vi.fn((url) => (String(url).includes('/api/auth/refresh')
            ? json(200, { accessToken: fresh, refreshToken: { id: 'rt-2', token: 't2', expiresAt: new Date(Date.now() + 86400000).toISOString() } })
            : json(200, {})));

        const { result } = renderHook(() => useAuth(), { wrapper });
        await waitFor(() => expect(result.current.isInitializing).toBe(false));
        expect(result.current.isAuthenticated).toBe(true);
        expect(result.current.currentUser.token).toBe(fresh);
        expect(result.current.currentUser.refreshToken.id).toBe('rt-2');
    });

    it('authFetch retries once with a refreshed token after a 401', async () => {
        const stored = { ...loginResponse().user, token: jwt({ id: 7, exp: inMinutes(15) }), refreshToken: loginResponse().refreshToken };
        window.localStorage.setItem('krimson_auth_user', JSON.stringify(stored));
        const fresh = jwt({ id: 7, exp: inMinutes(15), rotated: true });
        let calls = 0;
        global.fetch = vi.fn((url, opts) => {
            if (String(url).includes('/api/auth/refresh')) return json(200, { accessToken: fresh, refreshToken: { id: 'rt-2', token: 't2', expiresAt: new Date(Date.now() + 86400000).toISOString() } });
            if (String(url).includes('/data')) { calls += 1; return opts.headers.Authorization === `Bearer ${fresh}` ? json(200, { ok: true }) : json(401, {}); }
            return json(200, {});
        });

        const { result } = renderHook(() => useAuth(), { wrapper });
        let res;
        await act(async () => { res = await result.current.authFetch('http://api.test/data', { headers: {} }); });
        expect(res.status).toBe(200);
        expect(calls).toBe(2);
    });
});
