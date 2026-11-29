import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { API_BASE_URL } from "../lib/api";

const AuthContext = createContext({
    currentUser: null,
    isAuthenticated: false,
    isLoading: false,
    isInitializing: false,
    login: async () => null,
    register: async () => null,
    logout: () => {},
    hasRole: () => false,
    hasPermission: () => false,
    authHeaders: () => ({}),
    authFetch: (url, options) => fetch(url, options),
    refreshAccessToken: async () => null,
    updateUser: () => {},
    sessionWarning: null,
    sessionTimeRemaining: null,
    extendSession: () => {},
});

const STORAGE_USER_KEY = 'krimson_auth_user';
const STORAGE_LAST_ACTIVITY_KEY = 'krimson_last_activity';

// Inactivity logout: 30 minutes without any interaction (independent of token lifetime)
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const SESSION_WARNING_MS = 2 * 60 * 1000;
const SESSION_CHECK_INTERVAL_MS = 10000;
// Refresh the access token this long before it expires
const REFRESH_LEEWAY_MS = 60 * 1000;
// Free hosting can take up to a minute to wake up, so allow that long before giving up.
const AUTH_REQUEST_TIMEOUT_MS = 75000;

function safeParse(value, fallback) {
    try {
        return value ? JSON.parse(value) : fallback;
    } catch {
        return fallback;
    }
}

function decodeToken(token) {
    try {
        const part = token.split('.')[1];
        const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
        return JSON.parse(json);
    } catch {
        return null;
    }
}

const tokenExpiresAt = (token) => (decodeToken(token)?.exp || 0) * 1000;
const refreshTokenValid = (user) => Boolean(user?.refreshToken?.id && user?.refreshToken?.token && new Date(user.refreshToken.expiresAt).getTime() > Date.now());

