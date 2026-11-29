import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { API_BASE_URL } from "../lib/api";

// The server is the source of truth. The full book (without image payloads) is loaded once
// and cached per user in localStorage so the app still works offline; changes made offline
// are queued and replayed when the connection returns.

const GRAPHQL_ENDPOINT = `${API_BASE_URL}/graphql`;
const TRADE_FIELDS = `id asset entry exit pnl pnlPercent status direction startDate endDate pips review duration
  noteCount imageCount stopLoss takeProfit positionSize fees setup session emotion confidence mistakes rMultiple
  actualPnl followedPlan rulesChecked`;
const PROFILE_FIELDS = `displayName pipValue theme startingBalance dailyLossLimit maxTradesPerDay monthlyTarget maxRiskPct`;
const PLAYBOOK_FIELDS = `id name description rules createdAt updatedAt`;
const JOURNAL_FIELDS = `id date premarket review mood updatedAt`;

const defaultProfile = { displayName: "Anon Trader", pipValue: 1, theme: "dark" };

const storageKey = (kind, userId) => `krimson_${kind}:${userId ?? "guest"}`;

function load(key, fallback) {
    if (typeof window === "undefined") return fallback;
    try {
        const raw = window.localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

function save(key, value) {
    if (typeof window === "undefined") return;
    try {
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Quota exceeded or storage blocked - the server copy is still authoritative.
    }
}

const sortTrades = (list) => [...list].sort((a, b) => new Date(b.startDate) - new Date(a.startDate));
const stripImages = (t) => ({ ...t, images: undefined, imageCount: t.images?.length ?? t.imageCount ?? 0 });
const tempId = () => `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const isLocalId = (id) => String(id).startsWith("local-");

function toInput(trade) {
    const num = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
    const input = {
        asset: trade.asset,
        entry: Number(trade.entry),
        exit: Number(trade.exit),
        direction: trade.direction,
        status: trade.status,
        startDate: new Date(trade.startDate).toISOString(),
        endDate: new Date(trade.endDate).toISOString(),
        pips: trade.pips === "" || trade.pips == null ? null : Math.round(Number(trade.pips)),
        review: trade.review || "",
        stopLoss: num(trade.stopLoss),
        takeProfit: num(trade.takeProfit),
        positionSize: num(trade.positionSize),
        fees: num(trade.fees),
        setup: trade.setup || null,
        session: trade.session || null,
        emotion: trade.emotion || null,
        confidence: trade.confidence ? Number(trade.confidence) : null,
        mistakes: trade.mistakes || [],
        actualPnl: num(trade.actualPnl),
        followedPlan: typeof trade.followedPlan === "boolean" ? trade.followedPlan : null,
        rulesChecked: trade.rulesChecked || [],
    };
    // Only send images when they were loaded/edited; omitting keeps the server copy intact.
    if (Array.isArray(trade.images)) {
        input.images = trade.images.map((img) => ({ url: img.url, timeframe: img.timeframe }));
    }
    return input;
}

function localTradeFrom(trade, id) {
    const entry = Number(trade.entry);
    const exit = Number(trade.exit);
    const pnl = trade.direction === "long" ? exit - entry : entry - exit;
    return {
        ...trade,
        id,
        entry,
        exit,
        pnl,
        pnlPercent: entry ? (pnl / entry) * 100 : 0,
        pips: trade.pips === "" || trade.pips == null ? null : Number(trade.pips),
        mistakes: trade.mistakes || [],
        noteCount: trade.noteCount || 0,
    };
}

class NetworkError extends Error {}

const TradeContext = createContext({
    trades: [],
    isLoading: false,
    isOnline: true,
    syncStatus: "idle",
    serverNotice: "",
    queuedOperations: 0,
    profile: defaultProfile,
    saveProfile: async () => {},
    refreshTrades: async () => {},
    addTrade: async () => {},
    editTrade: async () => {},
    deleteTrade: async () => {},
    getTrade: () => null,
    fetchTradeById: async () => null,
    createNote: async () => {},
    updateNote: async () => {},
    deleteNote: async () => {},
    loadAuditOverview: async () => ({ logs: [], observations: [] }),
    playbook: [],
    savePlaybookSetup: async () => {},
    deletePlaybookSetup: async () => {},
    journal: [],
    saveJournalEntry: async () => {},
    deleteJournalEntry: async () => {},
    importTrades: async () => ({ imported: 0, rejected: 0, errors: [] }),
    loadDemoTrades: async () => 0,
    currentUser: null,
});

export function TradeProvider({ children }) {
    const { currentUser, isAuthenticated, authFetch, refreshAccessToken, updateUser } = useAuth();
    const userId = currentUser?.id ?? null;

    const [trades, setTrades] = useState(() => sortTrades(load(storageKey("trades", userId), [])));
    const [queue, setQueue] = useState(() => load(storageKey("queue", userId), []));
    const [guestProfile, setGuestProfile] = useState(() => ({ ...defaultProfile, ...load(storageKey("profile", null), {}) }));
    const [isLoading, setIsLoading] = useState(false);
    const [isOnline, setIsOnline] = useState(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
    const [syncStatus, setSyncStatus] = useState("idle");
    const [serverNotice, setServerNotice] = useState("Ready");
    const [playbook, setPlaybook] = useState(() => load(storageKey("playbook", userId), []));
    const [journal, setJournal] = useState(() => load(storageKey("journal", userId), []));

    const tradesRef = useRef(trades);
    const queueRef = useRef(queue);
    const syncingRef = useRef(false);

    const commitTrades = useCallback((updater) => {
        setTrades((prev) => {
            const next = sortTrades(typeof updater === "function" ? updater(prev) : updater);
            tradesRef.current = next;
            save(storageKey("trades", userId), next.map(stripImages));
            return next;
        });
    }, [userId]);

    const commitQueue = useCallback((next) => {
        queueRef.current = next;
        setQueue(next);
        save(storageKey("queue", userId), next);
    }, [userId]);

    // Switch caches when the signed-in user changes
    const firstUserRef = useRef(userId);
    useEffect(() => {
        if (firstUserRef.current === userId) return;
        firstUserRef.current = userId;
        const cached = sortTrades(load(storageKey("trades", userId), []));
        const cachedQueue = load(storageKey("queue", userId), []);
        tradesRef.current = cached;
        queueRef.current = cachedQueue;
        setTrades(cached);
        setQueue(cachedQueue);
        setPlaybook(load(storageKey("playbook", userId), []));
        setJournal(load(storageKey("journal", userId), []));
    }, [userId]);

    useEffect(() => {
        const up = () => setIsOnline(true);
        const down = () => { setIsOnline(false); setServerNotice("Offline - changes will sync when you reconnect"); };
        window.addEventListener("online", up);
        window.addEventListener("offline", down);
        return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
    }, []);

    const graphql = useCallback(async (query, variables = {}, retried = false) => {
        let response;
        try {
            response = await authFetch(GRAPHQL_ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ query, variables }),
            });
        } catch (err) {
            throw new NetworkError(err?.message || "Network unavailable");
        }
        if (response.status >= 500) throw new NetworkError(`Server error (${response.status})`);
        const payload = await response.json().catch(() => ({}));
        const message = payload.errors?.[0]?.message;
        if (message === "Authentication required" && !retried && (await refreshAccessToken())) {
            return graphql(query, variables, true);
        }
        if (message || !response.ok) throw new Error(message || `Request failed (${response.status})`);
        return payload.data;
    }, [authFetch, refreshAccessToken]);

    const canSync = isAuthenticated && isOnline && import.meta.env.MODE !== "test";

    // ---------- Loading ----------
    const refreshTrades = useCallback(async () => {
        if (!isAuthenticated) return;
        setIsLoading(true);
        try {
            const data = await graphql(`{ allTrades { ${TRADE_FIELDS} } myProfile { ${PROFILE_FIELDS} } playbook { ${PLAYBOOK_FIELDS} } journal { ${JOURNAL_FIELDS} } }`);
            // Keep unsynced local trades visible until the queue flushes
            const pending = tradesRef.current.filter((t) => isLocalId(t.id));
            commitTrades([...data.allTrades, ...pending]);
            if (data.myProfile) updateUser((u) => ({ ...u, profile: { ...(u.profile || {}), ...data.myProfile } }));
            setPlaybook(data.playbook || []);
            save(storageKey("playbook", userId), data.playbook || []);
            setJournal(data.journal || []);
            save(storageKey("journal", userId), data.journal || []);
            setServerNotice("Synced");
        } catch (err) {
            setServerNotice(err instanceof NetworkError ? "Can't reach the server - showing your cached trades" : err.message);
            if (err instanceof NetworkError) setIsOnline(false);
        } finally {
            setIsLoading(false);
        }
    }, [isAuthenticated, graphql, commitTrades, updateUser, userId]);

    // ---------- Offline queue ----------
    const processQueue = useCallback(async () => {
        if (syncingRef.current || !queueRef.current.length) return;
        syncingRef.current = true;
        setSyncStatus("syncing");
        let pending = [...queueRef.current];
        try {
            while (pending.length) {
                const item = pending[0];
                if (item.type === "create") {
                    const data = await graphql(`mutation($i: TradeInput!){ createTrade(input:$i){ ${TRADE_FIELDS} } }`, { i: item.input });
                    const created = data.createTrade;
                    commitTrades((prev) => prev.map((t) => (t.id === item.id ? created : t)));
                    pending = pending.slice(1).map((q) => (q.id === item.id ? { ...q, id: created.id } : q));
                } else if (item.type === "update") {
                    const data = await graphql(`mutation($id: ID!, $i: TradeInput!){ updateTrade(id:$id, input:$i){ ${TRADE_FIELDS} } }`, { id: item.id, i: item.input });
                    commitTrades((prev) => prev.map((t) => (t.id === data.updateTrade.id ? data.updateTrade : t)));
                    pending = pending.slice(1);
                } else if (item.type === "delete") {
                    await graphql(`mutation($id: ID!){ deleteTrade(id:$id) }`, { id: item.id }).catch((e) => {
                        if (!/not found/i.test(e.message)) throw e;
                    });
                    pending = pending.slice(1);
                } else {
                    pending = pending.slice(1);
                }
                commitQueue(pending);
            }
            setSyncStatus("idle");
            setServerNotice("All offline changes synced");
        } catch (err) {
            if (err instanceof NetworkError) {
                setSyncStatus("failed");
                setServerNotice("Sync paused - will retry when the connection returns");
            } else {
                // The server rejected this change; drop it so the rest of the queue can continue.
                commitQueue(pending.slice(1));
                setSyncStatus("idle");
                setServerNotice("A queued change was rejected: " + err.message);
            }
        } finally {
            syncingRef.current = false;
        }
    }, [graphql, commitTrades, commitQueue]);

    useEffect(() => {
        if (!canSync) return;
        (async () => {
            await processQueue();
            await refreshTrades();
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canSync, userId]);

    const enqueue = useCallback((item) => {
        let next = [...queueRef.current];
        if (item.type === "update" && isLocalId(item.id)) {
            // Fold edits into the pending create
            next = next.map((q) => (q.type === "create" && q.id === item.id ? { ...q, input: item.input } : q));
        } else if (item.type === "delete" && isLocalId(item.id)) {
            next = next.filter((q) => q.id !== item.id);
        } else {
            next.push(item);
        }
        commitQueue(next);
        setServerNotice("Saved offline - will sync when you reconnect");
    }, [commitQueue]);

    // ---------- CRUD ----------
    const addTrade = useCallback(async (trade) => {
        const id = tempId();
        const optimistic = localTradeFrom(trade, id);
        commitTrades((prev) => [optimistic, ...prev]);
        const input = toInput(trade);
        if (!canSync) { enqueue({ type: "create", id, input }); return optimistic; }
        try {
            const data = await graphql(`mutation($i: TradeInput!){ createTrade(input:$i){ ${TRADE_FIELDS} } }`, { i: input });
            commitTrades((prev) => prev.map((t) => (t.id === id ? data.createTrade : t)));
            return data.createTrade;
        } catch (err) {
            if (err instanceof NetworkError) { enqueue({ type: "create", id, input }); return optimistic; }
            commitTrades((prev) => prev.filter((t) => t.id !== id));
            throw err;
        }
    }, [canSync, graphql, commitTrades, enqueue]);

    const editTrade = useCallback(async (trade) => {
        const previous = tradesRef.current.find((t) => String(t.id) === String(trade.id));
        commitTrades((prev) => prev.map((t) => (String(t.id) === String(trade.id) ? { ...t, ...localTradeFrom(trade, t.id) } : t)));
        const input = toInput(trade);
        if (!canSync || isLocalId(trade.id)) { enqueue({ type: "update", id: trade.id, input }); return; }
        try {
            const data = await graphql(`mutation($id: ID!, $i: TradeInput!){ updateTrade(id:$id, input:$i){ ${TRADE_FIELDS} } }`, { id: trade.id, i: input });
            commitTrades((prev) => prev.map((t) => (String(t.id) === String(trade.id) ? data.updateTrade : t)));
        } catch (err) {
            if (err instanceof NetworkError) { enqueue({ type: "update", id: trade.id, input }); return; }
            if (previous) commitTrades((prev) => prev.map((t) => (String(t.id) === String(trade.id) ? previous : t)));
            throw err;
        }
    }, [canSync, graphql, commitTrades, enqueue]);

    const deleteTrade = useCallback(async (id) => {
        const previous = tradesRef.current;
        commitTrades((prev) => prev.filter((t) => String(t.id) !== String(id)));
        if (!canSync || isLocalId(id)) { enqueue({ type: "delete", id }); return; }
        try {
            await graphql(`mutation($id: ID!){ deleteTrade(id:$id) }`, { id });
        } catch (err) {
            if (err instanceof NetworkError) { enqueue({ type: "delete", id }); return; }
            commitTrades(previous);
            throw err;
        }
    }, [canSync, graphql, commitTrades, enqueue]);

    const getTrade = useCallback((id) => trades.find((t) => String(t.id) === String(id)) || null, [trades]);

    // Full trade including images + notes
    const fetchTradeById = useCallback(async (id) => {
        if (!canSync || isLocalId(id)) return getTrade(id);
        const data = await graphql(
            `query($id: ID!){ trade(id:$id){ ${TRADE_FIELDS} images { id url timeframe } notes { id tradeId content createdAt updatedAt } } }`,
            { id }
        );
        if (data.trade) {
            const { images, notes, ...rest } = data.trade;
            commitTrades((prev) => prev.map((t) => (String(t.id) === String(id) ? { ...t, ...rest } : t)));
            return { ...rest, images, notes };
        }
        return null;
    }, [canSync, graphql, getTrade, commitTrades]);

    const bumpNoteCount = useCallback((tradeId, delta) => {
        commitTrades((prev) => prev.map((t) => (String(t.id) === String(tradeId) ? { ...t, noteCount: Math.max(0, (t.noteCount || 0) + delta) } : t)));
    }, [commitTrades]);

    const createNote = useCallback(async (tradeId, content) => {
        const data = await graphql(`mutation($t: ID!, $c: String!){ createNote(tradeId:$t, content:$c){ id tradeId content createdAt updatedAt } }`, { t: tradeId, c: content });
        bumpNoteCount(tradeId, 1);
        return data.createNote;
    }, [graphql, bumpNoteCount]);

    const updateNote = useCallback(async (id, content) => {
        const data = await graphql(`mutation($id: ID!, $c: String!){ updateNote(id:$id, content:$c){ id tradeId content createdAt updatedAt } }`, { id, c: content });
        return data.updateNote;
    }, [graphql]);

    const deleteNote = useCallback(async (id, tradeId) => {
        await graphql(`mutation($id: ID!){ deleteNote(id:$id) }`, { id });
        bumpNoteCount(tradeId, -1);
    }, [graphql, bumpNoteCount]);

    // ---------- Profile ----------
    const profile = useMemo(
        () => (currentUser ? { ...defaultProfile, ...(currentUser.profile || {}) } : guestProfile),
        [currentUser, guestProfile]
    );

    const saveProfile = useCallback(async (patch) => {
        if (!isAuthenticated) {
            const next = { ...guestProfile, ...patch };
            setGuestProfile(next);
            save(storageKey("profile", null), next);
            return next;
        }
        const before = currentUser?.profile || {};
        updateUser((u) => ({ ...u, profile: { ...(u.profile || {}), ...patch } }));
        try {
            const data = await graphql(`mutation($i: ProfileInput!){ updateProfile(input:$i){ ${PROFILE_FIELDS} } }`, { i: patch });
            updateUser((u) => ({ ...u, profile: { ...(u.profile || {}), ...data.updateProfile } }));
            return data.updateProfile;
        } catch (err) {
            updateUser((u) => ({ ...u, profile: before }));
            throw err;
        }
    }, [isAuthenticated, guestProfile, currentUser, updateUser, graphql]);

    // ---------- Import & demo data ----------
    const importTrades = useCallback(async (inputs) => {
        const data = await graphql(
            `mutation($i: [TradeInput!]!){ importTrades(input:$i){ imported rejected errors { row message } } }`,
            { i: inputs }
        );
        await refreshTrades();
        return data.importTrades;
    }, [graphql, refreshTrades]);

    const loadDemoTrades = useCallback(async () => {
        const data = await graphql(`mutation{ loadDemoTrades }`);
        await refreshTrades();
        return data.loadDemoTrades;
    }, [graphql, refreshTrades]);

    // ---------- Playbook ----------
    const savePlaybookSetup = useCallback(async (setup) => {
        const data = await graphql(`mutation($i: PlaybookInput!){ savePlaybookSetup(input:$i){ ${PLAYBOOK_FIELDS} } }`, {
            i: { id: setup.id || null, name: setup.name, description: setup.description || "", rules: setup.rules || [] },
        });
        const saved = data.savePlaybookSetup;
        const previous = playbook.find((p) => String(p.id) === String(saved.id));
        const next = [...playbook.filter((p) => String(p.id) !== String(saved.id)), saved].sort((a, b) => a.name.localeCompare(b.name));
        setPlaybook(next);
        save(storageKey("playbook", userId), next);
        // A rename re-tags trades on the server; mirror it locally
        if (previous && previous.name !== saved.name) {
            commitTrades((prev) => prev.map((t) => (t.setup === previous.name ? { ...t, setup: saved.name } : t)));
        }
        return saved;
    }, [graphql, playbook, userId, commitTrades]);

    const deletePlaybookSetup = useCallback(async (id) => {
        await graphql(`mutation($id: ID!){ deletePlaybookSetup(id:$id) }`, { id });
        const next = playbook.filter((p) => String(p.id) !== String(id));
        setPlaybook(next);
        save(storageKey("playbook", userId), next);
    }, [graphql, playbook, userId]);

    // ---------- Daily journal ----------
    const saveJournalEntry = useCallback(async (entry) => {
        const data = await graphql(`mutation($i: JournalInput!){ saveJournalEntry(input:$i){ ${JOURNAL_FIELDS} } }`, {
            i: { date: entry.date, premarket: entry.premarket || "", review: entry.review || "", mood: entry.mood || null },
        });
        const saved = data.saveJournalEntry;
        const next = [saved, ...journal.filter((j) => j.date !== saved.date)].sort((a, b) => b.date.localeCompare(a.date));
        setJournal(next);
        save(storageKey("journal", userId), next);
        return saved;
    }, [graphql, journal, userId]);

    const deleteJournalEntry = useCallback(async (date) => {
        await graphql(`mutation($d: String!){ deleteJournalEntry(date:$d) }`, { d: date });
        const next = journal.filter((j) => j.date !== date);
        setJournal(next);
        save(storageKey("journal", userId), next);
    }, [graphql, journal, userId]);

    // ---------- Admin ----------
    const loadAuditOverview = useCallback(async (limit = 200) => {
        try {
            const response = await authFetch(`${API_BASE_URL}/api/trades/audit/overview?limit=${limit}`, {
                headers: { "Content-Type": "application/json" },
            });
            const payload = await response.json();
            if (!response.ok) throw new Error(payload.error || "Failed to fetch audit overview");
            return payload;
        } catch (error) {
            setServerNotice("Unable to load audit logs: " + error.message);
            return { logs: [], observations: [] };
        }
    }, [authFetch]);

    const value = {
        trades,
        isLoading,
        isOnline,
        syncStatus,
        serverNotice,
        queuedOperations: queue.length,
        profile,
        saveProfile,
        refreshTrades,
        addTrade,
        editTrade,
        deleteTrade,
        getTrade,
        fetchTradeById,
        createNote,
        updateNote,
        deleteNote,
        loadAuditOverview,
        playbook,
        savePlaybookSetup,
        deletePlaybookSetup,
        journal,
        saveJournalEntry,
        deleteJournalEntry,
        importTrades,
        loadDemoTrades,
        currentUser,
    };

    return <TradeContext.Provider value={value}>{children}</TradeContext.Provider>;
}

export const useTrades = () => useContext(TradeContext);
