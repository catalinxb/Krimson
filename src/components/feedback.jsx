// App-wide feedback: toast notifications and a promise-based confirm dialog.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion as Motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

/* ------------------------------ Toasts ------------------------------ */
const ToastContext = createContext({ toast: () => {} });

const TOAST_STYLE = {
    success: { icon: CheckCircle2, cls: "text-success" },
    error: { icon: XCircle, cls: "text-destructive" },
    warning: { icon: AlertTriangle, cls: "text-warning" },
    info: { icon: Info, cls: "text-primary" },
};

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const timers = useRef({});

    const dismiss = useCallback((id) => {
        setToasts((list) => list.filter((t) => t.id !== id));
        clearTimeout(timers.current[id]);
        delete timers.current[id];
    }, []);

    // toast({ title, description, type, action: { label, onClick }, duration })
    const toast = useCallback((opts) => {
        const t = typeof opts === "string" ? { title: opts } : opts;
        const id = Math.random().toString(36).slice(2);
        setToasts((list) => [...list.slice(-3), { id, type: "info", duration: 4500, ...t }]);
        timers.current[id] = setTimeout(() => dismiss(id), t.duration ?? 4500);
        return id;
    }, [dismiss]);

    useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);

    return (
        <ToastContext.Provider value={{ toast, dismiss }}>
            {children}
            <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
                <AnimatePresence initial={false}>
                    {toasts.map((t) => {
                        const { icon: Icon, cls } = TOAST_STYLE[t.type] || TOAST_STYLE.info;
                        return (
                            <Motion.div
                                key={t.id}
                                layout
                                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, x: 40 }}
                                transition={{ duration: 0.2 }}
                                className="panel pointer-events-auto flex items-start gap-3 p-3.5 shadow-2xl"
                                role="status"
                            >
                                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cls}`} />
                                <div className="min-w-0 flex-1">
                                    <div className="text-sm font-medium">{t.title}</div>
                                    {t.description && <div className="mt-0.5 text-xs text-muted-foreground break-words">{t.description}</div>}
                                </div>
                                {t.action && (
                                    <button
                                        className="btn btn-ghost btn-sm -my-1 !h-7 text-primary"
                                        onClick={() => { t.action.onClick(); dismiss(t.id); }}
                                    >
                                        {t.action.label}
                                    </button>
                                )}
                                <button onClick={() => dismiss(t.id)} className="text-subtle-foreground hover:text-foreground" aria-label="Dismiss">
                                    <X className="h-4 w-4" />
                                </button>
                            </Motion.div>
                        );
                    })}
                </AnimatePresence>
            </div>
        </ToastContext.Provider>
    );
}

export const useToast = () => useContext(ToastContext);

/* --------------------------- Confirm dialog --------------------------- */
// Fallback when no provider is mounted (e.g. isolated component tests)
const ConfirmContext = createContext((opts) => Promise.resolve(window.confirm(opts?.message || opts?.title || "Are you sure?")));

export function ConfirmProvider({ children }) {
    const [state, setState] = useState(null);
    const resolver = useRef(null);
    const confirmBtn = useRef(null);

    // confirm({ title, message, confirmLabel, danger }) -> Promise<boolean>
    const confirm = useCallback((opts) => new Promise((resolve) => {
        resolver.current = resolve;
        setState({ confirmLabel: "Confirm", cancelLabel: "Cancel", danger: false, ...opts });
    }), []);

    const close = useCallback((result) => {
        resolver.current?.(result);
        resolver.current = null;
        setState(null);
    }, []);

    useEffect(() => {
        if (!state) return;
        confirmBtn.current?.focus();
        const onKey = (e) => { if (e.key === "Escape") close(false); };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [state, close]);

    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            <AnimatePresence>
                {state && (
                    <Motion.div
                        className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}
                    >
                        <Motion.div
                            role="alertdialog"
                            aria-modal="true"
                            aria-labelledby="confirm-title"
                            className="panel w-full max-w-md p-6"
                            initial={{ scale: 0.96, y: 8 }}
                            animate={{ scale: 1, y: 0 }}
                            exit={{ scale: 0.96, y: 8 }}
                        >
                            <div className="flex items-start gap-4">
                                <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${state.danger ? "bg-destructive-soft text-destructive" : "bg-primary-soft text-primary"}`}>
                                    <AlertTriangle className="h-5 w-5" />
                                </span>
                                <div className="min-w-0">
                                    <h2 id="confirm-title" className="text-base font-semibold">{state.title}</h2>
                                    {state.message && <p className="mt-1 text-sm text-muted-foreground">{state.message}</p>}
                                </div>
                            </div>
                            <div className="mt-6 flex justify-end gap-2">
                                <button className="btn btn-secondary" onClick={() => close(false)}>{state.cancelLabel}</button>
                                <button ref={confirmBtn} className={`btn ${state.danger ? "bg-destructive text-white hover:opacity-90" : "btn-primary"}`} onClick={() => close(true)}>
                                    {state.confirmLabel}
                                </button>
                            </div>
                        </Motion.div>
                    </Motion.div>
                )}
            </AnimatePresence>
        </ConfirmContext.Provider>
    );
}

export const useConfirm = () => useContext(ConfirmContext);