async function postJson(path, body, headers = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(`${API_BASE_URL}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify(body),
            signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        return { response, data };
    } catch (err) {
        if (err.name === 'AbortError') {
            throw new Error('The server took too long to respond. Please try again in a moment.');
        }
        throw new Error("Can't reach the server. Check your connection and try again.");
    } finally {
        clearTimeout(timer);
    }
}

function describeAuthError(status, data, fallback) {
    if (status === 423) return data?.message || 'Account locked after too many failed attempts. Try again in 30 minutes.';
    if (status >= 500) return 'The server ran into a problem (HTTP ' + status + '). Please try again later.';
    return data?.warning ? `${data.error}. ${data.warning}.` : (data?.error || `${fallback} (HTTP ${status})`);
}

function loadStoredUser() {
    if (typeof window === 'undefined') return null;
    const user = safeParse(window.localStorage.getItem(STORAGE_USER_KEY), null);
    if (!user?.token) return null;
    // Keep the user if either the access token is still valid or it can be refreshed
    if (tokenExpiresAt(user.token) > Date.now() || refreshTokenValid(user)) return user;
    window.localStorage.removeItem(STORAGE_USER_KEY);
    return null;
}

export function AuthProvider({ children }) {
    const [currentUser, setCurrentUser] = useState(loadStoredUser);
    const [isLoading, setIsLoading] = useState(false);
    // Initializing until an expired access token (if any) has been refreshed
    const [isInitializing, setIsInitializing] = useState(() => {
        const u = loadStoredUser();
        return Boolean(u && tokenExpiresAt(u.token) <= Date.now() + REFRESH_LEEWAY_MS);
    });
    const [error, setError] = useState(null);
    const [sessionWarning, setSessionWarning] = useState(null);
    const [sessionTimeRemaining, setSessionTimeRemaining] = useState(null);

    const userRef = useRef(currentUser);
    const refreshPromiseRef = useRef(null);
    const lastActivityRef = useRef(Date.now());
    const warningShownRef = useRef(false);
    const intervalRef = useRef(null);

    const isAuthenticated = !!currentUser?.token;

    const persistUser = useCallback((user) => {
        userRef.current = user;
        setCurrentUser(user);
        if (typeof window !== 'undefined') {
            if (user) window.localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
            else window.localStorage.removeItem(STORAGE_USER_KEY);
        }
    }, []);

    const updateUser = useCallback((patch) => {
        const current = userRef.current;
        if (!current) return;
        const next = typeof patch === 'function' ? patch(current) : { ...current, ...patch };
        persistUser(next);
    }, [persistUser]);

    const updateActivity = useCallback(() => {
        lastActivityRef.current = Date.now();
        if (typeof window !== 'undefined') {
            window.localStorage.setItem(STORAGE_LAST_ACTIVITY_KEY, lastActivityRef.current.toString());
        }
        if (warningShownRef.current) {
            warningShownRef.current = false;
            setSessionWarning(null);
        }
    }, []);

    const logout = useCallback((reason = 'manual') => {
        const user = userRef.current;
        if (user?.token) {
            // Best effort: revoke the server session
            fetch(`${API_BASE_URL}/api/auth/logout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
                body: JSON.stringify({ sessionId: user.session?.id }),
            }).catch(() => {});
        }
        refreshPromiseRef.current = null;
        persistUser(null);
        setError(null);
        setSessionWarning(null);
        setSessionTimeRemaining(null);
        warningShownRef.current = false;
        lastActivityRef.current = Date.now();
        if (typeof window !== 'undefined' && (reason === 'inactivity' || reason === 'expired')) {
            window.localStorage.setItem('krimson_logout_reason', reason);
        }
    }, [persistUser]);

    // Exchange the refresh token for a new access token. Concurrent callers share one request.
    const refreshAccessToken = useCallback(async () => {
        if (refreshPromiseRef.current) return refreshPromiseRef.current;
        const user = userRef.current;
        if (!refreshTokenValid(user)) return null;

        refreshPromiseRef.current = (async () => {
            try {
                const { response, data } = await postJson('/api/auth/refresh', {
                    refreshTokenId: user.refreshToken.id,
                    refreshToken: user.refreshToken.token,
                });
                if (!response.ok || !data.accessToken) {
                    if (response.status === 401 || response.status === 400) logout('expired');
                    return null;
                }
                // Roles/permissions in the new token may have changed (e.g. an admin edited them)
                const claims = decodeToken(data.accessToken) || {};
                const next = {
                    ...userRef.current,
                    roles: claims.roles || userRef.current?.roles,
                    permissions: claims.permissions || userRef.current?.permissions,
                    token: data.accessToken,
                    refreshToken: data.refreshToken,
                };
                persistUser(next);
                return next.token;
            } catch {
                return null; // network problem - keep the user, try again later
            } finally {
                refreshPromiseRef.current = null;
            }
        })();
        return refreshPromiseRef.current;
    }, [logout, persistUser]);

    const getValidToken = useCallback(async () => {
        const user = userRef.current;
        if (!user?.token) return null;
        if (tokenExpiresAt(user.token) - REFRESH_LEEWAY_MS > Date.now()) return user.token;
        return (await refreshAccessToken()) || (tokenExpiresAt(user.token) > Date.now() ? user.token : null);
    }, [refreshAccessToken]);

    // fetch() with a fresh bearer token; retries once after refreshing on 401.
    const authFetch = useCallback(async (url, options = {}) => {
        const send = (token) => fetch(url, {
            ...options,
            headers: { ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        });
        let response = await send(await getValidToken());
        if (response.status === 401 && userRef.current) {
            const token = await refreshAccessToken();
            if (token) response = await send(token);
            else logout('expired');
        }
        return response;
    }, [getValidToken, refreshAccessToken, logout]);

    const authHeaders = useCallback(() => (currentUser?.token ? { Authorization: `Bearer ${currentUser.token}` } : {}), [currentUser]);

    const hasRole = useCallback((roleName) => Boolean(currentUser?.roles?.some((role) => role.name === roleName)), [currentUser]);
    const hasPermission = useCallback((permission) => Boolean(currentUser?.permissions?.includes(permission)), [currentUser]);
    const isAdmin = useCallback(() => hasRole('admin'), [hasRole]);

    // JSON helper for authenticated REST calls; throws with the server's message on failure.
    const apiFetch = useCallback(async (endpoint, options = {}) => {
        const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
        const response = await authFetch(url, {
            ...options,
            headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
            throw new Error(data?.error || `Request failed with status ${response.status}`);
        }
        return data;
    }, [authFetch]);

    // On load: refresh an expired access token instead of logging the user out
    useEffect(() => {
        if (!isInitializing) return;
        let cancelled = false;
        refreshAccessToken().finally(() => {
            if (cancelled) return;
            const u = userRef.current;
            if (u && tokenExpiresAt(u.token) <= Date.now()) logout('expired');
            setIsInitializing(false);
        });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Proactively refresh shortly before the access token expires
    useEffect(() => {
        if (!currentUser?.token || isInitializing) return;
        const delay = Math.max(5000, tokenExpiresAt(currentUser.token) - Date.now() - REFRESH_LEEWAY_MS);
        const timer = setTimeout(() => { refreshAccessToken(); }, delay);
        return () => clearTimeout(timer);
    }, [currentUser?.token, isInitializing, refreshAccessToken]);

    const completeAuth = useCallback((data) => {
        const userData = {
            ...data.user,
            token: data.accessToken,
            refreshToken: data.refreshToken,
            session: data.session,
            // Local development without SMTP: the verification link is returned directly
            ...(data.devVerifyUrl ? { devVerifyUrl: data.devVerifyUrl } : {}),
        };
        persistUser(userData);
        updateActivity();
        return userData;
    }, [persistUser, updateActivity]);

    const login = useCallback(async (email, password, twoFactorCode) => {
        setIsLoading(true);
        setError(null);
        try {
            const loginData = { email, password };
            if (twoFactorCode) loginData.twoFactorCode = twoFactorCode;
            const { response, data } = await postJson('/api/auth/login', loginData);
            if (response.status === 403 && data.requires2FA) {
                return { requires2FA: true, methods: data.methods };
            }
            if (!response.ok) throw new Error(describeAuthError(response.status, data, 'Login failed'));
            return completeAuth(data);
        } catch (err) {
            setError(err.message || 'Login failed');
            return null;
        } finally {
            setIsLoading(false);
        }
    }, [completeAuth]);

    const register = useCallback(async (email, password, username = '', displayName = '') => {
        setIsLoading(true);
        setError(null);
        try {
            const registrationData = { email, password };
            if (displayName) registrationData.displayName = displayName;
            if (username) registrationData.username = username;
            const { response, data } = await postJson('/api/auth/register', registrationData);
            if (!response.ok) throw new Error(describeAuthError(response.status, data, 'Registration failed'));
            return completeAuth(data);
        } catch (err) {
            setError(err.message || 'Registration failed');
            return null;
        } finally {
            setIsLoading(false);
        }
    }, [completeAuth]);

    const extendSession = useCallback(() => {
        updateActivity();
        warningShownRef.current = false;
        setSessionWarning(null);
        setSessionTimeRemaining(null);
    }, [updateActivity]);

    // Inactivity tracking
    useEffect(() => {
        if (!isAuthenticated || typeof window === 'undefined') {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
            return;
        }

        const storedActivity = window.localStorage.getItem(STORAGE_LAST_ACTIVITY_KEY);
        if (storedActivity) lastActivityRef.current = parseInt(storedActivity, 10);

        const activityEvents = ['mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
        const handleActivity = () => updateActivity();
        activityEvents.forEach((event) => window.addEventListener(event, handleActivity, { passive: true }));

        intervalRef.current = setInterval(() => {
            const inactiveTime = Date.now() - lastActivityRef.current;
            const timeUntilTimeout = SESSION_TIMEOUT_MS - inactiveTime;
            setSessionTimeRemaining(Math.max(0, Math.ceil(timeUntilTimeout / 1000)));
            if (timeUntilTimeout - SESSION_WARNING_MS <= 0 && timeUntilTimeout > 0 && !warningShownRef.current) {
                warningShownRef.current = true;
                setSessionWarning({
                    message: `Your session will expire in ${Math.ceil(timeUntilTimeout / 60 / 1000)} minutes due to inactivity.`,
                    timeRemaining: timeUntilTimeout,
                });
            }
            if (inactiveTime >= SESSION_TIMEOUT_MS) logout('inactivity');
        }, SESSION_CHECK_INTERVAL_MS);

        return () => {
            activityEvents.forEach((event) => window.removeEventListener(event, handleActivity));
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [isAuthenticated, logout, updateActivity]);

    // ==================== 2FA ====================
    const get2FAStatus = useCallback(async () => {
        try {
            return await apiFetch('/api/auth/2fa/status');
        } catch {
            return { isEnabled: false, method: null };
        }
    }, [apiFetch]);

    const setup2FA = useCallback((method = 'totp') => apiFetch('/api/auth/2fa/setup', { method: 'POST', body: JSON.stringify({ method }) }), [apiFetch]);
    const verify2FA = useCallback((code) => apiFetch('/api/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ code }) }), [apiFetch]);
    const disable2FA = useCallback((password) => apiFetch('/api/auth/2fa/disable', { method: 'POST', body: JSON.stringify({ password }) }), [apiFetch]);

    // ==================== PASSWORD ====================
    const changePassword = useCallback(
        (currentPassword, newPassword) => apiFetch('/api/auth/password/change', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) }),
        [apiFetch]
    );

    const forgotPassword = useCallback(async (email) => {
        const { response, data } = await postJson('/api/auth/password/forgot', { email });
        if (!response.ok) throw new Error(describeAuthError(response.status, data, 'Password reset request failed'));
        return data;
    }, []);

    const resetPassword = useCallback(async (tokenId, token, newPassword) => {
        const { response, data } = await postJson('/api/auth/password/reset', { tokenId, token, newPassword });
        if (!response.ok) throw new Error(describeAuthError(response.status, data, 'Password reset failed'));
        return data;
    }, []);

    // ==================== EMAIL VERIFICATION ====================
    const verifyEmail = useCallback(async (id, token) => {
        const { response, data } = await postJson('/api/auth/email/verify', { id, token });
        if (!response.ok) throw new Error(describeAuthError(response.status, data, 'Verification failed'));
        return data;
    }, []);

    const resendVerification = useCallback(
        () => apiFetch('/api/auth/email/resend', { method: 'POST', body: '{}' }),
        [apiFetch]
    );

    // Keep the verified flag fresh (it can change in another tab or via the emailed link)
    useEffect(() => {
        if (!currentUser?.id || isInitializing) return;
        apiFetch('/api/auth/me')
            .then((me) => { if (me && me.emailVerified !== userRef.current?.emailVerified) updateUser({ emailVerified: me.emailVerified }); })
            .catch(() => {});
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentUser?.id, isInitializing]);

    // ==================== DEVICES ====================
    const getSessions = useCallback(
        () => apiFetch(`/api/auth/sessions?current=${encodeURIComponent(userRef.current?.session?.id || '')}`).then((d) => d.sessions || []),
        [apiFetch]
    );
    const revokeSession = useCallback((id) => apiFetch(`/api/auth/sessions/${id}`, { method: 'DELETE' }), [apiFetch]);
    const revokeOtherSessions = useCallback(
        () => apiFetch('/api/auth/sessions/revoke-others', { method: 'POST', body: JSON.stringify({ currentSessionId: userRef.current?.session?.id }) }),
        [apiFetch]
    );

    // ==================== YOUR DATA ====================
    const exportAccount = useCallback(() => apiFetch('/api/auth/account/export'), [apiFetch]);
    const deleteAccount = useCallback(async (password) => {
        await apiFetch('/api/auth/account/delete', { method: 'POST', body: JSON.stringify({ password }) });
        persistUser(null);
    }, [apiFetch, persistUser]);

    const value = {
        currentUser,
        verifyEmail,
        resendVerification,
        getSessions,
        revokeSession,
        revokeOtherSessions,
        exportAccount,
        deleteAccount,
        isAuthenticated,
        isLoading,
        isInitializing,
        error,
        sessionWarning,
        sessionTimeRemaining,
        login,
        register,
        logout,
        hasRole,
        hasPermission,
        isAdmin,
        authHeaders,
        authFetch,
        apiFetch,
        refreshAccessToken,
        updateUser,
        extendSession,
        clearError: () => setError(null),
        get2FAStatus,
        setup2FA,
        verify2FA,
        disable2FA,
        changePassword,
        forgotPassword,
        resetPassword,
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

export default AuthContext;
